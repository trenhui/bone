#!/usr/bin/env node
/**
 * P0 收敛门禁：单一微应用入口 + themeMode 字段统一 + 文档口径对齐。
 *
 * 判据（命中即 fail，`--check` 时 exit 1；不带 --check 只报告）：
 * 1. 不存在 `public/qiankun-entry.js` / `src/qiankun-entry.ts`；
 * 2. 每个微应用 index.html 唯一 `main.tsx` 模块入口，无 JS entry 残留；
 * 3. main.tsx 只通过 `renderWithQiankun` 声明生命周期，不再导出第二套 bootstrap/mount/unmount；
 * 4. 主题字段全链路统一为 `themeMode`（props / 事件总线 / Shell Services / GlobalContext）；
 * 5. 架构文档与实装一致：prefetch=false、strictStyleIsolation=false；CoE 记录新应用路由策略。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const APPS_DIR = path.join(ROOT, 'bone-frontend/apps');
const check = process.argv.includes('--check');
const violations = [];

const apps = fs.readdirSync(APPS_DIR)
  .filter((d) => d.startsWith('bone-') && d !== 'bone-shell')
  .filter((d) => fs.existsSync(path.join(APPS_DIR, d, 'index.html')));

for (const app of apps) {
  const appDir = path.join(APPS_DIR, app);
  for (const dead of ['public/qiankun-entry.js', 'src/qiankun-entry.ts']) {
    if (fs.existsSync(path.join(appDir, dead))) {
      violations.push(`${app}: 仍存在旧入口 ${dead}`);
    }
  }

  const html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
  if (html.includes('qiankun-entry.js')) {
    violations.push(`${app}: index.html 仍引用 qiankun-entry.js`);
  }
  const moduleEntries = html.split('src="/src/main.tsx"').length - 1;
  if (moduleEntries !== 1) {
    violations.push(`${app}: index.html 应有且仅有 1 个 main.tsx 模块入口，实际 ${moduleEntries}`);
  }

  const mainPath = path.join(appDir, 'src/main.tsx');
  if (!fs.existsSync(mainPath)) {
    violations.push(`${app}: 缺少 src/main.tsx`);
    continue;
  }
  const main = fs.readFileSync(mainPath, 'utf8');
  if (!main.includes('renderWithQiankun')) {
    violations.push(`${app}: main.tsx 未使用 renderWithQiankun`);
  }
  if (/export async function (bootstrap|mount|unmount)|export const \{ bootstrap/.test(main)) {
    violations.push(`${app}: main.tsx 仍导出第二套生命周期`);
  }
}

const shellApp = fs.readFileSync(path.join(ROOT, 'bone-frontend/apps/bone-shell/src/App.tsx'), 'utf8');
if (/bone:theme:change[^\n]*theme\s*:/.test(shellApp)) {
  violations.push('shell: 事件总线仍以 theme 字段广播主题');
}
if (/^\s+theme:\s*resolveThemeMode\(/m.test(shellApp)) {
  violations.push('shell: GlobalContext 仍写 theme 字段');
}

const provider = fs.readFileSync(path.join(ROOT, 'bone-frontend/packages/ui/design-system/src/components/BoneAppProvider.tsx'), 'utf8');
if (/data\?\.theme\b/.test(provider)) {
  violations.push('design-system: BoneAppProvider 仍消费 data.theme');
}

const iamMain = path.join(ROOT, 'bone-frontend/apps/bone-iam-app/src/main.tsx');
if (fs.existsSync(iamMain) && /ctx\.theme\b|theme:\s*ctx\.theme/.test(fs.readFileSync(iamMain, 'utf8'))) {
  violations.push('iam: 全局上下文仍使用 theme 字段');
}

const globalContext = fs.readFileSync(path.join(ROOT, 'bone-frontend/packages/core/event-bus/src/globalContext.ts'), 'utf8');
if (!/themeMode:\s*'light' \| 'dark'/.test(globalContext)) {
  violations.push('core-event-bus: GlobalContext 缺少 themeMode 字段');
}

const shellServices = fs.readFileSync(path.join(ROOT, 'bone-frontend/apps/bone-shell/src/services/shellServices.ts'), 'utf8');
if (/preferences\(\):\s*\{\s*theme:/.test(shellServices) || /bone-shell:theme/.test(shellServices)) {
  violations.push('shell-services: preferences 仍使用旧 theme 字段或旧 localStorage key');
}

const archDoc = fs.readFileSync(path.join(ROOT, 'doc/architecture/bone-前端架构.md'), 'utf8');
if (archDoc.includes("prefetch: 'all'") || !archDoc.includes('prefetch: false')) {
  violations.push('bone-前端架构.md: prefetch 口径与实装不一致');
}
if (/Shell 已启用 Qiankun `strictStyleIsolation`/.test(archDoc) || !archDoc.includes('strictStyleIsolation: false')) {
  violations.push('bone-前端架构.md: strictStyleIsolation 口径与实装不一致');
}

const coeDoc = fs.readFileSync(path.join(ROOT, 'doc/design/modules/平台外壳应用接入CoE清单.md'), 'utf8');
if (!coeDoc.includes('新应用路由策略决策') || !coeDoc.includes('BrowserRouter + basename')) {
  violations.push('CoE 清单: 缺少新应用路由策略决策记录');
}

if (violations.length) {
  console.error(`Entry/Theme gate: ${violations.length} violation(s)`);
  for (const v of violations) console.error(`  - ${v}`);
  if (check) process.exit(1);
} else {
  console.log(`Entry/Theme gate: OK (${apps.length} apps checked)`);
}
