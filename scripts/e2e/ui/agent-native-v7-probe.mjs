/**
 * Agent 协作台 v7 探针（业界实践优化执行 · O1–O10 前端落地）
 *
 * 断言「合理建议是否真的执行到前端」，新增区块统一 ao- 前缀，不碰 v5/v6 选择器：
 *  1. O2 护栏四位置分层（输入前/行动前/输出前/失败时 + 五态输出）；
 *  2. O3 工具抽屉生产治理五项（必填 Schema）；
 *  3. O4 R4 四条硬约束（人工授权/短 TTL/二次确认/失败阈值）；
 *  4. O5 委托 token exchange 三步；
 *  5. O6 运行态三条契约 + 审批超时 24h/72h 时间线；
 *  6. O7 评测口径四项（分母/判定/数据来源，含 Kappa 与红队）；
 *  7. 全程无 console error / 5xx，v5/v6 既有交互另见其探针。
 *
 * 用法：
 *   NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules \
 *   node scripts/e2e/ui/agent-native-v7-probe.mjs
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
const { check, report } = makeChecker();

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

// ── O2/O4/O5 · 护栏页 ──
await goto('/agent-studio/guard');
check('护栏四位置四层齐全', (await page.locator('.ao-layer').count()) === 4);
const layerText = await page.locator('.ao-layers').innerText();
check('含输入前 InputGuard 注入检测', layerText.includes('注入模式检测'));
check('含输出前 OutputGuard Schema 校验', layerText.includes('Schema 校验'));
check('含失败时 FailureGuard 失败阈值', layerText.includes('连续失败阈值'));
check('五态输出含升级授权/暂停', layerText.includes('升级授权') && layerText.includes('暂停'));
check('R4 四条硬约束齐全', (await page.locator('.ao-r4-rules li').count()) === 4);
const r4Text = await page.locator('.ao-r4-rules').innerText();
check('R4 含短 TTL 与二次确认', r4Text.includes('15 分钟') && r4Text.includes('二次确认'));
check('R4 精确为「永不无人工批准地自动」', (await page.locator('.as-panel-h').allInnerTexts()).some((t) => t.includes('永不无人工批准地自动')));
check('token exchange 三步', (await page.locator('.ao-exchange li').count()) === 3);
check('token exchange audience 限定 ApplicationService', (await page.locator('.ao-exchange').innerText()).includes('ApplicationService'));
check('v6 回归：委托链仍五段', (await page.locator('.an-delegation li').count()) === 5);
await shot(page, 'agent-v7-01-护栏四位置与R4硬约束');

// ── O3 · 工具抽屉生产治理五项 ──
await goto('/agent-studio/tools');
check('v6 回归：主表仍 5 工具', (await page.locator('.as-table tbody tr').count()) === 5);
await page.locator('.as-link-btn').first().click();
await page.waitForTimeout(300);
check('抽屉打开', (await page.locator('.ant-drawer-open').count()) > 0);
check('生产治理五项齐全', (await page.locator('.ao-gov-field').count()) === 5);
const govText = await page.locator('.ao-gov-fields').innerText();
check('治理含租户/数据范围', govText.includes('tenantScope') && govText.includes('dataScope'));
check('治理五项均标必填', (await page.locator('.ao-gov-field .as-pill.bad').count()) === 5);
await shot(page, 'agent-v7-02-工具治理五项');

// ── O6 · 运行态三条契约 + SLA ──
await goto('/agent-studio/runtime');
check('运行态三条契约齐全', (await page.locator('.ao-contract').count()) === 3);
const contractText = await page.locator('.ao-contracts').innerText();
check('幂等契约含 canonicalInput', contractText.includes('canonicalInput'));
check('确定性边界含「续跑」', contractText.includes('续跑'));
check('HITL 契约含 24h/72h', contractText.includes('24h') && contractText.includes('72h'));
check('审批超时时间线三节点', (await page.locator('.ao-sla li').count()) === 3);
const slaText = await page.locator('.ao-sla').innerText();
check('SLA 含 T+72h 升级', slaText.includes('T+72h') && slaText.includes('升级'));
check('SLA 声明 R4 不因超时自动放行', slaText.includes('不因超时自动放行'));
check('v6 回归：恢复演练仍可推进', (await page.locator('button:has-text("模拟从检查点续跑")').count()) === 1);
await shot(page, 'agent-v7-03-运行态三契约与SLA');

// ── O7 · 评测口径 ──
await goto('/agent-studio/evidence');
check('评测口径四行', (await page.locator('.ao-criteria tbody tr').count()) === 4);
const criteriaText = await page.locator('.ao-criteria').innerText();
check('口径含 Kappa ≥ 0.8', criteriaText.includes('Kappa') && criteriaText.includes('0.8'));
check('口径含红队越权测试', criteriaText.includes('红队'));
check('口径含分母与判定规则', criteriaText.includes('分母') && criteriaText.includes('判定规则'));
check('v6 回归：合成样本声明仍在', (await page.locator('.an-disclaimer').innerText()).includes('不得对外宣称'));
await shot(page, 'agent-v7-04-评测口径');

// ── 深链刷新恢复 ──
await goto('/agent-studio/guard');
await page.reload({ waitUntil: 'domcontentloaded' });
await ensureLogin(page);
await page.waitForSelector('.ao-layers', { timeout: 15000 });
check('刷新后 v7 区块仍渲染', (await page.locator('.ao-layer').count()) === 4);

// ── 运行时健康 ──
const NOISE = [/masterdata\/suppliers/, /notification/];
const realConsoleErrors = consoleErrors.filter((e) => !NOISE.some((rx) => rx.test(e)));
const realHttpErrors = httpErrors.filter((e) => !NOISE.some((rx) => rx.test(e)));
check('无 console error', realConsoleErrors.length === 0, realConsoleErrors.slice(0, 3).join(' | '));
check('无 5xx', realHttpErrors.length === 0, realHttpErrors.slice(0, 3).join(' | '));

await browser.close();
report();
