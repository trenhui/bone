/**
 * Agent 协作台功能级探针（v5 · 真机联调）
 *
 * 断言的是「这套 Agent 交互设计是否真的能走通」，不是组件渲染：
 *  1. 三处入口都能进同一个路由（顶栏 / 九宫格 / 控制台总览）；
 *  2. 事件流按剧本逐条推进，工具调用是**一等事件**而不是聊天文本；
 *  3. 写操作 prepare/commit 分离 —— 审批停住时零副作用，四种处置各自闭环；
 *  4. 会话状态机不跳态（待发起 → 执行中 → 待确认 → 已结束）；
 *  5. 工具注册表七要素、权限与护栏四段边界可读；
 *  6. 深链刷新恢复；全程无 console error / 无 5xx。
 *
 * 用法：
 *   NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules \
 *   node scripts/e2e/ui/agent-studio-probe.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UI_BASE as BASE, CHROME, loadPlaywright, makeChecker } from '../e2e_lib/client.cjs';
import { uiLogin } from '../e2e_lib/ui.cjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const OUT_DIR = path.join(REPO, 'outputs', 'ui-upgrade-screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const { chromium } = loadPlaywright();
const { results, check, report } = makeChecker();

const shot = async (page, name) => {
  await page.screenshot({ path: path.join(OUT_DIR, `${name}.png`), fullPage: false });
};

/** 已登录则跳过，避免刷新后重复登录卡在表单 */
async function ensureLogin(page) {
  if ((await page.locator('input[type="password"]').count()) > 0) {
    await uiLogin(page);
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--font-render-hinting=none'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });

const consoleErrors = [];
const httpErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error') {
    consoleErrors.push(m.text().slice(0, 200));
  }
});
page.on('response', (r) => {
  if (r.status() >= 500) {
    httpErrors.push(`${r.status()} ${r.url()}`);
  }
});

await uiLogin(page);
await page.waitForTimeout(1200);
check('登录 shell 成功', (await page.locator('.shell-sider, #shell-nav').count()) > 0);

// ── 入口 1：顶栏 ──
const agentBtn = page.locator('button.header-agent-btn');
check('顶栏存在「Agent 协作」入口', (await agentBtn.count()) > 0);
await agentBtn.first().click();
await page.waitForURL('**/agent-studio/studio', { timeout: 8000 });
check('顶栏入口落到 /agent-studio/studio', page.url().includes('/agent-studio/studio'));

await page.waitForSelector('.agent-studio', { timeout: 8000 });
const h1 = (await page.locator('.as-title').first().innerText()).trim();
check('协作会话页标题正确', h1.includes('Agent 协作会话'), h1);

// 三栏结构
const asides = await page.locator('.as-shell > .as-aside').count();
check('三栏布局（左右 aside 均在）', asides === 2, `aside=${asides}`);

// 初始态
const statePill = await page.locator('.as-panel-h .as-pill').allInnerTexts();
check('初始会话状态为「待发起」', statePill.includes('待发起'), statePill.join('|'));
check('初始事件流为空', (await page.locator('.as-evt').count()) === 0);
await shot(page, 'agent-01-协作会话-待发起');

// ── 发起任务：事件逐条推进 ──
await page.click('button:has-text("发起任务")');
await page.waitForTimeout(1100);
const midCount = await page.locator('.as-evt').count();
check('发起后事件开始逐条推进', midCount >= 1 && midCount <= 5, `已推进 ${midCount} 条`);

await page.waitForSelector('.as-approval', { timeout: 25000 });
const beforeApprovalCount = await page.locator('.as-evt').count();
check('推进到写操作闸门并暂停', (await page.locator('.as-approval').count()) > 0, `${beforeApprovalCount} 条事件`);

const approvalText = await page.locator('.as-approval').innerText();
check('闸门展示 prepare 差异（待审批 → 已通过）', /待审批/.test(approvalText) && /已通过/.test(approvalText));
check('闸门展示幂等键', /PO-2026-0888\+approve/.test(approvalText));
check('待确认态出现在状态标签', (await page.locator('.as-panel-h .as-pill').allInnerTexts()).includes('待确认'));

// 工具调用作为一等事件：事件类型里必须出现 tool.*
const evtTypes = await page.locator('.as-evt-type').allInnerTexts();
check('工具调用渲染为一等事件（tool.started）', evtTypes.includes('tool.started'), evtTypes.join(','));
check('存在 agent.started 生命周期事件', evtTypes.includes('agent.started'));
await page.locator('.as-approval').scrollIntoViewIfNeeded();
await page.waitForTimeout(250);
await shot(page, 'agent-02-写操作闸门-待确认');

