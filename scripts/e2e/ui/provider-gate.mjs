#!/usr/bin/env node
/**
 * Provider / Token 一致性门禁（P2 视觉一致性 + 反模式清单）。
 *
 * 判据（命中即 fail，--check 时 exit 1；不带 --check 只报告）：
 * 1. 微应用入口不得自建 AppAntdProvider（必须用 @bone/ui 的 BoneAppProvider）；
 * 2. 入口不得硬编码 zhCN / 'zh-CN' 作为 antd locale（必须从 Shell 契约派生）；
 * 3. 每个微应用入口必须出现 BoneAppProvider（经由 @bone/ui 直接渲染或 createBoneMicroAppRenderer）；
 * 4. Token 版本：design-system 的 THEME_TOKEN_VERSION 必须是具体 semver（非 1.0.0 占位的下一版即可，
 *    这里只要求存在且形如 x.y.z），供 Shell 与 manifest 协商。
 *
 * 这是真实门禁：故意造一个失败夹具（自建 Provider）会 exit 1（已用变异验证）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const FRONTEND = path.join(ROOT, 'bone-frontend');
const APPS_DIR = path.join(FRONTEND, 'apps');
const check = process.argv.includes('--check');

const violations = [];
const apps = fs.readdirSync(APPS_DIR).filter((d) => d.startsWith('bone-') && d !== 'bone-shell');

for (const app of apps) {
  const srcDir = path.join(APPS_DIR, app, 'src');
  if (!fs.existsSync(srcDir)) continue;
  // P0 入口收敛后唯一入口是 main.tsx；qiankun-entry.ts 已删除，禁止再按双入口扫描。
  const entry = path.join(srcDir, 'main.tsx');
  const entries = fs.existsSync(entry) ? [entry] : [];
  const allCode = entries.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

  // 1. 不得自建 AppAntdProvider
  if (/AppAntdProvider/.test(allCode)) {
    violations.push(`${app}: 入口仍自建 AppAntdProvider（应用统一使用 @bone/ui BoneAppProvider）`);
  }

  // 2. 不得硬编码 antd locale
  if (/ConfigProvider[\s\S]{0,200}locale\s*[:=]\s*(zhCN|['"]zh-CN['"])/.test(allCode)) {
    violations.push(`${app}: 入口硬编码 antd locale zhCN（必须从 Shell 契约派生）`);
  }

  // 3. 至少一个入口出现 BoneAppProvider / createBoneMicroAppRenderer
  const hasProvider = /BoneAppProvider/.test(allCode);
  const hasRenderer = /createBoneMicroAppRenderer/.test(allCode);
  if (entries.length > 0 && !hasProvider && !hasRenderer) {
    violations.push(`${app}: 入口未接入 BoneAppProvider / createBoneMicroAppRenderer`);
  }
}

// 4. Token 版本常量存在且为 semver
const tokenFile = path.join(FRONTEND, 'packages/ui/design-system/src/theme/themeConfig.ts');
if (fs.existsSync(tokenFile)) {
  const code = fs.readFileSync(tokenFile, 'utf8');
  const m = code.match(/THEME_TOKEN_VERSION\s*=\s*['"]([^'"]+)['"]/);
  if (!m || !/^\d+\.\d+\.\d+$/.test(m[1])) {
    violations.push('design-system: THEME_TOKEN_VERSION 缺失或非 x.y.z semver');
  }
} else {
  violations.push('design-system: themeConfig.ts 不存在');
}

if (violations.length) {
  console.error(`Provider gate: ${violations.length} violation(s)`);
  for (const v of violations) console.error('  - ' + v);
  if (check) process.exit(1);
} else {
  console.log(`Provider gate: OK (${apps.length} apps checked)`);
}
