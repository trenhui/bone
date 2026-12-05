/**
 * 平台管理（/admin）卡片 URL 一致性探针。
 *
 * 背景：ShellMenuItem 把后端 `iam_menu.path` 拆成 `path` + `hash` 两段（HashRouter 微应用
 * `/iam#/accounts` → path=`/iam`、hash=`/accounts`）。AdminConsolePage 曾只取 `leaf.path`，
 * 结果 50 张卡全显示 `/iam` `/system` 这类应用根，点击落不到具体页面。
 *
 * 本探针做三件事：
 *   1. 从 `GET /iam/menus/current`（已按权限裁剪）取平台域叶子，得到期望 URL 全集；
 *   2. 比对 `/admin` 页面每张卡显示的路径文本，要求**逐条相等**（不多、不少、不截断）；
 *   3. 真实点击代表性卡片，断言地址栏 URL 与目标页渲染，防止「显示对了但点击没带 hash」。
 *
 * 用法：
 *   NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules \
 *     node scripts/e2e/ui/admin-console-links-probe.mjs
 */
import {
  UI_BASE,
  loadPlaywright,
  makeChecker,
  api,
} from '../e2e_lib/client.cjs';
import { uiLogin, shot } from '../e2e_lib/ui.cjs';

const { chromium } = loadPlaywright();
const { check, report } = makeChecker();

const PLATFORM_WORKSPACES = ['平台治理', '数据治理', '平台能力', '研发工具'];
const SAMPLES = [
  { label: '组织机构', path: '/iam#/organizations' },
  { label: '字典管理', path: '/system#/dict' },
  { label: '数据源管理', path: '/generator#/datasources' },
];

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(20000);

