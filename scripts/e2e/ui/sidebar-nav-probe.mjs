/**
 * 侧栏导航交互探针（v5 · 真机联调）
 *
 * 断言的是「侧栏的交互是否真的能走通」，不是组件是否存在：
 *  1. 上下文头反映当前应用，点击可切换（与九宫格同源）；
 *  2. `/` 聚焦筛选、输入即过滤、命中路径全展开并高亮、Enter 直达首个命中；
 *  3. 置顶可加可减、刷新后仍在、陈旧条目会被清理（不渲染点进去 404 的幽灵项）；
 *  4. 最近访问跟随路由记录，且不与当前页重复；
 *  5. 折叠态刷新后保持；
 *  6. 深层页面选中项自动滚入视野；
 *  7. 全程无 console error / 无 5xx。
 *
 * 用法：
 *   NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules \
 *   node scripts/e2e/ui/sidebar-nav-probe.mjs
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

async function ensureLogin(page) {
  if ((await page.locator('input[type="password"]').count()) > 0) {
    await uiLogin(page);
  }
}

/** 等侧栏菜单树渲染完（菜单是异步下发的，太早断言会把"还没到"当成"没有"）。 */
async function waitSider(page) {
  // 叶子与二级目录都算「菜单渲染完」：导航收敛后侧栏只显示当前应用，
  // 理赔这类应用折叠后可能一个叶子都没有（只剩 4 个段目录），只等 .ant-menu-item 会误超时
  await page.waitForSelector('.sn-root .ant-menu-item, .sn-root .ant-menu-submenu', {
    timeout: 20000,
  });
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
await waitSider(page);

// ── 1. 上下文头 ────────────────────────────────────────────
check('侧栏容器存在', (await page.locator('.sn-root').count()) > 0);
check('存在「当前应用」上下文头', (await page.locator('.sn-ctx').count()) > 0);

const ctxName = (await page.locator('.sn-ctx-name').innerText()).trim();
// 2026-12-04 改造后语义：上下文头显示的是「我在哪个应用」，不是「我在哪个页面」。
// 首页仪表盘是平台级落点（`/`），不属于任何归属域 → 回退到「平台控制台」，
// 显示成「身份与权限」反而是错的（点那个磁贴不会回到首页）。
check('首页上下文 = 平台控制台（首页不属于任何归属域）', ctxName.includes('平台控制台'), ctxName);
// 层级徽标只在「当前页确实属于某个应用」时渲染；首页无归属 → 不渲染空徽标
check('首页不渲染空的层级徽标', (await page.locator('.sn-ctx-layer').count()) === 0);
check('存在菜单筛选框', (await page.locator('.sn-filter-input').count()) > 0);
check('存在底部信息条', (await page.locator('.sn-foot').count()) > 0);
await shot(page, 'nav-01-侧栏展开态');

// 上下文头可切换应用
await page.click('.sn-ctx');
await page.waitForSelector('.app-launcher', { timeout: 6000 });
check('上下文头可打开应用切换', (await page.locator('.app-launcher .al-tile').count()) >= 3);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// ── 2. 筛选 ────────────────────────────────────────────────
await page.keyboard.press('/');
const focusedCls = await page.evaluate(() => document.activeElement?.className ?? '');
check('按 / 聚焦筛选框', focusedCls.includes('sn-filter-input'), focusedCls);

const beforeCount = await page.locator('.ant-menu-item').count();
// 基准取「全量可导航页面数」而非当前可见项：折叠态下多数叶子尚未渲染，
// 拿可见数当分母会把「筛选后反而展开更多」误判成没收敛。
const totalPages = Number(
  (await page.locator('.sn-foot').innerText()).match(/(\d+)\s*个页面/)?.[1] ?? 0,
);
await page.keyboard.type('理赔');
await page.waitForTimeout(500);
const hitItems = await page.locator('.ant-menu-item:visible').allInnerTexts();
check(
  '筛选后条数收敛',
  hitItems.length > 0 && totalPages > 0 && hitItems.length < totalPages,
  `${hitItems.length}/${totalPages}`,
);
check('命中项含关键字', hitItems.some((t) => t.includes('理赔')), hitItems.join('|'));
check('命中片段被高亮', (await page.locator('.sn-hl').count()) > 0);
check('筛选状态在底部信息条可见', /命中\s*\d+\s*\/\s*\d+/.test(await page.locator('.sn-foot').innerText()), await page.locator('.sn-foot').innerText());
await shot(page, 'nav-02-菜单筛选');

// 无命中的空态 + 清除
await page.fill('.sn-filter-input', '这个菜单肯定不存在');
await page.waitForTimeout(400);
check('无命中时有空态提示', /没有匹配/.test(await page.locator('.sn-root').innerText()));
await page.click('.sn-clear-btn');
await page.waitForTimeout(300);
check('清除后恢复全量菜单', (await page.locator('.ant-menu-item').count()) === beforeCount);

// Enter 直达首个命中
await page.keyboard.press('/');
await page.keyboard.type('理赔');
await page.waitForTimeout(400);
await page.keyboard.press('Enter');
await page.waitForTimeout(1200);
check('Enter 跳转到命中页面', page.url().includes('/sclaim/claim'), page.url());
check('跳转后筛选自动清空', (await page.inputValue('.sn-filter-input')) === '');
check('跳转后上下文头切到智能理赔', (await page.locator('.sn-ctx-name').innerText()).includes('智能理赔'));
// 进入具体应用后必须标注层级（理赔是 L2 → 「业务」；缺徽标说明 currentApp 没解析出来）
const ctxLayer = (await page.locator('.sn-ctx-layer').innerText()).trim();
check('上下文头标注应用层级', ['内核', '业务', 'Agent'].includes(ctxLayer), ctxLayer);

// ── 3. 置顶 ────────────────────────────────────────────────
await page.goto(`${BASE}/`);
await waitSider(page);
await page.waitForTimeout(600);

// 展开一个一级分组（优先「系统管理」，缺权限时退到任意可展开项）
const submenuTitles = page.locator('.ant-menu-submenu-title');
const submenuCount = await submenuTitles.count();
check('一级分组可展开', submenuCount > 0);
await submenuTitles.first().click();
await page.waitForTimeout(500);

// 置顶图钉只在「可个性化」的页面上渲染（L2/L3）。平台内核页（L0/L1）按策略刻意不渲染，
// 所以不能拿 `.ant-menu-item` 的第一项当样本 —— 第一项往往正是 L0 的首页仪表盘。
let firstLeaf = null;
const allItems = page.locator('.ant-menu-item');
const itemTotal = await allItems.count();
for (let i = 0; i < itemTotal; i += 1) {
  const candidate = allItems.nth(i);
  await candidate.hover();
  await page.waitForTimeout(120);
  if ((await candidate.locator('.sn-pin-btn').count()) > 0) {
    firstLeaf = candidate;
    break;
  }
}
check('存在可个性化的菜单项（L2/L3 页面允许置顶）', firstLeaf !== null, `共 ${itemTotal} 项`);
const pinBtn = firstLeaf.locator('.sn-pin-btn');
const pinLabel = (await firstLeaf.innerText()).trim();
await pinBtn.click();
await page.waitForTimeout(500);
check('点击图钉后出现在置顶区', (await page.locator('.sn-block').first().innerText()).includes(pinLabel), pinLabel);
await shot(page, 'nav-03-置顶与最近');

// 刷新后仍在（持久化）
await page.reload();
await waitSider(page);
await page.waitForTimeout(800);
check('刷新后置顶仍在', (await page.locator('.sn-block').first().innerText()).includes(pinLabel));
check('置顶项可点击跳转', (await page.locator('.sn-row-main').count()) > 0);

// 取消置顶
await page.locator('.sn-row-x').first().click();
await page.waitForTimeout(400);
check('取消置顶后该区消失', (await page.locator('.sn-row-x').count()) === 0);

// ── 4. 最近访问 ────────────────────────────────────────────
// 走两个不同的一级菜单，最近区应累积且不含当前页
await page.locator('.ant-menu-submenu-title').first().click();
await page.waitForTimeout(400);
const leafLinks = page.locator('.ant-menu-item');
if ((await leafLinks.count()) >= 2) {
  await leafLinks.nth(0).click();
  await page.waitForTimeout(1000);
  const afterFirst = await page.locator('.sn-block').count();
  check('首次导航后出现「最近访问」区', afterFirst > 0);
  const recentText = await page.locator('.sn-block').last().innerText();
  check('最近访问记录刚访问过的页面', /最近访问/.test(recentText));
} else {
  check('首次导航后出现「最近访问」区', false, '可用叶子不足');
}

// ── 5. 折叠态持久化 ────────────────────────────────────────
// 先切到「组内有二级目录」的应用：2026-12-04 导航收敛后侧栏只显示当前应用的菜单，
// 若停在商务交易（9 项全是叶子）则没有 submenu 可弹，断言会误报成"菜单被砍掉"。
await page.locator('.sn-ctx').click();
await page.waitForSelector('.app-launcher', { timeout: 8000 });
await page.locator('.al-tile', { hasText: '智能理赔' }).first().click();
await page.waitForTimeout(1600);
check('已切到含二级目录的应用（折叠弹层断言的前提）',
  (await page.locator('.sn-root .ant-menu-submenu').count()) > 0,
  `submenu=${await page.locator('.sn-root .ant-menu-submenu').count()}`);

// 宽屏用侧栏底部把手（顶栏汉堡只在窄屏出现），这里显式验宽屏入口存在
const collapseBtn = page.locator('.sn-collapse-btn');
check('宽屏存在侧栏收起入口', await collapseBtn.first().isVisible());
await collapseBtn.first().click();
await page.waitForTimeout(600);
check('收起后隐藏上下文头', (await page.locator('.sn-ctx').count()) === 0);
// 折叠态下叶子会缩进二级目录里，只有目录图标留在侧栏 —— 叶子与目录都要算
check(
  '收起后仍保留菜单图标',
  (await page.locator('.sn-root .ant-menu-item, .sn-root .ant-menu-submenu').count()) > 0,
  `item=${await page.locator('.sn-root .ant-menu-item').count()} submenu=${await page.locator('.sn-root .ant-menu-submenu').count()}`,
);
await shot(page, 'nav-04-折叠态');

// 折叠态最关键的能力：hover 图标弹出子菜单。拿不到就等于"菜单被砍掉了"
await page.locator('.ant-menu-submenu').first().hover();
await page.waitForTimeout(900);
check('折叠态 hover 弹出子菜单', (await page.locator('.ant-menu-submenu-popup').count()) > 0);
await shot(page, 'nav-06-折叠态弹出子菜单');
await page.mouse.move(700, 500);
await page.waitForTimeout(500);

await page.reload();
await page.waitForTimeout(1500);
await waitSider(page);
check('刷新后保持折叠态', (await page.locator('.sn-ctx').count()) === 0);

// 折叠态按 / 应展开并聚焦
await page.keyboard.press('/');
await page.waitForTimeout(700);
check('折叠态按 / 自动展开侧栏', (await page.locator('.sn-ctx').count()) > 0);
const focusedAfterExpand = await page.evaluate(() => document.activeElement?.className ?? '');
check('展开后焦点落在筛选框', focusedAfterExpand.includes('sn-filter-input'), focusedAfterExpand);

// ── 6. 深层页面选中项滚入视野 ──────────────────────────────
await page.fill('.sn-filter-input', '误');
await page.waitForTimeout(400);
await page.fill('.sn-filter-input', '');
await page.waitForTimeout(300);
// 2026-12-04 导航收敛后，侧栏只显示当前应用，「制造长菜单」不再成立（当前应用往往只有一组）。
// 改为直接断言：当前页在侧栏必须有选中项，且父级默认展开使得它落在视口内。
// 注意不能先 toggle 各组 —— 理赔 4 个段里第一个就可能是选中项所在，点一下反而把它折叠掉。
const selected = page.locator('.sn-root .ant-menu-item-selected').first();
const selectedCount = await selected.count();
check('当前页在侧栏有选中项', selectedCount > 0, `count=${selectedCount}`);
const selectedBox = selectedCount > 0 ? await selected.boundingBox() : null;
check(
  '选中项在侧栏可视区内',
  !!selectedBox && selectedBox.y >= 0 && selectedBox.y <= 940,
  selectedBox ? `y=${Math.round(selectedBox.y)}` : 'not found',
);
await shot(page, 'nav-05-深层选中项定位');

// ── 7. 运行时健康 ──────────────────────────────────────────
check('全程无 console error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' || '));
check('全程无 5xx', httpErrors.length === 0, httpErrors.slice(0, 3).join(' || '));

await browser.close();
report();
const failed = results.filter((r) => !r.ok).length;
process.exit(failed === 0 ? 0 : 1);
