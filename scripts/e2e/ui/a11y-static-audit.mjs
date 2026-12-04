/**
 * 前端可访问性静态审计（a11y-static-audit.mjs）
 *
 * 为什么是静态审计
 * ----------------
 * 运行时审计（axe / Playwright）只能覆盖「点到的页面」，而 BONE 有 11 个微应用、
 * 上百个页面，其中大量页面的数据来自活库，CI 里无法稳定复现。静态审计不依赖数据，
 * 可以覆盖全部源码，用来守住**机械可判定**的四类无障碍缺陷（WCAG 2.1.1 / 4.1.2 / 1.1.1）：
 *
 *   A. 图标按钮没有可访问名（`<Button icon={...} />` 无 children、无 aria-label/title）
 *      —— 读屏只念「按钮」，键盘用户看不出用途。
 *   B. 非交互元素绑 onClick（div/span/li/i 上有 onClick 却无 role/tabIndex/onKeyDown）
 *      —— 鼠标能点、键盘 Tab 不到，WCAG 2.1.1 直接违反。
 *   C. 图片缺 alt、链接既无 href 也无可访问名。
 *   D. Modal / Drawer 没有标题（无 title、无 aria-label）—— 弹出层对读屏是「无名对话框」。
 *
 * 判据刻意保守：只有「确定缺名/确定不可聚焦」才报，宁可漏报不制造噪音。
 * 需要跨文件信息才能判断的规则（如 heading 层级、表单 label 关联）不在此列。
 *
 * 用法：
 *   node scripts/e2e/ui/a11y-static-audit.mjs              # 汇总表（report-only，恒 exit 0）
 *   node scripts/e2e/ui/a11y-static-audit.mjs --details    # 逐条明细
 *   node scripts/e2e/ui/a11y-static-audit.mjs --json out.json
 *   node scripts/e2e/ui/a11y-static-audit.mjs --check      # 门禁：有发现即 exit 1
 *
 * 退出码：不带 --check 时恒为 0（只报告，避免本地随手一跑就「失败」）；
 *         带 --check 时有发现 exit 1、无发现 exit 0。
 *         门禁必须显式带 --check —— 只跑不带参数的版本是恒绿假门禁。
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '../../..');
const FRONTEND = join(ROOT, 'bone-frontend');
const ts = require(join(FRONTEND, 'node_modules/typescript'));

const args = process.argv.slice(2);
const DETAILS = args.includes('--details');
const CHECK = args.includes('--check');
const JSON_OUT = (() => {
  const i = args.indexOf('--json');
  return i >= 0 ? resolve(process.cwd(), args[i + 1]) : '';
})();

/** 扫描范围：全部微应用 + 平台 UI 包（共享组件自身也要守同一套规则）。 */
const SCAN_DIRS = [
  ...readdirSync(join(FRONTEND, 'apps')).map((d) => join(FRONTEND, 'apps', d, 'src')),
  join(FRONTEND, 'packages/ui/design-system/src'),
];

const SKIP_SEGMENTS = ['node_modules', 'dist', 'build', 'coverage', '__tests__'];

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (SKIP_SEGMENTS.some((s) => name === s)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.tsx$/.test(name) && !/\.(test|spec)\.tsx$/.test(name)) out.push(full);
  }
  return out;
}

const INTERACTIVE_TAGS = new Set(['button', 'a', 'input', 'select', 'textarea', 'summary']);
const CLICKABLE_HOST_TAGS = new Set(['div', 'span', 'li', 'td', 'tr', 'i', 'p', 'section', 'strong']);
const HEADING = /^h[1-6]$/;

function attrName(node) {
  return node.name.getText();
}

function getAttr(opening, name) {
  for (const prop of opening.attributes.properties) {
    if (ts.isJsxAttribute(prop) && attrName(prop) === name) return prop;
  }
  return null;
}

function hasAttr(opening, ...names) {
  return names.some((n) => getAttr(opening, n) !== null);
}

/** 属性值是否为「确定非空」：字符串字面量非空，或任意表达式（运行时才知道）。 */
function attrHasValue(prop) {
  if (!prop) return false;
  if (prop.initializer === undefined) return false; // 布尔简写 aria-hidden
  if (ts.isStringLiteral(prop.initializer)) return prop.initializer.text.trim().length > 0;
  return true;
}

