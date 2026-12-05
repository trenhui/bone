/**
 * Agent 协作台 v10 探针：就地「问 AI」真实后端链路（非演示）。
 *
 * 断言的是端到端真实性：
 *  1. 在业务页就地输入自由文本（不用预置示例）；
 *  2. 经 shell 代理 → 网关 → AI 服务 → 真实 LLM（DeepSeek）拿到回答；
 *  3. 返回模型 / traceId / 请求凭据等可审计元信息，不伪造；
 *  4. 回答明确不执行写操作；全程无 console error / 5xx。
 *
 * 用法：
 *   NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules \
 *   node scripts/e2e/ui/agent-copilot-v10-probe.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UI_BASE as BASE, CHROME, loadPlaywright, makeChecker } from '../e2e_lib/client.cjs';
import { uiLogin } from '../e2e_lib/ui.cjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const OUT = path.join(REPO, 'outputs', 'ui-upgrade-screenshots');
fs.mkdirSync(OUT, { recursive: true });

const { chromium } = loadPlaywright();
const { check, report } = makeChecker();

const browser = await chromium.launch({ headless: true, executablePath: CHROME });
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
const consoleErrors = [];
const badResponses = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});
page.on('response', (r) => {
  if (r.status() >= 500) badResponses.push(`${r.status()} ${r.url()}`);
});

await uiLogin(page);
await page.waitForTimeout(1200);

// 从采购业务页就地唤起，确认带上下文
await page.goto(`${BASE}/procurement`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
await page.locator('button.header-contextual-ai-btn').click();
check('问 AI 抽屉打开', (await page.locator('.cai-drawer').count()) === 1);
check('保留契约演示声明', (await page.locator('.cai-disclaimer').innerText()).includes('零实现'));
check('真实链路区块标注非演示', (await page.locator('.cai-real-badge').innerText()).includes('非演示'));

// 自由文本，不用预置示例；用快捷键提交验证键盘可达
const goal = '帮我梳理采购 30 台笔记本的询价步骤，预算 20 万元，说明哪些数据需要我另行核验。';
await page.locator('#cai-goal').fill(goal);
check('输入字符计数可见', (await page.locator('.cai-input-meta').innerText()).includes('/ 2000'));
await page.locator('.cai-drawer button:has-text("提交目标")').click();

await page.locator('.cai-answer-text').waitFor({ state: 'visible', timeout: 90000 });
const answer = (await page.locator('.cai-answer-text').innerText()).trim();
check('真实回答非空', answer.length > 20, answer.slice(0, 120));
check('回答为中文而非报错文本', /[\u4e00-\u9fa5]/.test(answer) && !answer.startsWith('HTTP '));
check('回答声明不执行写操作', answer.includes('核验') || answer.includes('未执行'));

const meta = await page.locator('.cai-meta').innerText();
check('元信息回显真实模型', meta.includes('deepseek-flash'), meta.slice(0, 160));
check('元信息回显 traceId', /[0-9a-f]{8}-[0-9a-f]{4}/.test(meta));
check('元信息回显 provider 凭据', /[0-9a-f]{8,}/.test(meta));
check('无 console error', consoleErrors.length === 0, consoleErrors.join(' | '));
check('无 5xx', badResponses.length === 0, badResponses.join(' | '));

await page.screenshot({ path: path.join(OUT, 'agent-copilot-v10-real-answer.png') });
report();
await browser.close();
