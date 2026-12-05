import { describe, it, expect } from 'vitest';
import { buildWorkbenchGroups, countWorkbenchTiles } from './homeWorkbench';
import type { ShellMenuItem } from '../shellContext';

const leaf = (key: string, label: string, path: string, layer: string, workspace: string): ShellMenuItem => ({
  key,
  label,
  path,
  layer,
  workspace,
  icon: null,
  type: 1,
});

describe('buildWorkbenchGroups', () => {
  it('groups tiles by layer with business first, kernel after, agent absent', () => {
    const menu: ShellMenuItem[] = [
      { ...leaf('k1', '用户', '/iam#/accounts', 'L1', '平台治理'), appId: 'iam', key: 'k1' },
      { ...leaf('b1', '初审', '/sclaim/claim/pre', 'L2', '理赔运营'), appId: 'claim', key: 'b1' },
      { ...leaf('b2', '订单', '/commerce#/orders', 'L2', '商务交易'), appId: 'commerce', key: 'b2' },
    ];
    const groups = buildWorkbenchGroups(menu);
    expect(groups.map((g) => g.layer)).toEqual(['business', 'kernel']);
    expect(groups[0].tiles.map((t) => t.id)).toEqual(['claim', 'commerce']);
    expect(groups[1].tiles.map((t) => t.id)).toEqual(['iam']);
    expect(groups[0].label).toBe('业务应用');
  });

  it('deduplicates apps by appId and takes the first navigable path', () => {
    const menu: ShellMenuItem[] = [
      { ...leaf('b1', '初审', '/sclaim/claim/pre', 'L2', '理赔运营'), appId: 'claim', key: 'b1' },
      { ...leaf('b2', '核赔', '/sclaim/claim/review', 'L2', '理赔运营'), appId: 'claim', key: 'b2' },
    ];
    const groups = buildWorkbenchGroups(menu);
    expect(countWorkbenchTiles(menu)).toBe(1);
    expect(groups[0].tiles[0].path).toBe('/sclaim/claim/pre');
  });

  it('returns empty for null / empty menu (never fabricates tiles)', () => {
    expect(buildWorkbenchGroups(null)).toEqual([]);
    expect(buildWorkbenchGroups([])).toEqual([]);
    expect(countWorkbenchTiles(undefined)).toBe(0);
  });

  it('falls back to generic name for appId without presentation metadata', () => {
    const menu: ShellMenuItem[] = [
      { ...leaf('x1', '合同', '/contract#/list', 'L2', '合同管理'), appId: 'contract', key: 'x1' },
    ];
    const groups = buildWorkbenchGroups(menu);
    expect(groups[0].tiles[0].name).toBe('contract');
  });
});