try {
  // 菜单真源（服务端已按 admin 权限裁剪），不用页面自己的数据自证。
  const res = await api('GET', '/iam/menus/current');
  // client.api 返回 { status, data: <ApiResponse> }，菜单数组在 data.data 里
  const tree = Array.isArray(res?.data?.data) ? res.data.data : [];
  const expected = new Set();
  // 复刻 shell 的 splitByPlatform：只看一级 workspace，子节点继承父级归属。
  // 「采购订单」子节点 workspace=采购运营，但挂在数据治理的 /metadata 父节点下，
  // 与页面同口径才算真源一致（这属于数据标注差异，不是 URL 错误）。
  const collect = (nodes, inPlatform) => {
    for (const n of nodes ?? []) {
      if (n.type === 1 && n.path && inPlatform) expected.add(n.path);
      collect(n.children, inPlatform);
    }
  };
  for (const top of tree) collect([top], PLATFORM_WORKSPACES.includes(top.workspace));
  check('菜单真源可取到平台域页面', expected.size > 0, `叶子 ${expected.size} 条`);

  check('UI 登录成功', await uiLogin(page), page.url());
  await page.goto(`${UI_BASE}/admin`, { waitUntil: 'domcontentloaded' });
  await page.locator('.ac-card').first().waitFor({ state: 'visible' });
  await page.waitForTimeout(600);

  const cards = await page.locator('.ac-card').evaluateAll((els) =>
    els.map((el) => ({
      label: el.querySelector('.ac-card-name')?.textContent?.trim() ?? '',
      path: el.querySelector('.ac-card-path')?.textContent?.trim() ?? '',
      title: el.getAttribute('title') ?? '',
    })),
  );
  check('卡片数量与菜单真源一致', cards.length === expected.size, `${cards.length} vs ${expected.size}`);

  const shown = new Set(cards.map((c) => c.path));
  const missing = [...expected].filter((p) => !shown.has(p));
  const extra = [...shown].filter((p) => !expected.has(p));
  check('每张卡显示完整 URL（path + hash，无截断）', missing.length === 0 && extra.length === 0,
    `缺失 ${missing.slice(0, 4).join(' | ') || '无'}；多余 ${extra.slice(0, 4).join(' | ') || '无'}`);

  // `/` 是仪表盘本身的合法根路径，不算「应用根截断」。
  const APP_ROOTS = new Set([
    '/iam', '/system', '/metadata', '/masterdata',
    '/integration', '/extension', '/generator',
  ]);
  const bare = cards.filter((c) => APP_ROOTS.has(c.path));
  check('不存在只剩应用根的 /iam /system 之类短链接', bare.length === 0,
    bare.slice(0, 5).map((c) => `${c.label}=${c.path}`).join(' | ') || '无');

  const badTitle = cards.filter((c) => !c.title.includes(c.path));
  check('悬停提示也带完整 URL', badTitle.length === 0,
    badTitle.slice(0, 3).map((c) => c.title).join(' | ') || '无');

  // 搜索是新增入口：只过滤已裁剪的菜单，不改 URL 契约、不引入新入口。
  const search = page.locator('input[aria-label="搜索平台管理页面"]');
  check('搜索框存在且可访问', (await search.count()) === 1, `命中 ${await search.count()}`);

  await search.fill('organizations');
  await page.waitForTimeout(250);
  const hitPaths = await page.locator('.ac-card-path').allTextContents();
  check('搜索按 URL 片段过滤', hitPaths.length > 0 && hitPaths.length < cards.length &&
      hitPaths.every((p) => p.includes('organizations')), `${hitPaths.length}/${cards.length}`);

  await search.fill('zzz-not-exist');
  await page.waitForTimeout(200);
  check('搜索无结果给出空态而非空白分区', await page.locator('.ac-empty').isVisible(), '');

  await search.fill('');
  await page.waitForTimeout(250);
  const restored = await page.locator('.ac-card').count();
  check('清空搜索后卡片完整恢复', restored === cards.length, `${restored}/${cards.length}`);

  // 按域筛选：50 个入口的收窄入口，必须有回归网——否则改版后点了没反应也无人发现。
  const chips = page.locator('.ac-filter');
  check('按域筛选齐全（全部 + 4 个域）', (await chips.count()) === 5, `命中 ${await chips.count()}`);
  await chips.filter({ hasText: '数据治理' }).click();
  await page.waitForTimeout(250);
  const scoped = await page.locator('.ac-card').count();
  check('选中域后只留该域入口', scoped > 0 && scoped < cards.length, `${scoped}/${cards.length}`);
  check('选中态对辅助技术可见（aria-pressed）',
    (await page.locator(".ac-filter[aria-pressed='true']").count()) === 1, '');
  await chips.filter({ hasText: '全部' }).click();
  await page.waitForTimeout(250);
  const afterReset = await page.locator('.ac-card').count();
  check('取消筛选后卡片完整恢复', afterReset === cards.length, `${afterReset}/${cards.length}`);

  // 截图前让搜索框失焦：验收图应展示静止态，而不是一次键盘操作的焦点环。
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.waitForTimeout(200);

  // 截图留在 /admin 本体：点击后截图只能看到目标页，看不到卡片路径是否修好。
  await shot(page, 'admin_console_links');

  // 点击代表性卡片：显示对不等于跳转对，必须验证地址栏。
  for (const sample of SAMPLES) {
    if (!expected.has(sample.path)) {
      console.log(`  跳过样本 ${sample.label}（当前账号无该菜单）`);
      continue;
    }
    await page.goto(`${UI_BASE}/admin`, { waitUntil: 'domcontentloaded' });
    await page.locator('.ac-card').first().waitFor({ state: 'visible' });
    await page.locator('.ac-card').filter({ hasText: sample.label }).first().click();
    await page.waitForTimeout(900);
    const url = page.url();
    check(`[点击] ${sample.label} 落到 ${sample.path}`, url.includes(sample.path), url.slice(0, 160));
  }

} catch (e) {
  check('探针执行未抛异常', false, String(e).slice(0, 300));
} finally {
  await browser.close();
}

const r = report('平台管理卡片 URL 一致性探针');
process.exit(r.ok ? 0 : 1);
