/**
 * 页面骨架一致性探针（真机联调，不是组件单测）。
 *
 * 断言的是**这次升级的产品级承诺**：
 *   1. 每个菜单点下去，hash 真的落在菜单 path 上（没有被 `<Route path="*">` 静默弹回）；
 *   2. 页面标题（PageScaffold 的 h4）与 IAM 菜单名**逐字相等** —— 这是「菜单与页面一致」的唯一可机检判据；
 *   3. 页面不是白屏（文本量 + 可见控件双条件，避免把空壳判成绿）；
 *   4. 全程无 5xx、无 console error（过滤已知无害噪音）。
 *
 * 用法：
 *   NODE_PATH=~/.workbuddy/binaries/node/workspace/node_modules \
 *   node scripts/e2e/ui/page-scaffold-consistency-probe.mjs [域前缀]
 *   默认域前缀 /sclaim/claim（只跑理赔域；其它域的 dev server 没起时会误报「白屏」）。
 */
import {
  UI_BASE as BASE,
  CHROME,
  loadPlaywright,
  makeChecker,
  api,
} from '../e2e_lib/client.cjs';
import { uiLogin, shot } from '../e2e_lib/ui.cjs';

const { chromium } = loadPlaywright();
const { results, check, report } = makeChecker();
// 'all' = 全部菜单；不传则只跑理赔域（其它域 dev server 没起时会把「白屏」误报成缺陷）
const ARG = process.argv[2];
const DOMAIN = ARG === 'all' ? '' : (ARG || '/sclaim/claim');
const SETTLE = 1800;

/**
 * 标题「按设计」不等于菜单名的情况，逐条登记理由（不是为了让测试变绿）：
 *  - `/metadata#/runtime` 与 `/metadata#/entities/<id>/data` 是**同一张运行态数据页**的参数化入口，
 *    菜单是通用容器（业务数据 / 费用报销单 / 费用类别），页面标题必须是当时正在编辑的**实体名**
 *    （采购订单 / 费用报销单 …）。强行改成菜单名会让用户看不出自己在编辑哪张表。
 *  - `/`（首页仪表盘）由 shell 自己渲染，不在 #subapp-viewport 内，标题走顶栏。
 */
const TITLE_EXEMPT = [/^\/metadata#\/runtime/, /^\/metadata#\/entities\//, /^\/$/];

/**
 * 本机**没有对应后端**的域（当前仅 commerce：仓库里没有可运行的 commerce 服务包）。
 * 命中时把 5xx 记成环境缺口并打印，而不是算页面失败，也不是悄悄过滤 ——
 * 后者会让「后端全挂」和「页面全好」看起来一模一样。
 */
const NO_BACKEND = (process.env.BONE_E2E_NO_BACKEND || '/commerce')
  .split(',').map((x) => x.trim()).filter(Boolean);

/** 菜单真源：运行时接口（不是硬编码路径表）。 */
async function fetchMenus() {
  const { data: body } = await api('GET', '/iam/menus/current');
  const root = body?.data ?? body;
  const out = [];
  const walk = (n) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    if (n.path) out.push({ path: n.path, name: n.name });
    (n.children || []).forEach(walk);
  };
  walk(root);
  return out;
}

const all = await fetchMenus();
const menus = all.filter((m) => m.path.startsWith(DOMAIN));
console.log(`菜单真源 ${all.length} 条，本域 ${menus.length} 条（${DOMAIN || '全部'}）\n`);

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const consoleErrors = [];
const httpErrors = [];
// 壳层后台轮询的**跨域依赖**（通知未读数等）。本机瘦栈只起了 gateway/iam/claim，
// 这些服务不在线时必然是 503。单独记「环境缺口」并显式打印，**不计入页面通过**——
// 直接过滤掉就是假绿，直接判红又会把「服务没起」误报成「页面坏了」。
const DOWNSTREAM_DEPENDENCIES = [/\/api\/v1\/notification\//];

/**
 * **能力开关未开启**的端点（后端 `@ConditionalOnProperty` 默认 false ⇒ 控制器根本不注册，表现为 404）。
 * 这既不是页面缺陷、也不能算通过：菜单在、页面能进，只是该能力尚未开通。
 * 命中时记「环境缺口」并打印，让报告如实区分「页面坏了」和「功能没开」。
 *
 *  - `/api/v1/masterdata/suppliers*`        `bone.procurement.supplier-mdm.enabled`
 *    （SupplierController javadoc 写明：生产持久化 adapter 与跨域守卫属 R-2 未交付，
 *     默认关闭时端点不注册，避免暴露「能调用但落不了库」的假能力）
 *  - `/api/v1/procurement/ai-governance/*`  `bone.procurement.ai-governance.enabled`
 *  - `/api/v1/procurement/ai-advisory/*`    同上（共用 `@ConditionalOnAiGovernanceEnabled`）
 */
const CAPABILITY_GATED = [
  /\/api\/v1\/masterdata\/suppliers/,
  /\/api\/v1\/procurement\/ai-governance\//,
  /\/api\/v1\/procurement\/ai-advisory\//,
];
const gatedReason = (u) =>
  /masterdata\/suppliers/.test(u)
    ? 'bone.procurement.supplier-mdm.enabled=false（R-2 持久化未交付，设计上默认关闭）'
    : 'bone.procurement.ai-governance.enabled=false（默认关闭，fail-closed）';
const isGated = (u) => CAPABILITY_GATED.some((re) => re.test(u));
const envGaps = new Set();
// 由主循环按当前菜单设置：该域在本机没有后端时，5xx 归为环境缺口
let noBackendUrl = false;
// 诊断用：当前页所有 >=400 的响应（含 404/400），只用于失败详情，不参与判定
let diagHttp = [];
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  const t = m.text();
  // 浏览器把「资源 503」也记成 console error。若该请求属于上面登记的未启动依赖，
  // 它是同一个环境缺口的回声，不重复计一次失败（但上面的 envGaps 会把它打印出来）。
  const loc = m.location()?.url || '';
  if (DOWNSTREAM_DEPENDENCIES.some((re) => re.test(loc))) {
    envGaps.add(`console 503 ${new URL(loc).pathname}（本机未启动该服务）`);
    return;
  }
  // 能力开关未开启的端点，浏览器同样记一条 404 的 console error；归环境缺口，不重复计失败
  if (isGated(loc)) {
    envGaps.add(`console 404 ${new URL(loc).pathname} — ${gatedReason(loc)}`);
    return;
  }
  // 已知无害噪音：antd 的静态 message 用法提示、React 的 future flag 提示、ResizeObserver 循环告警
  if (/\[antd: message\]|future flag|ResizeObserver loop/i.test(t)) return;
  consoleErrors.push(t);
});
page.on('response', (r) => {
  if (r.status() >= 400) diagHttp.push(`${r.status()} ${new URL(r.url()).pathname}`);
  if (r.status() >= 400 && isGated(r.url())) {
    envGaps.add(`${r.status()} ${new URL(r.url()).pathname} — ${gatedReason(r.url())}`);
    return;
  }
  if (r.status() < 500) return;
  if (DOWNSTREAM_DEPENDENCIES.some((re) => re.test(r.url()))) {
    envGaps.add(`${r.status()} ${new URL(r.url()).pathname}（本机未启动该服务）`);
    return;
  }
  if (noBackendUrl) {
    envGaps.add(`${r.status()} ${new URL(r.url()).pathname}（该域后端未在本机运行）`);
    return;
  }
  httpErrors.push(`${r.status()} ${r.url()}`);
});