// ── 确认执行：闭环 ──
await page.click('button:has-text("确认执行 commit")');
await page.waitForFunction(() => document.body.innerText.includes('任务完成'), null, { timeout: 25000 });
await page.waitForTimeout(600);

const doneText = await page.locator('body').innerText();
check('确认后出现任务完成事件', /任务完成/.test(doneText));
check('确认后出现工件事件', /artifact\.created/.test(doneText));
check('闸门卡片已消失', (await page.locator('.as-approval').count()) === 0);

const stats = await page.locator('.as-stat .n').allInnerTexts();
check('工具调用数为 3', stats[0] === '3', `统计=${stats.join('|')}`);
check('人工确认数为 1', stats[1] === '1');
check('已结束态', (await page.locator('.as-panel-h .as-pill').allInnerTexts()).includes('已结束'));
await page.locator('.as-evt').last().scrollIntoViewIfNeeded();
await page.waitForTimeout(250);
await shot(page, 'agent-03-协作会话-任务完成');

// 事件详情：点击任一事件展开字段，且明确列出被排除字段
await page.locator('.as-evt').first().click();
await page.waitForTimeout(300);
const payload = await page.locator('.as-code').first().innerText();
check('事件详情含 runId', /runId/.test(payload));
check('事件详情声明排除思维链与凭据', /chain-of-thought/.test(payload) && /credentials/.test(payload));

// ── 重置 ──
await page.click('button:has-text("重置")');
await page.waitForTimeout(400);
check('重置后事件流清空', (await page.locator('.as-evt').count()) === 0);
check('重置后回到待发起', (await page.locator('.as-panel-h .as-pill').allInnerTexts()).includes('待发起'));

// ── 拒绝路径：零副作用 ──
await page.click('button:has-text("发起任务")');
await page.waitForSelector('.as-approval', { timeout: 25000 });
await page.click('button:has-text("拒绝")');
await page.waitForTimeout(700);
const rejectText = await page.locator('body').innerText();
check('拒绝后任务终止', /任务终止/.test(rejectText));
check('拒绝文案声明零副作用', /未产生任何副作用/.test(rejectText));
check('拒绝后闸门消失', (await page.locator('.as-approval').count()) === 0);
await shot(page, 'agent-04-拒绝-零副作用');

// ── 改参路径：重新走闸门、不重跑 ──
await page.click('button:has-text("重置")');
await page.click('button:has-text("发起任务")');
await page.waitForSelector('.as-approval', { timeout: 25000 });
await page.click('button:has-text("修改参数")');
await page.waitForSelector('#as-amount', { timeout: 5000 });
await page.fill('#as-amount', '¥46,000');
await page.click('button:has-text("重新请求确认")');
await page.waitForTimeout(600);
const editText = await page.locator('body').innerText();
check('改参后仍在待确认闸门', (await page.locator('.as-approval').count()) > 0);
check('改参事件已落流', /金额调整为 ¥46,000/.test(editText));
check('改参后不重跑已完成步骤（事件未重置）', (await page.locator('.as-evt').count()) > 6);
// 闸门必须显示新参数差异（曾写死原 diff，用户会以为改参没生效）
const editApproval = await page.locator('.as-approval').innerText();
check('改参后闸门展示新参数与原值对比', /46,000/.test(editApproval) && /原值/.test(editApproval));
await shot(page, 'agent-05-改参-重新走闸门');
await page.click('button:has-text("拒绝")');
await page.waitForTimeout(400);

// ── 委托模式：异步闸门但仍出现审批事件 ──
await page.click('button:has-text("重置")');
await page.click('button.as-mode-btn:has-text("Delegation")');
await page.waitForTimeout(200);
await page.click('button:has-text("发起任务")');
await page.waitForSelector('.as-approval', { timeout: 25000 });
const delegationText = await page.locator('body').innerText();
check('委托模式审批事件标注异步闸门', /已进入异步审批闸门/.test(delegationText));
check('委托模式未自动放行写操作', (await page.locator('.as-approval').count()) > 0);
await shot(page, 'agent-06-委托模式-异步闸门');
await page.click('button:has-text("交由人工接手")');
await page.waitForTimeout(500);
check('转人工保留上下文移交说明', /移交物/.test(await page.locator('body').innerText()));

// ── 工具注册表 ──
await page.goto(`${BASE}/agent-studio/tools`, { waitUntil: 'domcontentloaded' });
await ensureLogin(page);
await page.waitForSelector('.as-table tbody tr', { timeout: 15000 });
const toolRows = await page.locator('.as-table tbody tr').count();
check('工具注册表 5 个工具', toolRows === 5, `行数=${toolRows}`);
await shot(page, 'agent-07-工具注册表');

