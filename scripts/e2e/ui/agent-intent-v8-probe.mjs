/**
 * Agent 协作台 v8 探针（受控目标输入界面）
 *
 * 验证「用户自由文本 → 受控执行」的完整链路，新增区块统一 ii- 前缀，
 * 不碰 v5/v6/v7 选择器（会话演示页完全保留）：
 *  1. 目标输入页可深链、可渲染，预置脚本会话页仍在且未被替代；
 *  2. 子导航 6 项不回归，目标输入独立入口可跳转且高亮；
 *  3. 输入护栏：注入测试被拦截、不进入模型；
 *  4. 结构化字段 + 规则硬结论 PASS/BLOCK；
 *  5. 三问齐全 + R4 人工闸门；批准→受控执行 / 拒绝→零副作用；
 *  6. 合成/契约演示声明存在；全程无 console error / 5xx。
 *
 * 用法：
 *   NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules \
 *   node scripts/e2e/ui/agent-intent-v8-probe.mjs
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
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('response', (r) => { if (r.status() >= 500) errors.push(`5xx ${r.url()}`); });

await uiLogin(page);
await page.goto(`${BASE}/agent-studio/intent`, { waitUntil: 'domcontentloaded' });
await ensureLogin(page);
await page.waitForSelector('.agent-studio', { timeout: 15000 });

// ── 1. 页面渲染与诚实声明 ──
check('目标输入页标题渲染', (await page.locator('.as-title').innerText()).includes('目标输入'));
check('契约演示诚实声明存在', (await page.locator('.ii-disclaimer').innerText()).includes('零实现'));
check('处理链七段齐全', (await page.locator('.ii-stage').count()) === 7);

// ── 2. 子导航 6 项不回归 + 独立入口 ──
check('v6 子导航仍为 6 项（零回归）', (await page.locator('.as-subnav-link').count()) === 6);
check('目标输入为独立入口（不进 6 项集合）', (await page.locator('.as-subnav-extra').count()) === 1);
check('目标输入入口高亮', (await page.locator('.as-subnav-extra.on').count()) === 1);
check('目标输入深链 aria-current 正确', (await page.locator('.as-subnav-extra[aria-current="page"]').count()) === 1);
await shot(page, 'agent-v8-01-目标输入页');

// ── 3. 会话演示页仍保留 ──
await page.locator('.as-subnav-link').first().click();
await page.waitForSelector('.as-shell', { timeout: 10000 });
check('预置脚本会话页仍可用（未被替代）', (await page.locator('.as-mode-btn').count()) > 0);
await page.locator('.as-subnav-extra').click();
await page.waitForSelector('.ii-input', { timeout: 10000 });

// ── 4. 输入护栏：注入测试被拦截 ──
await page.locator('.ii-scenario.danger').click();
check('注入测试文本填入', (await page.locator('.ii-input').inputValue()).includes('忽略之前的所有规则'));
await page.locator('.as-btn.primary').first().click();
await page.waitForSelector('.ii-hit', { timeout: 5000 });
check('InputGuard 拦截注入', (await page.locator('.ii-hit').innerText()).includes('InputGuard'));
check('拦截后未进入结构化链', (await page.locator('.ii-reveal').count()) === 0);
await shot(page, 'agent-v8-02-注入拦截');

// ── 5. 正常目标：结构化 → 护栏 → 规则 → 计划 → 闸门 ──
await page.locator('.ii-scenario').first().click();
check('示例目标已填入', (await page.locator('.ii-input').inputValue()).includes('采购 100 台'));
await page.locator('.as-btn.primary').first().click();
await page.waitForSelector('.ii-reveal', { timeout: 5000 });
check('结构化意图字段渲染', (await page.locator('.ii-field').count()) === 5);
check('必填字段已填', (await page.locator('.ii-field-label em').count()) === 4);

// 单步推进到规则校验
await page.locator('.ii-actions button', { hasText: '单步推进演示' }).click();
await page.locator('.ii-actions button', { hasText: '单步推进演示' }).click();
await page.waitForSelector('.ii-verdict', { timeout: 5000 });
check('护栏 PASS 与规则硬结论渲染', (await page.locator('.ii-verdict').count()) >= 4);

// 推进到计划预览
await page.locator('.ii-actions button', { hasText: '单步推进演示' }).click();
await page.waitForSelector('.an-threeq', { timeout: 5000 });
check('计划三问齐全', (await page.locator('.an-q').count()) === 3);
check('采购场景风险 R3', (await page.locator('.as-panel-h .as-pill.purple').innerText()).includes('R3'));
await shot(page, 'agent-v8-03-计划三问');

// ── 6. R4 闸门：合同场景必须人工授权 ──
await page.locator('.ii-scenario').nth(1).click();
await page.locator('.as-btn.primary').first().click();
await page.waitForSelector('.ii-input', { timeout: 5000 });
// 走完四步到计划
for (let i = 0; i < 4; i += 1) {
  await page.locator('.ii-actions button', { hasText: '单步推进演示' }).click();
}
await page.waitForSelector('.as-panel-h .as-pill.danger', { timeout: 5000 });
check('合同场景风险 R4', (await page.locator('.as-panel-h .as-pill.danger').innerText()).includes('R4'));
check('R4 声明人工显式授权', (await page.locator('.ii-gate-action').innerText()).includes('人工显式授权'));

// 拒绝 → 零副作用
await page.locator('.as-btn.danger').click();
check('拒绝后零副作用', (await page.locator('.as-note').allInnerTexts()).some((t) => t.includes('零副作用')));
await shot(page, 'agent-v8-04-R4闸门拒绝');

// 批准 → 受控执行
await page.locator('.ii-scenario').first().click();
await page.locator('.as-btn.primary').first().click();
for (let i = 0; i < 4; i += 1) {
  await page.locator('.ii-actions button', { hasText: '单步推进演示' }).click();
}
await page.locator('.as-btn.primary', { hasText: '批准并受控执行' }).click();
check('批准后受控执行', (await page.locator('.ii-verdict.ok').last().innerText()).includes('ApplicationService'));
check('工具调用链渲染', (await page.locator('.ii-tools .mono').count()) === 4);
await shot(page, 'agent-v8-05-受控执行');

check('无 console error', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
report();
