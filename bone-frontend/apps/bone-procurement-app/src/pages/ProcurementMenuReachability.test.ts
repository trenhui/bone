// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * 采购入口可达性静态门禁：App 注册的业务路由必须能在
 * (a) iam_menu 菜单种子 或 (b) 共享导航 ENTRIES 中找到入口，
 * 防止再次出现「页面已实现但用户找不到」的假交付。
 */
const ROOT = resolve(__dirname, '../../../../../');
const SRC = resolve(__dirname, '..');
const APP = readFileSync(resolve(SRC, 'App.tsx'), 'utf-8');
const NAV = readFileSync(resolve(SRC, 'components/ProcurementWorkbenchNav.tsx'), 'utf-8');
const MIGRATION_DIR = resolve(ROOT, 'scripts/migration');

function collect(source: string, re: RegExp): string[] {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) out.push(m[1]);
  return out;
}

function appRoutes(): string[] {
  return collect(APP, /<Route\s+path="([^"]+)"/g).filter(
    (p) => p !== '/' && p !== '/transactions/fulfillment',
  );
}

function menuRoutes(): string[] {
  const paths = new Set<string>();
  for (const file of readdirSync(MIGRATION_DIR)) {
    if (!file.endsWith('.sql')) continue;
    const sql = readFileSync(resolve(MIGRATION_DIR, file), 'utf-8');
    for (const p of collect(sql, /\/procurement#\/([A-Za-z0-9_-]+)/g)) paths.add(`/${p}`);
  }
  return [...paths];
}

function navRoutes(): string[] {
  return collect(NAV, /path: '(\/[^']+)'/g);
}

describe('采购路由入口可达性', () => {
  it('App 每个业务路由都能在菜单种子或共享导航中找到入口', () => {
    const reachable = new Set([...menuRoutes(), ...navRoutes()]);
    const missing = appRoutes().filter((p) => !reachable.has(p));
    expect(missing).toEqual([]);
  });

  it('五个补齐路由同时登记菜单与共享导航（防单边遗漏）', () => {
    for (const p of [
      '/contract-hitl',
      '/advisory',
      '/sourcing',
      '/supplier-onboarding',
      '/supplier-risk',
    ]) {
      expect(menuRoutes(), `菜单种子缺 ${p}`).toContain(p);
      expect(navRoutes(), `共享导航缺 ${p}`).toContain(p);
    }
  });

  it('流程指引同时登记菜单、共享导航与前端路由', () => {
    expect(menuRoutes()).toContain('/guide');
    expect(navRoutes()).toContain('/guide');
    expect(appRoutes()).toContain('/guide');
  });

  it('App 业务路由未被裁剪', () => {
    expect(appRoutes().length).toBeGreaterThanOrEqual(13);
  });
});
