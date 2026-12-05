/**
 * 智能理赔功能级 UI 探针（claim-functional-probe.mjs）
 *
 * 与 claim-single-nav-probe.mjs（导航一致性）互补：本探针模拟人工操作，验证 9 个页面
 * 在 shell :3000 真实登录态下「能干活」而不只是「能渲染」：
 *
 *   1. 理赔申请      —— 表单真实填写 + 提交，断言「报案已受理 CL…」，拿 claimNo
 *   2. 材料上传      —— 按案件 ID 查询 → 真实上传附件（走附件服务）→ 锁定证据集
 *   3. 核赔工作台    —— 表格渲染出新报案案件（含本次 UI 提交的 claimNo）
 *   4. 理赔进度      —— 按案件 ID 查询，断言步骤条/详情出现该案件
 *   5. 其余 5 页      —— 理算归因 / 资金工作台 / 申诉复议 / 挂起恢复 / 后督抽检：
 *                       结构化渲染 + 无 5xx + 无 console error（深度交互由 API E2E 覆盖）
 *
 * 前置：shell :3000、gateway :8888、claim :8087、附件服务在线；种子保单 E2E-POLICY-0001。
 * 用法：
 *   NODE=/Users/renhui.trh/.workbuddy/binaries/node/versions/22.22.2-3/bin/node
 *   export NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules
 *   $NODE scripts/e2e/ui/claim-functional-probe.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  UI_BASE,
  SHOT_DIR,
  loadPlaywright,
  makeChecker,
  api,
} from '../e2e_lib/client.cjs';
import { uiLogin, shot } from '../e2e_lib/ui.cjs';

const { chromium } = loadPlaywright();
const { check, report } = makeChecker();

// 被保人标识取种子保单 t_claim_policy.insured_snapshot 的真实值，服务端派生开关关闭时会按
// 请求体值校验名单，错值直接 403 SC_CLAIM_INSURED_MISMATCH。
//
// 2026-11-29 起口径变更：生产链路不再用假名化 ID，`insured_id_hash` / `person_id_hash` 存
// **真实证件号**，只在响应侧 DisplayMask 加星。故此处不能再写 `e2e-insured-hash-0001`
// 这类假名常量 —— 种子保单 E2E-POLICY-0001 现在存的是真实证件号。
// 可用 BONE_E2E_INSURED_ID 覆盖（换种子保单时不必改代码）。
const POLICY = {
  policyNo: 'E2E-POLICY-0001',
  planId: '9001',
  insuredIdHash: process.env.BONE_E2E_INSURED_ID || '110101199001011234',
};

const isNoise = (e) =>
  /favicon|Failed to load resource:|\[antd[^\]]*\]|deprecated|ResizeObserver loop|Warning: |single-spa minified message #31/i.test(
    e,
  );

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(20000);

let consoleErrors = [];
let httpErrors = [];
let claimApiErrors = [];
const claimApiBodies = [];
page.on('console', (m) => {
  if (m.type() === 'error' && !isNoise(m.text())) consoleErrors.push(m.text().slice(0, 200));
});
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message.slice(0, 200)));
page.on('response', (r) => {
  if (r.status() >= 500) httpErrors.push(`${r.status()} ${r.url().slice(0, 120)}`);
  if (r.url().includes('/claims') && r.status() >= 400) {
    claimApiErrors.push(`${r.status()} ${r.url().slice(0, 120)}`);
    const entry = { body: '' };
    claimApiBodies.push(entry);
    r.text().then((t) => { entry.body = t.slice(0, 400); }).catch(() => {});
  }
});

const viewportText = () =>
  page
    .evaluate(() => {
      const e = document.querySelector('#subapp-viewport');
      return e ? (e.innerText || '').trim() : '';
    })
    .catch(() => '');

async function waitStable(ms = 12000) {
  const deadline = Date.now() + ms;
  let prev = '';
  while (Date.now() < deadline) {
    const cur = await viewportText();
    if (cur.length > 10 && cur === prev) return cur;
    prev = cur;
    await page.waitForTimeout(400);
  }
  return prev;
}

/**
 * 通过侧栏筛选进入页面（复刻「三层一区」后的真实用户链路）。
 * 2026-12-05：业务应用不再常驻侧栏一级分组，旧写法等「智能理赔」SubMenu 会 20s 超时。
 * 新链路与 sidebar-nav-probe 一致：筛选 → 命中叶子 → 点击；无可见叶子时 Enter 直达首条命中。
 */