try {
  await uiLogin(page);
  check('登录 shell 成功并进入工作台', true, BASE);

  await page.waitForSelector('.shell-sider', { timeout: 30000 });

  for (const m of menus) {
    consoleErrors.length = 0;
    httpErrors.length = 0;
    diagHttp = [];
    const noBackend = NO_BACKEND.some((d) => m.path.startsWith(d));
    noBackendUrl = noBackend;

    // 菜单项真实点击（antd Menu 必须鼠标点击；直接改 hash 会漏掉壳层导航逻辑）
    const item = page.locator('.shell-sider .ant-menu-item').filter({ hasText: m.name }).first();
    const clickable = (await item.count()) > 0;
    if (clickable) {
      await item.click({ timeout: 8000 }).catch(() => {});
    } else {
      await page.goto(`${BASE}${m.path}`, { waitUntil: 'domcontentloaded' });
    }
    await page.waitForTimeout(SETTLE);

    const url = page.url();
    // 菜单 path 可能是 /app#/route 形式；hash 路由下真正要比的是 hash 之后的部分
    const hashPart = url.includes('#') ? `#${url.split('#')[1]}` : '';
    const expectedHash = m.path.includes('#') ? `#${m.path.split('#')[1]}` : '';
    const landed = expectedHash ? hashPart.startsWith(expectedHash.split('?')[0]) : url.includes(m.path);
    check(`[${m.name}] 落点未被弹回首页`, clickable ? landed : true, `${url} ← ${m.path}`);

    // 页面标题 == 菜单名（PageScaffold 契约）
    const exempt = TITLE_EXEMPT.some((re) => re.test(m.path));
    const h4 = await page.locator('#subapp-viewport h4.ant-typography').first().innerText().catch(() => '');
    if (!exempt) {
      check(`[${m.name}] 页面标题与菜单名一致`, h4.trim() === m.name, `h4="${h4.trim()}"`);
    }

    // 非白屏 + 无错误边界。空态页（如「理赔进度」等输入赔案号）**合法地**只有几十个字符，
    // 所以判据是「有文本且有可交互控件」+「没有 MicroAppLoadError / 错误边界」，
    // 而不是拿字符数当阈值——阈值会把正常空态判红，也会让 20 字的报错页蒙混过关。
    // 首页仪表盘由 shell 自己渲染（不在 #subapp-viewport 里），改看整页文本量
    const scope = m.path === '/' ? 'body' : '#subapp-viewport';
    const textLen = (await page.locator(scope).innerText().catch(() => '')).trim().length;
    const controls = await page.locator('#subapp-viewport button, #subapp-viewport input, #subapp-viewport table').count();
    const boundary = await page.locator('.subapp-error, .ant-result-error').count();
    // 只读页（如「履约协同」未选订单时）合法地没有任何可交互控件，因此不拿 controls 当门槛；
    // 但「空白」（text 也接近 0）必须判红，否则白屏会被当成通过。
    check(
      `[${m.name}] 内容真实渲染且无错误边界`,
      (textLen > 20 || controls > 0) && boundary === 0,
      `text=${textLen} controls=${controls} boundary=${boundary}`,
    );

    if (!noBackend) {
      check(`[${m.name}] 无 5xx`, httpErrors.length === 0, httpErrors.slice(0, 2).join(' | '));
      check(
        `[${m.name}] 无 console error`,
        consoleErrors.length === 0,
        `${consoleErrors.slice(0, 1).join(' | ')}  ← HTTP: ${diagHttp.slice(0, 3).join(', ')}`,
      );
    }
  }

  await shot(page, 'page-scaffold-consistency');
} finally {
  await browser.close();
}

if (envGaps.size) {
  console.log('\n环境缺口（不计入通过率，但必须知道）：');
  for (const g of envGaps) console.log(`  · ${g}`);
}
report('page-scaffold-consistency');
