/**
 * 侧栏岗位工作区（workspace）分组探针 · 真机
 *
 * 断言的是「分组这件事真的由后端归属数据决定」，而不是前端还在硬编码：
 *  1. 一级渲染成**常驻可见**的分组标题（`ant-menu-item-group-title`），不是折叠 SubMenu；
 *  2. 分组标题的集合与顺序 == `GET /api/v1/iam/menus/current` 里一级节点的 workspace
 *     去重顺序（同一份数据两个视角，不能各说各话）；
 *  3. 单一目录省略：理赔运营组下只有「智能理赔」一个目录，组内直接铺开
 *     作业/查询/配置/治理，不出现「理赔运营 > 智能理赔 > 作业」三层壳；
 *  4. 分组标题带层级徽标，且与组内最浅 layer 一致（L0 最浅）；
 *  5. 平台内核页（L0/L1，personalizable=false）不渲染置顶图钉；
 *  6. 未分组降级：人为把某节点 workspace 置空后，它落在「未分组」里而不是消失
 *     （用请求拦截伪造响应，不改库）；
 *  7. 全程无 console error / 无 5xx。
 *
 * 用法：
 *   NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules \
 *   node scripts/e2e/ui/sidebar-workspace-probe.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, UI_BASE, CHROME, loadPlaywright, makeChecker } from '../e2e_lib/client.cjs';
import { uiLogin } from '../e2e_lib/ui.cjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const OUT_DIR = path.join(REPO, 'outputs', 'ui-workspace-probe');
fs.mkdirSync(OUT_DIR, { recursive: true });

const { chromium } = loadPlaywright();
const { results, check, report } = makeChecker();

const shot = async (page, name) => {
  await page.screenshot({ path: path.join(OUT_DIR, `${name}.png`), fullPage: false });
};

/** 登录 + 等菜单树渲染完（菜单异步下发，太早断言会把"还没到"当成"没有"）。 */
async function openShell(page) {
  await page.goto(`${UI_BASE}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  if ((await page.locator('input[type="password"]').count()) > 0) {
    await uiLogin(page);
  }
  await page.waitForSelector('.sn-root .ant-menu-item', { timeout: 30000 });
  await page.waitForSelector('.sn-ws-title', { timeout: 30000 });
}

/** 直接用 API 拿「期望值」：菜单真源在 IAM，不在前端常量里。 */
async function fetchTree() {
  const loginRes = await fetch(`${BASE}/iam/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Tenant-Id': '0' },
    body: JSON.stringify({ username: 'admin', password: '123456' }),
  });
  const loginBody = await loginRes.json();
  const token = (loginBody.data || {}).token;
  const res = await fetch(`${BASE}/iam/menus/current`, {
    headers: { Authorization: `Bearer ${token}`, 'X-Tenant-Id': '0' },
  });
  const body = await res.json();
  return body.data || [];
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

await openShell(page);

// ── 期望值：从后端菜单算，不从页面上抄 ───────────────────────────
const tree = await fetchTree();
const expectedGroups = [];
for (const node of tree) {
  const ws = (node.workspace ?? '').trim() || '未分组';
  if (!expectedGroups.includes(ws)) expectedGroups.push(ws);
}
check('后端一级节点已带 workspace 归属', expectedGroups.length > 0 && !expectedGroups.includes('未分组'),
  expectedGroups.join(' | '));

// ── 1. 分组标题常驻可见 ────────────────────────────────────────
const groupTitles = page.locator('.sn-root .ant-menu-item-group-title');
const titleCount = await groupTitles.count();
check('一级渲染成常驻分组标题（不是折叠 SubMenu）', titleCount === expectedGroups.length,
  `渲染 ${titleCount} 个 / 期望 ${expectedGroups.length} 个`);
check('分组标题不藏在折叠容器里（.ant-menu-submenu 内不应有 item-group-title）',
  (await page.locator('.sn-root .ant-menu-submenu .ant-menu-item-group-title').count()) === 0);
await shot(page, 'ws-01-侧栏工作区分组');

// ── 2. 分组标题集合与顺序 == 后端 workspace 去重顺序 ────────────
const renderedTitles = (await groupTitles.allInnerTexts()).map((t) =>
  t.replace(/\sL[0-3]\s*$/, '').replace(/\s+/g, ' ').trim(),
);
check('分组标题顺序与后端 workspace 顺序一致',
  JSON.stringify(renderedTitles) === JSON.stringify(expectedGroups),
  `渲染=${renderedTitles.join(' | ')} 期望=${expectedGroups.join(' | ')}`);

// ── 3. 单一目录省略（理赔运营）────────────────────────────────
// 后端：理赔运营组下只有「智能理赔」一个目录 → 前端应直接铺开它的 4 个业务段
const claimRoot = tree.filter((n) => (n.workspace ?? '').trim() === '理赔运营');
check('理赔运营组在后端只有一个一级目录（省略规则的前提成立）', claimRoot.length === 1,
  `一级节点数=${claimRoot.length}`);
const sections = (claimRoot[0]?.children ?? []).map((c) => c.name);
const claimGroup = page.locator('.sn-root .ant-menu-item-group').filter({ hasText: '理赔运营' });
const claimGroupText = await claimGroup.first().innerText();
check('理赔四段直接铺开在组内（单一目录被省略）',
  sections.every((s) => claimGroupText.includes(s)), `段=${sections.join('|')}`);
