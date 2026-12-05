import { describe, it, expect } from 'vitest';
import { buildPersonaSpaces } from './personaSpaces';
import type { ShellMenuItem } from '../shellContext';

const menu: ShellMenuItem[] = [
  {
    key: '1', label: '平台治理', icon: null, workspace: '平台治理', layer: 'L0',
    children: [{ key: '2', label: '用户管理', icon: null, path: '/iam', hash: '/users' }],
  },
  {
    key: '3', label: '智能理赔', icon: null, workspace: '理赔运营', layer: 'L2',
    children: [
      { key: '4', label: '初审', icon: null, path: '/sclaim/claim', hash: '/pre-exam' },
      { key: '5', label: '核赔', icon: null, path: '/sclaim/claim', hash: '/review' },
    ],
  },
  {
    key: '6', label: '采购协同', icon: null, workspace: '采购运营', layer: 'L2',
    children: [{ key: '7', label: '目录', icon: null, path: '/procurement', hash: '/catalog' }],
  },
  { key: '8', label: '孤立', icon: null, path: '/x' },
];

describe('personaSpaces（P3 角色化工作台）', () => {
  it('只保留业务工作区，排除平台域与未分组', () => {
    const spaces = buildPersonaSpaces(menu);
    expect(spaces.map((s) => s.workspace)).toEqual(['理赔运营', '采购运营']);
  });

  it('卡片给出代表入口与可导航叶子数', () => {
    const spaces = buildPersonaSpaces(menu);
    const claim = spaces.find((s) => s.workspace === '理赔运营');
    expect(claim?.leafCount).toBe(2);
    expect(claim?.entryPath).toBe('/sclaim/claim#/pre-exam');
    expect(claim?.layer).toBe('L2');
  });

  it('按叶子数降序（角色越丰富的域越靠前）', () => {
    const spaces = buildPersonaSpaces(menu);
    expect(spaces[0].leafCount).toBeGreaterThanOrEqual(spaces[1].leafCount);
  });

  it('空菜单返回空（未授权用户无工作台卡片，不硬编码兜底入口）', () => {
    expect(buildPersonaSpaces([])).toEqual([]);
    expect(buildPersonaSpaces(null)).toEqual([]);
  });

  it('不可导航的工作区（无 path 叶子）不产卡片', () => {
    const noPath: ShellMenuItem[] = [
      { key: '1', label: '空域', icon: null, workspace: '某域', children: [{ key: '2', label: '目录', icon: null }] },
    ];
    expect(buildPersonaSpaces(noPath)).toEqual([]);
  });
});
