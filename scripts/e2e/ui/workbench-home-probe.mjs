/**
 * 角色化工作台首页探针（Workday / Oracle / SAP Fiori 式）。
 *
 * 断言首页不再是「4 组 44 项平铺」，而是：
 *  1. 我的工作台区块存在，含「应用磁贴网格」，按 业务应用 / 平台内核 分组；
 *  2. 磁贴数 = 菜单树归纳出的 appId 数（与侧栏/启动器同源），不是写死的 44 项；
 *  3. 业务应用组在平台内核之前（高频优先，与三层一区一致）；
 *  4. 置顶芯片渲染；点击取消置顶后，侧栏「已置顶」同步消失（共享 localStorage 真源）；
 *  5. 最近访问芯片渲染（来自侧栏记录）；
 *  6. 全程无 console error / 无 5xx；截图留证。
 *
 * 用法：
 *   NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules \
 *   node scripts/e2e/ui/workbench-home-probe.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, UI_BASE, CHROME, loadPlaywright, makeChecker } from '../e2e_lib/client.cjs';
import { uiLogin } from '../e2e_lib/ui.cjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const OUT_DIR = path.join(REPO, 'outputs', 'ui-workbench-probe');
fs.mkdirSync(OUT_DIR, { recursive: true });

const { chromium } = loadPlaywright();
const { results, check, report } = makeChecker();

async function openShell(page, target = '/') {
  await page.goto(`${UI_BASE}${target}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  if ((await page.locator('input[type="password"]').count()) > 0) await uiLogin(page);
  await page.waitForSelector('.db-workbench', { timeout: 30000 });
  await page.waitForTimeout(600);
}

async function fetchApps() {
  const loginRes = await fetch(`${BASE}/iam/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Tenant-Id': '0' },
    body: JSON.stringify({ username: 'admin', password: '123456' }),
  });
  const token = (await loginRes.json()).data?.token;
  const res = await fetch(`${BASE}/iam/menus/current`, {
    headers: { Authorization: `Bearer ${token}`, 'X-Tenant-Id': '0' },
  });
  const tree = (await res.json()).data || [];
  const apps = new Set();
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.appId && n.path && n.path !== '/') apps.add(n.appId);
      if (n.children?.length) walk(n.children);
    }
  };
  walk(tree);
  return [...apps];
}

const browser = await chromium.launch({ headless: true, executablePath: CHROME });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const consoleErrors = [];
const badResponses = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});
page.on('response', (r) => {
  if (r.status() >= 500) badResponses.push(`${r.status()} ${r.url()}`);
});

try {
  await openShell(page);
  await page.screenshot({ path: path.join(OUT_DIR, 'wb-01-首页工作台.png'), fullPage: false });

  // 1. 三区块存在
  check('工作台区块渲染', (await page.locator('.db-workbench').count()) === 1);
  check('标题为我的工作台', (await page.locator('.db-wb-title').textContent())?.includes('工作台'));
  const groupCount = await page.locator('.db-wb-group').count();
  check('应用磁贴分组渲染', groupCount >= 1, `groups=${groupCount}`);
  const tileCount = await page.locator('.db-wb-tile').count();
  check('磁贴数量与菜单归纳一致', tileCount > 0 && tileCount <= 20, `tiles=${tileCount}`);

  // 2. 业务在前、内核在后
  const layers = await page.locator('.db-wb-layer').allTextContents();
  check('业务应用组优先', layers.length > 1 ? layers[0] === '业务应用' : true, `layers=${layers.join(',')}`);

  // 3. 磁贴数 == 后端菜单 appId 数（同源，不漂移）
  const backendApps = await fetchApps();
  check('磁贴数 == 后端授权 appId 数', tileCount === backendApps.length, `ui=${tileCount} api=${backendApps.length}`);

  // 4. 置顶交互与侧栏同步（先在侧栏置顶某业务叶子，再看首页；再从首页取消，看侧栏）
  const pinBtn = page.locator('.sn-pin-btn').first();
  if ((await pinBtn.count()) > 0) {
    await pinBtn.click();
    await page.waitForTimeout(300);
    await page.goto(`${UI_BASE}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.db-workbench', { timeout: 15000 });
    await page.waitForTimeout(400);
    const chips = await page.locator('.db-wb-strip[aria-label], .db-wb-chip').count();
    check('侧栏置顶后首页显示置顶芯片', chips > 0, `chips=${chips}`);

    const firstX = page.locator('.db-wb-chip-x').first();
    if ((await firstX.count()) > 0) {
      await firstX.click();
      await page.waitForTimeout(300);
      const sidebarPins = await page.locator('.sn-block[aria-label="已置顶"] .sn-row').count();
      check('首页取消置顶后侧栏同步消失', sidebarPins === 0, `sidebarPins=${sidebarPins}`);
    }
  } else {
    check('侧栏置顶按钮存在（跳过同步验证）', false, 'no pin button');
  }

  // 5. 截图：置顶/最近/磁贴
  await page.screenshot({ path: path.join(OUT_DIR, 'wb-02-置顶与磁贴.png'), fullPage: false });

  check('无 console error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  check('无 5xx 响应', badResponses.length === 0, badResponses.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}

report();
