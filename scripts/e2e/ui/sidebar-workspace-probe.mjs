/**
 * 导航收敛探针 · 真机（三层一区）
 *
 * <p>断言改造后的一级导航宽度与归口，而不是"分组标题长得对不对"：
 *  1. 首页侧栏**只有业务域**分组，平台域（治理/数据/能力/研发工具）一个都不出现；
 *  2. 业务分组集合与顺序 == `GET /api/v1/iam/menus/current` 里业务 workspace 去重顺序；
 *  3. 业务应用内**只显示该应用的节点**（兄弟应用不串门）；
 *  4. `/admin` 只显示平台域分组，业务分组不出现，且有「返回业务导航」出口；
 *  5. 平台管理入口的计数 == 平台域叶子数（与真源同源，不是写死的 58）；
 *  6. 单一目录省略仍然成立（理赔四段直接铺开，不出现三层壳）；
 *  7. 平台内核页（L0/L1）不渲染置顶图钉，业务页有；
 *  8. 未分组降级：人为置空 workspace 后落「未分组」而不是消失（请求拦截伪造，不改库）；
 *  9. 全程无 console error / 无 5xx。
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

/** 与前端 `PLATFORM_WORKSPACES` 同源；探针自己写死一份是为了能独立发现前端漂移。 */
const PLATFORM_WORKSPACES = ['平台治理', '数据治理', '平台能力', '研发工具'];
const isPlatform = (ws) => PLATFORM_WORKSPACES.includes((ws ?? '').trim());

const shot = async (page, name) => {
  await page.screenshot({ path: path.join(OUT_DIR, `${name}.png`), fullPage: false });
};