// 行不绑 onClick（tr 不可聚焦），主操作是行内的真按钮 —— 探针必须点这个按钮，
// 否则测到的是一条键盘用户永远走不到的路。
await page.locator('.as-link-btn').first().click();
await page.waitForSelector('.ant-drawer-content', { timeout: 6000 });
const drawer = await page.locator('.ant-drawer-content').innerText();
const sevenDone = ['inputSchema', 'permissionLevel', 'hitl', 'auditBinding', 'idempotencyKey'].every((k) =>
  drawer.includes(k),
);
check('七要素抽屉字段齐全', sevenDone && /name/.test(drawer) && /description/.test(drawer));
await shot(page, 'agent-08-工具七要素抽屉');

// ── 权限与护栏 ──
await page.goto(`${BASE}/agent-studio/guard`, { waitUntil: 'domcontentloaded' });
await ensureLogin(page);
await page.waitForSelector('.as-chain', { timeout: 15000 });
check('信任边界四段', (await page.locator('.as-chain-step').count()) === 4);
const guardBody = await page.locator('body').innerText();
check('三种协作模式对照齐全', /HITL/.test(guardBody) && /HOTL/.test(guardBody) && /Delegation/.test(guardBody));
check('反模式清单存在', /反模式/.test(guardBody) && /思维链/.test(guardBody));
await shot(page, 'agent-09-权限与护栏');

// ── 深链刷新恢复 ──
await page.reload({ waitUntil: 'domcontentloaded' });
await ensureLogin(page);
await page.waitForSelector('.as-chain', { timeout: 15000 });
check('刷新后深链仍停在权限与护栏', page.url().includes('/agent-studio/guard'));

// ── 入口 2：九宫格 ──
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await ensureLogin(page);
await page.waitForSelector('button.al-trigger', { timeout: 15000 });
await page.click('button.al-trigger');
// 必须等 visible 而不是 attached：antd Popover 先挂 DOM 再走动画，attached 时截图是空白的
await page.waitForSelector('.app-launcher', { state: 'visible', timeout: 6000 });
await page.waitForTimeout(600);
const launcherText = await page.locator('.app-launcher').innerText();
check('九宫格含 AI Agent 层级标识', /AI Agent/.test(launcherText));
check('九宫格含 Agent 协作台磁贴', /Agent 协作台/.test(launcherText));
check('九宫格区分业务应用', /业务应用/.test(launcherText));
// 钉住前缀匹配：claim 域下发的是 `/sclaim/claim/<page>` 叶子路径，
// 一旦回退成精确匹配，理赔磁贴会静默消失（曾发生）。
check('九宫格含智能理赔磁贴', /智能理赔/.test(launcherText));
const businessTiles = await page.locator('.al-group:last-child .al-tile').count();
// 业务归属域随 iam_menu 种子增长（2026-12-05 已出现第 4 个 L2 域），钉死 3 会把正常扩展误判成缺陷。
check('业务应用磁贴至少 3 个（理赔/采购/交易）', businessTiles >= 3, `count=${businessTiles}`);
check('九宫格含采购协同磁贴', /采购协同/.test(launcherText));
check('九宫格含交易管理磁贴', /交易管理/.test(launcherText));
await shot(page, 'agent-10-九宫格应用启动器');

await page.click('.al-tile:has-text("Agent 协作台")');
await page.waitForURL('**/agent-studio/**', { timeout: 8000 });
check('九宫格磁贴可跳转 Agent 协作台', page.url().includes('/agent-studio/'));

// ── 入口 3：控制台总览 ──
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await ensureLogin(page);
await page.waitForSelector('.db-agent-strip', { timeout: 15000 });
// KPI 卡片逐张淡入（animationDelay 70ms×n），不等就截会拍到半透明态
await page.waitForTimeout(1400);
const stripText = await page.locator('.db-agent-strip').innerText();
check('控制台总览含 Agent 协作入口', /Agent 协作台/.test(stripText));
check('总览入口含三页快捷链接', (await page.locator('.db-agent-link').count()) === 3);
await shot(page, 'agent-11-控制台总览入口');

// ── 运行时健康 ──
// 环境缺口：采购供应商 MDM 默认关闭（bone.procurement.supplier-mdm.enabled=false）
const NOISE = [/masterdata\/suppliers/, /notification/];
const realConsoleErrors = consoleErrors.filter((e) => !NOISE.some((rx) => rx.test(e)));
const realHttpErrors = httpErrors.filter((e) => !NOISE.some((rx) => rx.test(e)));
check('无 console error', realConsoleErrors.length === 0, realConsoleErrors.slice(0, 3).join(' | '));
check('无 5xx', realHttpErrors.length === 0, realHttpErrors.slice(0, 3).join(' | '));

await browser.close();
report();