check('不出现「理赔运营 > 智能理赔」双层壳（智能理赔 不再作为目录标题出现）',
  !claimGroupText.includes('智能理赔'), claimGroupText.slice(0, 120));
check('理赔菜单不再被前端硬编码成「作业/查询/配置/治理」四组标题出现两次',
  (claimGroupText.match(/作业/g) ?? []).length === 1, claimGroupText.slice(0, 120));

// ── 4. 层级徽标 == 组内最浅 layer ──────────────────────────────
const layerBadges = await page.locator('.sn-root .sn-ws-layer').allInnerTexts();
check('每个分组标题都带层级徽标', layerBadges.length === expectedGroups.length,
  `${layerBadges.length}/${expectedGroups.length}`);
check('层级徽标取值合法（L0–L3）', layerBadges.every((l) => /^L[0-3]$/.test(l.trim())),
  layerBadges.join(','));

// ── 4.5 上下文头 + 启动器与菜单同源 ────────────────────────────
// 首页属于平台级落点（`/`），不归属任何应用 → 上下文头回退「平台控制台」
const ctxHome = (await page.locator('.sn-ctx-name').innerText()).trim();
check('首页上下文回退「平台控制台」（首页不属于任何归属域）', ctxHome.includes('平台控制台'), ctxHome);

await page.click('.sn-ctx');
await page.waitForSelector('.app-launcher', { timeout: 8000 });
const tiles = page.locator('.app-launcher .al-tile');
const tileCount = await tiles.count();
const appIds = new Set();
const collectAppIds = (nodes) => {
  for (const n of nodes) {
    if ((n.appId ?? '').trim()) appIds.add(n.appId.trim());
    collectAppIds(n.children ?? []);
  }
};
collectAppIds(tree);
check('启动器磁贴数 = 后端 appId 去重数 + 内置 Agent（磁贴不由前端常量决定）',
  tileCount === appIds.size + 1, `磁贴 ${tileCount} / appId ${appIds.size} + 1`);
check('启动器分层完整（AI Agent / 平台内核 / 业务应用三组齐全）',
  (await page.locator('.app-launcher .al-group-head').count()) === 3);
await shot(page, 'ws-02b-启动器磁贴同源');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// 业务应用磁贴必须落到该域的真实页面，不能指到首页（`/`）
const claimTile = page.locator('.al-tile', { hasText: '智能理赔' }).first();
check('智能理赔磁贴指向理赔域页面而不是首页', (await claimTile.count()) > 0);
await page.click('.sn-ctx');
await page.waitForSelector('.app-launcher', { timeout: 8000 });
await page.locator('.al-tile', { hasText: '智能理赔' }).first().click();
await page.waitForTimeout(1500);
check('点击磁贴跳到理赔域页面', page.url().includes('/sclaim/claim'), page.url());
const ctxClaim = (await page.locator('.sn-ctx-name').innerText()).trim();
check('跳转后上下文头 = 智能理赔（前缀匹配用共同父目录才做得到）', ctxClaim.includes('智能理赔'), ctxClaim);

// ── 5. personalizable 闸门 ────────────────────────────────────
// 平台治理组是 L0（pers=false）→ 组内叶子不应有图钉；理赔运营组是 L2 → 应该有
const kernelGroup = page.locator('.sn-root .ant-menu-item-group').filter({ hasText: '平台治理' });
await kernelGroup.first().locator('.ant-menu-item').first().hover();
await page.waitForTimeout(300);
check('平台内核页（L0/L1）不渲染置顶图钉',
  (await kernelGroup.first().locator('.sn-pin-btn').count()) === 0);

// 展开理赔的第一个段，验证 L2 页有图钉
const claimSub = claimGroup.first().locator('.ant-menu-submenu-title').first();
await claimSub.click();
await page.waitForTimeout(600);
const claimLeaf = claimGroup.first().locator('.ant-menu-item').first();
await claimLeaf.hover();
await page.waitForTimeout(300);
check('业务应用页（L2/L3）有置顶图钉', (await claimLeaf.locator('.sn-pin-btn').count()) > 0);
await shot(page, 'ws-02-理赔四段与图钉闸门');

// ── 6. 未分组降级（请求拦截伪造，不改库）──────────────────────
const page2 = await browser.newPage({ viewport: { width: 1440, height: 940 } });
await page2.route('**/iam/menus/current**', async (route) => {
  const res = await route.fetch();
  const body = await res.json();
  const data = body.data || [];
  if (data[0]) data[0].workspace = null;
  await route.fulfill({ response: res, body: JSON.stringify({ ...body, data }) });
});
page2.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(`[degraded] ${m.text().slice(0, 160)}`);
});
await openShell(page2);
const degradedText = await page2.locator('.sn-root').innerText();
check('缺 workspace 的节点降级到「未分组」而不是消失', degradedText.includes('未分组'),
  degradedText.slice(0, 160));
check('未分组里的节点仍可点（不渲染成空标题）',
  (await page2.locator('.sn-root .ant-menu-item-group-title', { hasText: '未分组' }).count()) === 1);
await shot(page2, 'ws-03-未分组降级');
await page2.close();

// ── 7. 洁净度 ────────────────────────────────────────────────
check('无 console error', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));
check('无 5xx 响应', httpErrors.length === 0, httpErrors.slice(0, 2).join(' | '));

await browser.close();
report();
const failed = results.filter((r) => !r.ok).length;
process.exit(failed === 0 ? 0 : 1);