function tagOf(node) {
  const tag = node.tagName;
  return ts.isIdentifier(tag) ? tag.text : tag.getText();
}

function hasVisibleChildren(node) {
  if (ts.isJsxSelfClosingElement(node)) return false;
  return node.children.some((c) => {
    if (ts.isJsxText(c)) return c.text.trim().length > 0;
    return true; // 表达式 / 元素子节点 —— 视为有内容
  });
}

function lineOf(sourceFile, node) {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

function snippet(sourceFile, node) {
  return node.getText(sourceFile).replace(/\s+/g, ' ').slice(0, 120);
}

/** onClick 体是否只有一次 stopPropagation()（纯冒泡切断，不是交互）。 */
function isStopPropagationOnly(prop) {
  const init = prop?.initializer;
  if (!init || !ts.isJsxExpression(init) || !init.expression) return false;
  const fn = init.expression;
  if (!ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) return false;
  if (fn.body && !ts.isBlock(fn.body)) {
    return isStopPropagationCall(fn.body);
  }
  const body = fn.body;
  if (!body || !ts.isBlock(body)) return false;
  const meaningful = body.statements.filter((st) => !ts.isEmptyStatement(st));
  if (meaningful.length !== 1) return false;
  const st = meaningful[0];
  return ts.isExpressionStatement(st) && isStopPropagationCall(st.expression);
}

function isStopPropagationCall(node) {
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  const name = ts.isPropertyAccessExpression(callee) ? callee.name.getText() : callee.getText();
  return name === 'stopPropagation';
}

const RULES = {
  'icon-button-no-name': '图标按钮没有可访问名',
  'click-on-noninteractive': '非交互元素绑定 onClick 且不可聚焦',
  'img-no-alt': '图片缺少 alt',
  'anchor-no-name': '链接既无 href 也无可访问名',
  'dialog-no-name': 'Modal/Drawer 没有标题',
  'positive-tabindex': 'tabIndex 为正数（打乱焦点顺序）',
};

function auditFile(file) {
  const code = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const findings = [];
  const push = (rule, node, extra = '') => {
    findings.push({
      rule,
      file: relative(ROOT, file),
      line: lineOf(sf, node),
      snippet: snippet(sf, node),
      extra,
    });
  };

  const visit = (node) => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      const tag = tagOf(opening);
      const lower = tag.toLowerCase();

      // ── A. 图标按钮没有可访问名 ──────────────────────────────
      // 判据：Button 类组件带 icon、无可见 children、且没有 aria-label/aria-labelledby/title。
      // 只认「有 icon 属性」的按钮：无 icon 无 children 的按钮在源码里没有语义，不在此规则内。
      if (/button$/i.test(tag) && hasAttr(opening, 'icon') && !hasVisibleChildren(node)) {
        const named =
          attrHasValue(getAttr(opening, 'aria-label')) ||
          attrHasValue(getAttr(opening, 'aria-labelledby')) ||
          attrHasValue(getAttr(opening, 'title'));
        if (!named) push('icon-button-no-name', node, tag);
      }

      // ── B. 非交互元素绑 onClick ──────────────────────────────
      // 两类合法例外（都是「不是控件」的元素，加 role=button 反而是错的 ARIA）：
      //   1. aria-hidden="true"：装饰性遮罩，点击关闭是鼠标便捷路径，键盘有 Esc/按钮；
      //   2. 纯事件管道：onClick 体只有 stopPropagation()，用于切断冒泡，不承载交互。
      if (CLICKABLE_HOST_TAGS.has(lower) && hasAttr(opening, 'onClick')) {
        const focusable =
          attrHasValue(getAttr(opening, 'role')) ||
          hasAttr(opening, 'tabIndex') ||
          hasAttr(opening, 'onKeyDown') ||
          hasAttr(opening, 'onKeyUp');
        const decorative = getAttr(opening, 'aria-hidden') !== null;
        const plumbing = isStopPropagationOnly(getAttr(opening, 'onClick'));
        if (!focusable && !decorative && !plumbing) push('click-on-noninteractive', node, tag);
      }

      // ── C. 图片 alt / 链接可访问名 ──────────────────────────
      if (lower === 'img' && !hasAttr(opening, 'alt')) push('img-no-alt', node, tag);

      if (lower === 'a') {
        const hasHref = attrHasValue(getAttr(opening, 'href'));
        const named =
          hasVisibleChildren(node) ||
          attrHasValue(getAttr(opening, 'aria-label')) ||
          attrHasValue(getAttr(opening, 'title'));
        if (!hasHref && !named) push('anchor-no-name', node, tag);
      }

      // ── D. 弹出层没有标题 ────────────────────────────────────
      if (tag === 'Modal' || tag === 'Drawer' || /^(Modal|Drawer)$/.test(tag.replace(/<|>/g, ''))) {
        const named =
          attrHasValue(getAttr(opening, 'title')) ||
          attrHasValue(getAttr(opening, 'aria-label')) ||
          attrHasValue(getAttr(opening, 'aria-labelledby'));
        // 无标题但整页内容自带 aria-label 的抽屉极少，属于漏报可接受范围。
        if (!named) push('dialog-no-name', node, tag);
      }

      // ── E. tabIndex 正数 ─────────────────────────────────────
      const ti = getAttr(opening, 'tabIndex');
      if (ti?.initializer && ts.isJsxExpression(ti.initializer) && ti.initializer.expression) {
        const expr = ti.initializer.expression;
        if (ts.isNumericLiteral(expr) && Number(expr.text) > 0) push('positive-tabindex', node, tag);
      }
    }

    // 标题层级：记录本文件出现的 h1..h6（供后续人工判断，不进规则）
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return findings;
}

