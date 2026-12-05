/**
 * Agent 协作台 v6 纵深页真机探针（AI 原生应用四项升级）
 *
 * 断言的是「四项升级是否真的可交互、数据一致、无回归」，不是组件渲染：
 *  1. 统一子导航 6 页互通，aria-current 正确、深链刷新恢复；
 *  2. 运行态：Step/Checkpoint 时间线 + 崩溃恢复演练（续跑非重放）；
 *  3. 治理：工具注册表 R0–R4 分级 + 构造期降级拦截；护栏页委托授权链五段；
 *  4. 业务闭环：采购 / 合同两个 Tab，人工闸门可批准 / 拒绝（零副作用）；
 *  5. 证据评测：评测四项指标 + 合成样本声明 + 证据详情原文高亮；
 *  6. 全程无 console error / 无 5xx，原有 v5 三页不受影响（另见 agent-studio-probe）。
 *
 * 用法：
 *   NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules \
 *   node scripts/e2e/ui/agent-native-v6-probe.mjs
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

const shot = async (page, name) =>
  page.screenshot({ path: path.join(OUT_DIR, `${name}.png`), fullPage: false });

async function ensureLogin(page) {
  if ((await page.locator('input[type="password"]').count()) > 0) {
    await uiLogin(page);
  }
}

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--font-render-hinting=none'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });

const consoleErrors = [];
const httpErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
});
page.on('response', (r) => {
  if (r.status() >= 500) httpErrors.push(`${r.status()} ${r.url()}`);
});

await uiLogin(page);
await page.waitForTimeout(1000);
check('登录 shell 成功', (await page.locator('.shell-sider, #shell-nav').count()) > 0);

async function goto(route) {
  await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
  await ensureLogin(page);
  await page.waitForSelector('.agent-studio', { timeout: 15000 });
  await page.waitForTimeout(300);
}

// ── 子导航：6 页齐全，当前页 aria-current ──
await goto('/agent-studio/studio');
const navLinks = await page.locator('.as-subnav-link').count();
check('子导航 6 页齐全', navLinks === 6, `links=${navLinks}`);
check(
  '子导航当前页标注 aria-current',
  (await page.locator('.as-subnav-link[aria-current="page"]').count()) === 1,
);
check(
  '会话页子导航高亮「协作会话」',
  (await page.locator('.as-subnav-link.on').innerText()).includes('协作会话'),
);

// ── 运行态页 ──
await goto('/agent-studio/runtime');
check('运行态页标题正确', (await page.locator('.as-title').innerText()).includes('运行态持久化'));
check('运行态概览条四段', (await page.locator('.an-runbar-item').count()) === 4);
const steps = await page.locator('.an-step').count();
check('执行步骤 6 步时间线', steps === 6, `steps=${steps}`);
check('检查点 3 个（state_hash）', (await page.locator('.an-cp').count()) === 3);
check('步骤含写前记账在途态', (await page.locator('body').innerText()).includes('写前记账'));
await shot(page, 'agent-v6-01-运行态-时间线');

// 恢复演练：点两次推进到完成
await page.click('button:has-text("模拟从检查点续跑")');
await page.waitForTimeout(250);
check('续跑后状态条显示「续跑中」', (await page.locator('.an-runbar').innerText()).includes('续跑中'));
check('恢复详情声明续跑非重放', (await page.locator('body').innerText()).includes('续跑非重放'));
await page.click('button:has-text("完成续跑")');
await page.waitForTimeout(250);
check('完成后状态条显示「续跑完成」', (await page.locator('.an-runbar').innerText()).includes('续跑完成'));
await shot(page, 'agent-v6-02-运行态-恢复完成');

// 点步骤看详情
await page.locator('.an-step').first().click();
await page.waitForTimeout(200);
check('步骤详情含写前记账与检查点', (await page.locator('.an-detail-grid').innerText()).includes('写前记账'));

// ── 工具注册表：R0–R4 分级 + 降级拦截 ──
await goto('/agent-studio/tools');
check('工具注册表主表仍是 5 个工具（v5 回归）', (await page.locator('.as-table tbody tr').count()) === 5);
check('R0–R4 五级卡片齐全', (await page.locator('.an-tier').count()) === 5);
check('R4 标记永不自动', (await page.locator('.an-tier.tone-red').innerText()).includes('永不自动'));
check('构造期降级拦截两条', (await page.locator('.an-guard-rule').count()) === 2);
check(
  '降级拦截含 R4_ONLY_ACTIONS',
  (await page.locator('.an-guard-rule').first().innerText()).includes('R4_ONLY_ACTIONS'),
);
await shot(page, 'agent-v6-03-工具分级与降级拦截');

// ── 护栏页：委托授权链 ──
await goto('/agent-studio/guard');
check('信任边界仍四段（v5 回归）', (await page.locator('.as-chain-step').count()) === 4);
check('委托授权链五段', (await page.locator('.an-delegation li').count()) === 5);
check('委托链终点 ApplicationService', (await page.locator('.an-delegation').innerText()).includes('ApplicationService'));
await shot(page, 'agent-v6-04-委托授权链');

// ── 业务闭环：采购 + 合同 ──
await goto('/agent-studio/flows');
check('业务闭环页标题正确', (await page.locator('.as-title').innerText()).includes('业务闭环'));
check('默认采购闭环 6 步', (await page.locator('.an-flow-item').count()) === 6);
check('每步回答三问', (await page.locator('.an-threeq').count()) === 6);
check('采购闸门存在', (await page.locator('.an-gate').count()) === 1);
check('闸门声明不替人签字', (await page.locator('.an-gate').innerText()).includes('不替人签字'));
await shot(page, 'agent-v6-05-采购闭环-闸门');

// 批准路径：闸门后步骤解禁
await page.click('button:has-text("批准并继续")');
await page.waitForTimeout(250);
check('批准后闸门消失', (await page.locator('.an-gate').count()) === 0);
check('批准状态落显', (await page.locator('body').innerText()).includes('已批准'));
const blockedAfterApprove = await page.locator('.an-flow-item.blocked').count();
check('批准后无步骤被拦截', blockedAfterApprove === 0, `blocked=${blockedAfterApprove}`);

// 切到合同闭环，闸门拒绝后步骤被拦截
await page.click('button[role="tab"]:has-text("合同智能审查")');
await page.waitForTimeout(250);
check('合同闭环 6 步', (await page.locator('.an-flow-item').count()) === 6);
check('合同闭环有法务复核闸门', (await page.locator('.an-gate').innerText()).includes('法务'));
await page.click('button:has-text("拒绝（零副作用）")');
await page.waitForTimeout(250);
const blocked = await page.locator('.an-flow-item.blocked').count();
check('拒绝后闸门后步骤被拦截', blocked > 0, `blocked=${blocked}`);
check('拒绝文案声明零副作用', (await page.locator('body').innerText()).includes('零副作用'));
await shot(page, 'agent-v6-06-合同闭环-拒绝拦截');

// ── 证据与评测 ──
await goto('/agent-studio/evidence');
check('证据评测页标题正确', (await page.locator('.as-title').innerText()).includes('证据链与评测'));
check('评测四项指标', (await page.locator('.an-metric').count()) === 4);
check('含合成样本诚实声明', (await page.locator('.an-disclaimer').innerText()).includes('不得对外宣称'));
check('证据条目 3 条', (await page.locator('.an-evidence').count()) === 3);
check('默认证据含原文高亮', (await page.locator('.an-mark').count()) === 1);
check('版本三元组三项', (await page.locator('.an-version').count()) === 3);
await shot(page, 'agent-v6-07-证据评测');

// 切换证据条目
await page.locator('.an-evidence').nth(1).click();
await page.waitForTimeout(200);
const detailText = await page.locator('.an-evidence.sel').innerText();
check('切换证据条目后选中态更新', detailText.includes('排他条款'), detailText.slice(0, 40));
check('切换后仍有原文高亮', (await page.locator('.an-mark').count()) === 1);

// ── 深链刷新恢复 ──
await goto('/agent-studio/flows');
await page.reload({ waitUntil: 'domcontentloaded' });
await ensureLogin(page);
await page.waitForSelector('.an-flow', { timeout: 15000 });
check('刷新后深链仍停在业务闭环', page.url().includes('/agent-studio/flows'));

// ── 运行时健康 ──
const NOISE = [/masterdata\/suppliers/, /notification/];
const realConsoleErrors = consoleErrors.filter((e) => !NOISE.some((rx) => rx.test(e)));
const realHttpErrors = httpErrors.filter((e) => !NOISE.some((rx) => rx.test(e)));
check('无 console error', realConsoleErrors.length === 0, realConsoleErrors.slice(0, 3).join(' | '));
check('无 5xx', realHttpErrors.length === 0, realHttpErrors.slice(0, 3).join(' | '));

await browser.close();
report();
