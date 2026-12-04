import { describe, expect, it } from 'vitest';
import type { ShellMenuItem } from '../shellContext';
import { collectParentKeys, filterMenuTree, flattenLeaves, markMatch } from './menuItems';

const leaf = (key: string, label: string, path: string, hash?: string): ShellMenuItem => ({
  key,
  label,
  icon: null,
  path,
  hash,
});

const group = (key: string, label: string, children: ShellMenuItem[]): ShellMenuItem => ({
  key,
  label,
  icon: null,
  children,
});

const TREE: ShellMenuItem[] = [
  group('g1', '身份与权限', [
    group('g1a', '组织与成员', [
      leaf('l1', '组织机构', '/iam', '/organizations'),
      leaf('l2', '用户管理', '/iam', '/accounts'),
    ]),
    leaf('l3', '角色与权限', '/iam', '/roles'),
  ]),
  group('g2', '智能理赔', [leaf('l4', '理赔申请', '/sclaim/claim/submit')]),
  leaf('l5', '首页仪表盘', '/'),
];

describe('filterMenuTree', () => {
  it('叶子命中时保留完整祖先链（祖先断链 = 命中项无处可挂）', () => {
    const out = filterMenuTree(TREE, '用户');
    expect(out).toHaveLength(1);
    expect(out[0].key).toBe('g1');
    expect(out[0].children?.[0].key).toBe('g1a');
    expect(out[0].children?.[0].children?.map((c) => c.key)).toEqual(['l2']);
    // 同组的另一个叶子不命中，必须被裁掉
    expect(out[0].children?.[1]).toBeUndefined();
  });

  it('父级命中时保留整棵子树（父级命中通常意味着"我要看这一组"）', () => {
    const out = filterMenuTree(TREE, '智能理赔');
    expect(out).toHaveLength(1);
    expect(out[0].key).toBe('g2');
    expect(out[0].children).toHaveLength(1);
  });

  it('顶层叶子可独立命中', () => {
    const out = filterMenuTree(TREE, '仪表盘');
    expect(out.map((n) => n.key)).toEqual(['l5']);
  });

  it('无命中返回空数组（由调用方渲染空态，不是渲染全部）', () => {
    expect(filterMenuTree(TREE, '这个菜单不存在')).toEqual([]);
  });

  it('空关键字返回原树引用，避免无谓重渲染', () => {
    expect(filterMenuTree(TREE, '')).toBe(TREE);
    expect(filterMenuTree(TREE, '   ')).toBe(TREE);
  });

  it('大小写不敏感', () => {
    const tree = [leaf('x', 'Agent 协作台', '/agent-studio/studio')];
    expect(filterMenuTree(tree, 'agent')).toHaveLength(1);
  });
});

describe('flattenLeaves', () => {
  it('只收有 path 的叶子，保持声明顺序', () => {
    // l3 与 l5 是叶子；分组节点不进清单
    expect(flattenLeaves(TREE).map((n) => n.key)).toEqual(['l1', 'l2', 'l3', 'l4', 'l5']);
  });

  it('无 path 的按钮权限点不进清单（否则置顶会指向空路由）', () => {
    const tree = [group('g', '组', [{ key: 'btn', label: '新增', icon: null }])];
    expect(flattenLeaves(tree)).toEqual([]);
  });
});

describe('collectParentKeys', () => {
  it('收集所有带子节点的 key（过滤态需要全部展开）', () => {
    expect(collectParentKeys(TREE)).toEqual(['g1', 'g1a', 'g2']);
  });
});

describe('markMatch', () => {
  it('空关键字原样返回字符串，走 antd 纯文本快速路径', () => {
    expect(markMatch('理赔申请', '')).toBe('理赔申请');
  });

  it('未命中同样原样返回，不制造空标签', () => {
    expect(markMatch('理赔申请', '采购')).toBe('理赔申请');
  });
});