async function gotoPage(name) {
  consoleErrors = [];
  httpErrors = [];
  await page.locator('.sn-filter-input').fill(name);
  await page.waitForTimeout(450);
  const hits = page.locator('.sn-root .ant-menu-item:visible');
  if ((await hits.count()) > 0) {
    await hits.first().click();
  } else {
    await page.keyboard.press('Enter');
  }
  return waitStable();
}

/** 等最近一次 message 提示出现（antd message 挂 body 下）。 */
async function waitMessage(re, ms = 8000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const texts = await page
      .locator('.ant-message-notice-content')
      .allInnerTexts()
      .catch(() => []);
    const hit = texts.find((t) => re.test(t));
    if (hit) return hit;
    await page.waitForTimeout(300);
  }
  return null;
}

try {
  check('UI 登录成功', await uiLogin(page), page.url());
  await page.waitForSelector('.shell-sider', { timeout: 20000 });

  // ---------- 1. 理赔申请：表单真实提交 ----------
  let body = await gotoPage('理赔申请');
  check('[理赔申请] 页面渲染出表单', (await page.locator('#subapp-viewport .ant-form').count()) > 0, `文本 ${body.length} 字`);

  await page.getByPlaceholder('EG20260001').fill(POLICY.policyNo);
  // 幂等键由「保单号 + 发票号 + 出险时间」派生；固定发票号跨轮复跑会与历史请求体
  // 冲突返回 409（键相同但 body 不同）。用本轮唯一发票号保证夹具幂等且不污染历史。
  await page.getByPlaceholder('12345678').fill(`UIP${Date.now()}`);
  await page.locator('.ant-input-number').first().click();
  await page.keyboard.type(POLICY.planId);
  await page.keyboard.press('Tab');
  // 归属键由服务端从已验签登录主体派生，表单已刻意不再渲染 insuredIdHash 输入框；
  // 这里从「填 hash」改为「断言 hash 输入框不存在」，守住客户端不得声明归属的安全契约。
  check('[理赔申请] 不暴露 insuredIdHash 手填入口',
        (await page.getByPlaceholder('hash-abc').count()) === 0);
  await page.locator('.ant-picker').first().click();
  await page.keyboard.type('2026-10-20');
  await page.keyboard.press('Enter');
  // 表单 initialValues 已带一行 items:[{}]（见 ClaimSubmitPage.tsx）；此处不能再点「添加明细」，
  // 否则多出的空行会因 itemName/amount 必填校验把提交挡在前端，接口根本不会被调用。
  await page.getByPlaceholder('诊查费').first().fill('UI 探针-门诊诊查费');
  // 直接对 InputNumber 的真实 input 做 fill；点外层 .ant-input-number 再 keyboard.type
  // 在 antd 重渲染后只留 DOM value、不进 Form 状态，提交会被「金额必填」拦住。
  await page.locator('#subapp-viewport .ant-table .ant-input-number-input').first().fill('120');

  await page.getByRole('button', { name: '提交理赔' }).click();
  claimApiErrors = [];
  claimApiBodies.length = 0;
  const msg = await waitMessage(/报案已受理/);
  // 赔案号形如 CL20261123ASCRETH89A8XY4（新 24 字符格式），也兼容 CL20261028001（旧纯数字）。
  // 旧正则 /CL\d+/ 只截到日期，导致入库复核恒空（探针假红）；
  // 精确固定长度正则又会漏掉 CL20261122NEWCASE 这类测试样例，故用宽松大写字母数字串。
  const claimNo = msg?.match(/CL[0-9A-Z]+/)?.[0] ?? '';
  const formErrors = await page.locator('.ant-form-item-explain-error').allInnerTexts().catch(() => []);
  const messages = await page.locator('.ant-message-notice-content').allInnerTexts().catch(() => []);
  check(
    '[理赔申请] 提交成功且回执受理号',
    Boolean(claimNo),
    msg || `message=${messages.join('|') || '(空)'}; form=${formErrors.join('|') || '(空)'}; api=${claimApiErrors.join('|') || '(空)'}; body=${claimApiBodies.map((b) => b.body).join('|') || '(空)'}`,
  );

  // 经 API 把 claimNo 换成 claimId（后续页面用）
  let claimId = '';
  if (claimNo) {
    // 待办列表默认按作业状态过滤，新报案（ACCEPTED）需显式带上状态集
    const list = await api('GET', `/claims?page=1&size=50&statuses=ACCEPTED,PENDING_PRE_EXAM,PRE_EXAMINING`);
    const rec = (list.data?.data?.records ?? []).find((r) => r.claimNo === claimNo);
    claimId = String(rec?.claimId ?? rec?.id ?? '');
  }
  check('[理赔申请] 案件入库可查（claimNo→claimId）', Boolean(claimId), `claimNo=${claimNo}`);

  // ---------- 1b. 案件查询深链：URL 是查询状态唯一真源 ----------
  // 单测只能证明 useClaimQuery 的纯逻辑；这里用真浏览器验证「直达 / 刷新 / 后退」三条
  // 用户实际会做的动作。深链必须是 q= 而非 keyword=（后者是历史别名，契约里不存在）。
  if (claimNo) {
    const deepUrl = `${UI_BASE}/sclaim/claim/case-query?q=${encodeURIComponent(claimNo)}`;
    const keyword = () =>
      page
        .locator('#subapp-viewport input[placeholder^="关键字"]')
        .first()
        .inputValue()
        .catch(() => '');
    const restored = async (label) => {
      const url = page.url();
      const kw = await keyword();
      const text = await viewportText();
      check(`[深链] ${label}未被弹回`, url.includes('/sclaim/claim/case-query'), url.slice(0, 120));
      check(`[深链] ${label}查询条件回灌`, kw === claimNo, `输入框=${kw || '(空)'} / 期望=${claimNo}`);
      check(`[深链] ${label}结果命中新报案`, text.includes(claimNo), `容器文本 ${text.length} 字`);
    };

    await page.goto(deepUrl, { waitUntil: 'domcontentloaded' });
    await waitStable();
    await restored('直达');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitStable();
    await restored('刷新后');

    await page.goto(`${UI_BASE}/sclaim/claim/case-query`, { waitUntil: 'domcontentloaded' });
    await waitStable();
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await waitStable();
    await restored('后退后');
  }

  // ---------- 2. 核赔工作台：列表渲染 ----------
  body = await gotoPage('核赔工作台');
  const reviewRows = await page.locator('#subapp-viewport .ant-table-tbody tr').count();
  check('[核赔工作台] 待办表格有数据', reviewRows > 0, `行数 ${reviewRows}`);

  // ---------- 3. 材料上传：真实上传 + 锁定证据集 ----------
  body = await gotoPage('材料上传');
  check('[材料上传] 页面渲染', (await page.locator('#subapp-viewport .ant-card').count()) > 0, `文本 ${body.length} 字`);
  if (claimId) {
    await page.getByPlaceholder('案件ID').fill(claimId);
    await page.locator('#subapp-viewport [data-testid="case-query"]').click();
    await page.waitForTimeout(1200);
    // 只数真实数据行（ant-table-placeholder 是空态占位行）
    const dataRows = () =>
      page.locator('#subapp-viewport .ant-table-tbody tr.ant-table-row').count();
    const before = await dataRows();

    // 真实文件上传（antd Upload 的 input[type=file]）
    const tmp = path.join(os.tmpdir(), `claim-ui-probe-${Date.now()}.pdf`);
    fs.writeFileSync(tmp, `%PDF-1.4 claim-ui-probe ${Date.now()}\n`);
    await page.locator('#subapp-viewport input[type="file"]').first().setInputFiles(tmp);
    // 哈希 + multipart 直传 + 登记是串行的，低配环境下 8s 容易误判；失败时把页面实际提示带出来。
    const upMsg = await waitMessage(/已登记/, 20000);
    const upMsgs = await page.locator('.ant-message-notice-content').allInnerTexts().catch(() => []);
    check('[材料上传] 附件上传并登记成功', Boolean(upMsg), upMsg ?? `message=${upMsgs.join(' | ')}`);
    await page.waitForTimeout(1000);

    const lockBtn = page.getByRole('button', { name: /锁定证据集/ });
    if (!(await lockBtn.isEnabled())) {
      check('[材料上传] 证据集锁定成功（理算前置）', false, '锁定按钮不可用（材料未登记成功）');
    } else {
      await lockBtn.click();
      // 锁定是 Popconfirm 二次确认动作，必须点「确认锁定」才会真正提交。
      await page.getByRole('button', { name: '确认锁定' }).click();
      const lockMsg = await waitMessage(/证据集已锁定/);
      const lockMsgs = await page.locator('.ant-message-notice-content').allInnerTexts().catch(() => []);
      check('[材料上传] 证据集锁定成功（理算前置）', Boolean(lockMsg), lockMsg ?? `message=${lockMsgs.join(' | ')}`);
    }

    const lockedTags = await page.locator('#subapp-viewport .ant-table-tbody').innerText();
    check('[材料上传] 列表出现已锁定标记', /已锁定|锁定/.test(lockedTags), lockedTags.slice(0, 80));
    check('[材料上传] 行数增长（1 份新材料）', (await dataRows()) > before, `before=${before}`);
    fs.unlinkSync(tmp);
  }

  // ---------- 4. 理赔进度：按案件 ID 查询 ----------
  body = await gotoPage('理赔进度');
  if (claimId) {
    await page.getByPlaceholder(/案件ID|编号/).fill(claimId);
    await page.locator('#subapp-viewport').getByRole('button', { name: /查询/ }).first().click();
    await page.waitForTimeout(1500);
    const detail = await viewportText();
    check('[理赔进度] 查询出案件详情', detail.includes(claimNo) || detail.includes('受理签收'), `容器 ${detail.length} 字`);
    check('[理赔进度] 步骤条渲染', (await page.locator('#subapp-viewport .ant-steps').count()) > 0);
  } else {
    check('[理赔进度] 页面渲染（查询框）', (await page.locator('#subapp-viewport input').count()) > 0);
  }

  // ---------- 5. 其余 5 页：结构化渲染巡检 ----------
  for (const name of ['理算归因', '资金工作台', '申诉复议', '挂起/恢复', '后督抽检']) {
    body = await gotoPage(name);
    const structured = await page
      .locator(
        '#subapp-viewport .ant-card, #subapp-viewport .ant-table, #subapp-viewport .ant-form, #subapp-viewport .ant-empty, #subapp-viewport .ant-descriptions',
      )
      .count();
    check(`[${name}] 页面渲染出内容`, structured > 0, `结构块 ${structured} 个 / 文本 ${body.length} 字`);
    check(`[${name}] 无 5xx`, httpErrors.length === 0, httpErrors.join(' | '));
    check(`[${name}] 无 console error`, consoleErrors.length === 0, consoleErrors.join(' | '));
  }

  await shot(page, 'claim_functional_probe');
  console.log(`\n截图：${SHOT_DIR}/claim_functional_probe*.png`);
} catch (e) {
  check('探针执行未抛异常', false, String(e).slice(0, 300));
} finally {
  await browser.close();
}

const r = report('智能理赔功能级 UI 探针');
process.exit(r.ok ? 0 : 1);