async function openShell(page, target = '/') {
  await page.goto(`${UI_BASE}${target}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  if ((await page.locator('input[type="password"]').count()) > 0) {
    await uiLogin(page);
  }
  await page.waitForSelector('.sn-root .ant-menu-item', { timeout: 30000 });
  await page.waitForTimeout(500);
}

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

/**
 * 统计「会渲染成导航项」的节点数 —— 必须**先剔掉按钮权限点（type=2）**。
 *
 * <p>API 原树里，一个菜单项下面还挂着若干按钮节点（`withPath: 94` 但 `btn: 64`）。
 * 直接按「有没有 children」判断叶子会把这些菜单项当成目录跳过，业务域就会少数 10 条
 * （商务交易 9 + 报销 1），看起来像前端漏渲染。前端 `buildMenuFromNodes` 是先丢按钮、
 * 再看 children 是否为空，这里必须用同一规则，否则探针会诬告产品缺陷。
 */
const leavesOf = (nodes) => {
  const out = [];
  const walk = (ns) => {
    for (const n of ns) {
      if (n.type === 2) continue;
      const kept = (n.children ?? []).filter((c) => c.type !== 2);
      if (kept.length > 0) walk(kept);
      else if (n.path) out.push(n);
    }
  };
  walk(nodes);
  return out;
};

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

await openShell(page, '/');

// ── 期望值：从后端菜单算 ───────────────────────────────────────
const tree = await fetchTree();
const orderedWs = [];
for (const n of tree) {
  const ws = (n.workspace ?? '').trim() || '未分组';
  if (!orderedWs.includes(ws)) orderedWs.push(ws);
}
const expectedBusiness = orderedWs.filter((w) => !isPlatform(w));
const expectedPlatform = orderedWs.filter(isPlatform);

const platformLeaves = leavesOf(tree.filter((n) => isPlatform(n.workspace)));
check('后端菜单里平台域与业务域都存在（前提成立）',
  expectedPlatform.length > 0 && expectedBusiness.length > 0,
  `平台=${expectedPlatform.join('|')} 业务=${expectedBusiness.join('|')}`);

// ── 1. 首页：只有业务域分组 ────────────────────────────────────
const titles = page.locator('.sn-root .ant-menu-item-group-title');
const renderedTitles = (await titles.allInnerTexts()).map((t) =>
  t.replace(/\sL[0-3]\s*$/, '').replace(/\s+/g, ' ').trim(),
);
check('首页侧栏只有业务域分组（平台域已移出）',
  renderedTitles.length === expectedBusiness.length,
  `渲染 ${renderedTitles.length} 个 / 业务域 ${expectedBusiness.length} 个：${renderedTitles.join(' | ')}`);
check('平台域分组一个都没混进首页侧栏',
  !renderedTitles.some((t) => isPlatform(t)),
  renderedTitles.join(' | '));
check('业务分组顺序与后端 workspace 顺序一致',
  JSON.stringify(renderedTitles) === JSON.stringify(expectedBusiness),
  `渲染=${renderedTitles.join(' | ')} 期望=${expectedBusiness.join(' | ')}`);
check('一级宽度收敛到 ≤5（改造前是 8）', renderedTitles.length <= 5, `${renderedTitles.length} 项`);
await shot(page, 'ws-01-首页业务分组');

// ── 2. 首页上下文与页脚计数 ───────────────────────────────────
const ctxHome = (await page.locator('.sn-ctx-name').innerText()).trim();
check('首页上下文回退「平台控制台」', ctxHome.includes('平台控制台'), ctxHome);

const businessLeafCount = leavesOf(tree.filter((n) => !isPlatform(n.workspace))).length;
const footText = (await page.locator('.sn-foot').innerText()).trim();
check('页脚计数只算业务域（不是 94 条全量）',
  footText.includes(`${businessLeafCount} 个页面`),
  `页脚=${footText.replace(/\n/g, ' ')} 期望=${businessLeafCount}`);

// ── 3. 平台管理入口 ──────────────────────────────────────────
const setupEntry = page.locator('.sn-setup-entry');
check('侧栏底部渲染「平台管理」入口', (await setupEntry.count()) === 1);
const setupText = (await setupEntry.innerText()).replace(/\s+/g, ' ').trim();
check('入口标出平台侧页面数（与真源同源）',
  setupText.includes(String(platformLeaves.length)),
  `入口=${setupText} 期望=${platformLeaves.length}`);
await shot(page, 'ws-02-平台管理入口');

// ── 4. 单一目录省略（理赔四段）───────────────────────────────
const claimGroup = page.locator('.sn-root .ant-menu-item-group').filter({ hasText: '理赔运营' });
const claimGroupText = await claimGroup.first().innerText();
check('理赔四段直接铺开在组内（单一目录被省略）',
  ['作业', '查询', '配置', '治理'].every((s) => claimGroupText.includes(s)),
  claimGroupText.slice(0, 160));
check('不出现「理赔运营 > 智能理赔」双层壳', !claimGroupText.includes('智能理赔'),
  claimGroupText.slice(0, 120));
check('理赔四段只出现一次（前端硬编码已删）',
  (claimGroupText.match(/作业/g) ?? []).length === 1, claimGroupText.slice(0, 120));

// ── 5. 进入业务应用 → 只显示该应用 ────────────────────────────
// 理赔组内是 4 个业务段（submenu），叶子要展开一层才点得到
await claimGroup.first().locator('.ant-menu-submenu-title').first().click();
await page.waitForTimeout(700);
await claimGroup.first().locator('.ant-menu-item').first().click();
await page.waitForTimeout(1800);
const inClaimTitles = (await titles.allInnerTexts()).map((t) =>
  t.replace(/\sL[0-3]\s*$/, '').replace(/\s+/g, ' ').trim(),
);
check('业务应用内只剩该应用的分组（应用内聚焦）',
  JSON.stringify(inClaimTitles) === JSON.stringify(['理赔运营']),
  inClaimTitles.join(' | '));
const claimSide = await page.locator('.sn-root').innerText();
check('兄弟应用（采购/商务）的页面不串门',
  !claimSide.includes('采购订单') && !claimSide.includes('商品上架'),
  claimSide.slice(0, 120));
await shot(page, 'ws-03-理赔应用内聚焦');

// ── 6. 平台内核图钉闸门（进 Setup 才看得到它们）────────────────
// 进入应用后组内是折叠的 submenu，`.ant-menu-item` 已挂载但不可见 ——
// 必须用 :visible，否则 hover 会一直等一个永远不显示的节点
const firstItem = page.locator('.sn-root .ant-menu-item:visible').first();
if ((await firstItem.count()) > 0) {
  await firstItem.hover();
  await page.waitForTimeout(250);
}
check('业务页（L2）有置顶图钉', (await page.locator('.sn-root .sn-pin-btn').count()) > 0);

// ── 7. /admin：平台域归口 ────────────────────────────────────
await page.locator('.sn-setup-entry').click();
await page.waitForTimeout(1500);
check('点入口进入 /admin', page.url().includes('/admin'), page.url());
const adminTitles = (await titles.allInnerTexts()).map((t) =>
  t.replace(/\sL[0-3]\s*$/, '').replace(/\s+/g, ' ').trim(),
);
check('/admin 侧栏只有平台域分组',
  adminTitles.every((t) => isPlatform(t)) && adminTitles.length === expectedPlatform.length,
  `渲染 ${adminTitles.length} 个：${adminTitles.join(' | ')}`);
check('/admin 侧栏不含业务分组', !adminTitles.some((t) => t === '理赔运营' || t === '采购运营'),
  adminTitles.join(' | '));
const adminCtx = (await page.locator('.sn-ctx-name').innerText()).trim();
check('/admin 上下文显示「平台管理」', adminCtx.includes('平台管理'), adminCtx);

const domainHeads = page.locator('.ac-domain-name');
check('聚合页按域分区渲染',
  (await domainHeads.count()) === expectedPlatform.length,
  `${await domainHeads.count()}/${expectedPlatform.length}`);
check('聚合页不出现业务页面',
  !(await page.locator('.admin-console').innerText()).includes('理赔申请'));

await page.locator('.sn-setup-entry').click();
await page.waitForTimeout(1200);
check('「返回业务导航」把用户送回业务侧', !page.url().includes('/admin'), page.url());
await shot(page, 'ws-04-返回业务导航');

// ── 8. 未分组降级（请求拦截伪造，不改库）──────────────────────
const page2 = await browser.newPage({ viewport: { width: 1440, height: 940 } });
await page2.route('**/iam/menus/current**', async (route) => {
  const res = await route.fetch();
  const body = await res.json();
  const data = body.data || [];
  // 挑一个**业务域**节点置空：平台域节点在首页本来就不渲染，置空它测不出降级
  const idx = data.findIndex((n) => !isPlatform(n.workspace));
  if (idx >= 0) data[idx].workspace = null;
  await route.fulfill({ response: res, body: JSON.stringify({ ...body, data }) });
});
page2.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(`[degraded] ${m.text().slice(0, 160)}`);
});
await openShell(page2, '/');
const degradedText = await page2.locator('.sn-root').innerText();
check('缺 workspace 的节点降级到「未分组」而不是消失', degradedText.includes('未分组'),
  degradedText.slice(0, 160));
await shot(page2, 'ws-05-未分组降级');
await page2.close();

// ── 9. 洁净度 ────────────────────────────────────────────────
check('无 console error', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));
check('无 5xx 响应', httpErrors.length === 0, httpErrors.slice(0, 2).join(' | '));

await browser.close();
report();
const failed = results.filter((r) => !r.ok).length;
process.exit(failed === 0 ? 0 : 1);
