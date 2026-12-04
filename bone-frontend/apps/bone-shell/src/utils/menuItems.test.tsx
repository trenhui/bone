import { describe, expect, it } from 'vitest';
import type { ShellMenuItem } from '../shellContext';
import {
  buildMenuItems,
  collectParentKeys,
  filterMenuTree,
  flattenLeaves,
  groupByWorkspace,
  markMatch,
  UNGROUPED_WORKSPACE,
} from './menuItems';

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

// ── workspace 分组（SAP Fiori Space 语义）─────────────────────────────

const node = (
  key: string,
  label: string,
  extra: Partial<ShellMenuItem> = {},
): ShellMenuItem => ({ key, label, icon: null, ...extra });

describe('groupByWorkspace', () => {
  it('按 workspace 分组，组顺序 = 数据出现顺序（后端已按 order_no 排好，不重排）', () => {
    const tree = [
      node('a', '组织机构', { path: '/iam', workspace: '平台管理', layer: 'L1' }),
      node('b', '理赔申请', { path: '/sclaim/claim/submit', workspace: '理赔运营', layer: 'L2' }),
      node('c', '用户管理', { path: '/iam', workspace: '平台管理', layer: 'L1' }),
    ];
    const groups = groupByWorkspace(tree);
    expect(groups.map((g) => g.title)).toEqual(['平台管理', '理赔运营']);
    expect(groups[0].items.map((i) => i.key)).toEqual(['a', 'c']);
    expect(groups[1].items.map((i) => i.key)).toEqual(['b']);
  });

  it('缺 workspace 归入「未分组」而不是丢弃（否则后端有、侧栏没有，无法归因）', () => {
    const tree = [
      node('a', '有归属', { path: '/x', workspace: '平台管理' }),
      node('b', '历史数据', { path: '/y' }),
      node('c', '空串', { path: '/z', workspace: '   ' }),
    ];
    const groups = groupByWorkspace(tree);
    const ungrouped = groups.find((g) => g.title === UNGROUPED_WORKSPACE);
    expect(ungrouped).toBeDefined();
    expect(ungrouped!.items.map((i) => i.key)).toEqual(['b', 'c']);
    // 总数守恒：任何节点都必须在某个组里
    expect(groups.flatMap((g) => g.items)).toHaveLength(3);
  });

  it('单一目录省略：组内只有一个目录时直接铺开它的子项，不出现双层壳', () => {
    const tree = [
      node('ws-dir', '理赔运营', {
        workspace: '理赔运营',
        layer: 'L2',
        children: [
          node('sec1', '作业', { path: '/sclaim/claim/pre-exam', layer: 'L2' }),
          node('sec2', '查询', { path: '/sclaim/claim/case', layer: 'L2' }),
        ],
      }),
    ];
    const groups = groupByWorkspace(tree);
    expect(groups).toHaveLength(1);
    expect(groups[0].title).toBe('理赔运营');
    // 关键：组内不是 [ws-dir]（那会渲染成「理赔运营 > 理赔运营 > 作业」）
    expect(groups[0].items.map((i) => i.key)).toEqual(['sec1', 'sec2']);
  });

  it('组内有两个目录时不省略（省略会丢掉一层真实结构）', () => {
    const tree = [
      node('d1', '目录一', { workspace: 'W', children: [node('l1', 'a', { path: '/a' })] }),
      node('d2', '目录二', { workspace: 'W', children: [node('l2', 'b', { path: '/b' })] }),
    ];
    const groups = groupByWorkspace(tree);
    expect(groups[0].items.map((i) => i.key)).toEqual(['d1', 'd2']);
  });

  it('组内只有一个叶子时不展开（叶子没有 children，没有可省略的壳）', () => {
    const tree = [node('l1', '唯一叶子', { path: '/a', workspace: 'W' })];
    const groups = groupByWorkspace(tree);
    expect(groups[0].items.map((i) => i.key)).toEqual(['l1']);
  });

  it('层级取组内最浅（L0 最浅）——混合层级不能把平台内核标成业务应用', () => {
    const tree = [
      node('a', '业务页', { path: '/a', workspace: 'W', layer: 'L2' }),
      node('b', '内核页', { path: '/b', workspace: 'W', layer: 'L0' }),
    ];
    expect(groupByWorkspace(tree)[0].layer).toBe('L0');
  });

  it('未知层级不参与竞争（脏值不能把标识带偏）', () => {
    const tree = [
      node('a', '正常', { path: '/a', workspace: 'W', layer: 'L2' }),
      node('b', '脏值', { path: '/b', workspace: 'W', layer: 'L9' }),
    ];
    expect(groupByWorkspace(tree)[0].layer).toBe('L2');
  });

  it('全组无层级时为 null（不渲染层级徽标，而不是渲染空标签）', () => {
    const tree = [node('a', '无层级', { path: '/a', workspace: 'W' })];
    expect(groupByWorkspace(tree)[0].layer).toBeNull();
  });
});

describe('buildMenuItems', () => {
  it('一级是常驻分组标题（type=group），不是折叠 SubMenu', () => {
    const items = buildMenuItems([
      node('a', '组织机构', { path: '/iam', workspace: '平台管理', layer: 'L1' }),
      node('b', '理赔申请', { path: '/sclaim/claim/submit', workspace: '理赔运营', layer: 'L2' }),
    ]);
    expect(items).toHaveLength(2);
    // antd: type='group' 会渲染成常驻可见的 MenuItemGroup；SubMenu 才是折叠的
    expect(items.every((item) => item && 'type' in item && item.type === 'group')).toBe(true);
  });

  it('组内保留目录层级（分组只加标题，不改结构）', () => {
    const items = buildMenuItems([
      node('d1', '目录一', { workspace: 'W', children: [node('l1', 'a', { path: '/a' })] }),
      node('d2', '目录二', { workspace: 'W', children: [node('l2', 'b', { path: '/b' })] }),
    ]);
    const children = (items[0] as { children: unknown[] }).children;
    expect(children).toHaveLength(2);
  });

  it('分组标题带层级徽标，无层级时不渲染（空标签会有留白）', () => {
    const withLayer = buildMenuItems([node('a', 'a', { path: '/a', workspace: 'W', layer: 'L2' })]);
    const without = buildMenuItems([node('a', 'a', { path: '/a', workspace: 'W' })]);
    const labelOf = (items: typeof withLayer) =>
      JSON.stringify((items[0] as { label: { props: unknown } }).label);
    expect(labelOf(withLayer)).toContain('sn-ws-layer');
    expect(labelOf(without)).not.toContain('sn-ws-layer');
  });

  it('空树返回空数组（不能渲染一个空分组标题）', () => {
    expect(buildMenuItems([])).toEqual([]);
  });
});

describe('flattenLeaves · personalizable', () => {
  it('后端下发 false 时透传 false（平台内核页不允许用户置顶）', () => {
    const tree = [node('a', '内核页', { path: '/a', personalizable: false })];
    expect(flattenLeaves(tree)[0].personalizable).toBe(false);
  });

  it('缺字段时视为可个性化 —— 剥夺置顶能力是更坏的失败方向', () => {
    const tree = [node('a', '历史数据', { path: '/a' })];
    expect(flattenLeaves(tree)[0].personalizable).toBe(true);
  });
});