const files = SCAN_DIRS.flatMap((d) => walk(d));
const all = files.flatMap(auditFile);

const byApp = new Map();
for (const f of all) {
  const seg = f.file.split('/');
  const key = seg[1] === 'apps' ? seg[2] : 'packages/ui';
  if (!byApp.has(key)) byApp.set(key, []);
  byApp.get(key).push(f);
}

const ruleKeys = Object.keys(RULES);
const pad = (s, n) => String(s).padEnd(n);
const RULE_COL = 26;
const padS = (s, n) => String(s).padStart(n);

console.log(`\n可访问性静态审计 — 扫描 ${files.length} 个 .tsx（apps/* + packages/ui）\n`);
console.log(
  pad('应用', 26) + ruleKeys.map((r) => pad(r, RULE_COL)).join('') + padS('合计', 8),
);
console.log('-'.repeat(26 + ruleKeys.length * RULE_COL + 8));
const totals = Object.fromEntries(ruleKeys.map((r) => [r, 0]));
const appRows = [...byApp.entries()].sort((a, b) => b[1].length - a[1].length);
for (const [app, list] of appRows) {
  const counts = ruleKeys.map((r) => list.filter((f) => f.rule === r).length);
  ruleKeys.forEach((r, i) => { totals[r] += counts[i]; });
  console.log(pad(app, 26) + counts.map((c) => pad(c || '.', RULE_COL)).join('') + padS(list.length, 8));
}
console.log('-'.repeat(26 + ruleKeys.length * RULE_COL + 8));
const grand = Object.values(totals).reduce((a, b) => a + b, 0);
console.log(
  pad('合计', 26) + ruleKeys.map((r) => pad(totals[r] || '.', RULE_COL)).join('') + padS(grand, 8),
);

console.log('\n规则说明：');
for (const [k, v] of Object.entries(RULES)) console.log(`  ${k.padEnd(26)} ${v}`);

if (DETAILS) {
  for (const [app, list] of appRows) {
    console.log(`\n### ${app} (${list.length})`);
    for (const f of list) console.log(`  ${f.file}:${f.line}  [${f.rule}]  ${f.snippet}`);
    void app;
  }
}

if (JSON_OUT) {
  writeFileSync(JSON_OUT, JSON.stringify({ scannedFiles: files.length, totals, findings: all }, null, 2));
  console.log(`\n明细已写入 ${JSON_OUT}`);
}

if (CHECK && grand > 0) {
  console.error(`\n门禁失败：可访问性静态审计命中 ${grand} 条，逐条修完再提交。`);
}
process.exit(CHECK && grand > 0 ? 1 : 0);
