import { describe, expect, it } from 'vitest';
import type { ShellMenuItem } from '../shellContext';
import {
  AGENT_LAUNCHER_APP,
  buildLauncherApps,
  LAYER_LABEL,
  LAYER_SHORT,
  resolveCurrentApp,
  type LauncherApp,
} from './AppLauncher';

const node = (
  key: string,
  label: string,
  extra: Partial<ShellMenuItem> = {},
): ShellMenuItem => ({ key, label, icon: null, ...extra });

describe('buildLauncherApps', () => {
  it('按 appId 归纳磁贴，入口取该归属域首个有 path 的节点', () => {
    const tree = [
      node('d', '身份与权限', {
        children: [
          node('a', '组织机构', { path: '/iam', appId: 'iam' }),
          node('b', '用户管理', { path: '/iam/accounts', appId: 'iam' }),
        ],
      }),
      node('c', '理赔申请', { path: '/sclaim/claim/submit', appId: 'claim' }),
    ];
    const apps = buildLauncherApps(tree);
    expect(apps.map((a) => a.id)).toEqual(['iam', 'claim']);
    // 入口必须是树序第一个，而不是最后一个命中
    expect(apps[0].path).toBe('/iam');
    expect(apps[1].path).toBe('/sclaim/claim/submit');
  });

  it('深层的第一个命中优先（父目录没有 path 时不能把磁贴指向空路由）', () => {
    const tree = [
      node('d', '目录', {
        appId: 'claim',
        children: [node('leaf', '预审', { path: '/sclaim/claim/pre-exam', appId: 'claim' })],
      }),
    ];
    expect(buildLauncherApps(tree)[0].path).toBe('/sclaim/claim/pre-exam');
  });

  it('没有 appId 的节点被跳过（无归属，硬塞磁贴只会指错地方）', () => {
    const tree = [
      node('a', '无归属目录', { children: [node('b', '无归属叶子', { path: '/x' })] }),
      node('c', '理赔申请', { path: '/sclaim/claim/submit', appId: 'claim' }),
    ];
    expect(buildLauncherApps(tree).map((a) => a.id)).toEqual(['claim']);
  });

  it('有 appId 但没有 path 的节点不产生磁贴（目录本身不可导航）', () => {
    const tree = [node('d', '智能理赔', { appId: 'claim', children: [] })];
    expect(buildLauncherApps(tree)).toEqual([]);
  });

  it('L0/L1 归内核，L2/L3 与缺失层级归业务应用', () => {
    const tree = [
      node('a', '内核', { path: '/system', appId: 'system', layer: 'L0' }),
      node('b', '能力', { path: '/metadata', appId: 'metadata', layer: 'L1' }),
      node('c', '业务', { path: '/procure', appId: 'procure', layer: 'L2' }),
      node('d', '私有', { path: '/commerce', appId: 'commerce', layer: 'L3' }),
      node('e', '历史', { path: '/infra', appId: 'infra' }),
    ];
    const layers = Object.fromEntries(buildLauncherApps(tree).map((a) => [a.id, a.layer]));
    expect(layers.system).toBe('kernel');
    expect(layers.metadata).toBe('kernel');
    expect(layers.procure).toBe('business');
    expect(layers.commerce).toBe('business');
    // 缺层级按业务应用处理，与「可个性化」推导同源
    expect(layers.infra).toBe('business');
  });

  it('未知 appId 用原值兜底显示，绝不因为缺元数据就让应用消失', () => {
    const tree = [node('a', '新域', { path: '/brand-new', appId: 'brandnew' })];
    const apps = buildLauncherApps(tree);
    expect(apps).toHaveLength(1);
    expect(apps[0].name).toBe('brandnew');
    expect(apps[0].icon).toBeTruthy();
  });

  it('磁贴顺序 = appId 在菜单树中首次出现的顺序', () => {
    const tree = [
      node('a', '甲', { path: '/a', appId: 'iam' }),
      node('b', '乙', { path: '/b', appId: 'claim' }),
      node('c', '丙', { path: '/c', appId: 'iam' }),
      node('d', '丁', { path: '/d', appId: 'procure' }),
    ];
    expect(buildLauncherApps(tree).map((a) => a.id)).toEqual(['iam', 'claim', 'procure']);
  });

  it('空白 appId 视为缺失（`" "` 不能被当成一个归属域）', () => {
    const tree = [node('a', '空白', { path: '/a', appId: '   ' })];
    expect(buildLauncherApps(tree)).toEqual([]);
  });

  it('内置 Agent 协作台不靠菜单树，层级固定为 agent', () => {
    expect(AGENT_LAUNCHER_APP.layer).toBe('agent');
    expect(AGENT_LAUNCHER_APP.path).toBe('/agent-studio/studio');
    expect(buildLauncherApps([])).toEqual([]);
  });

  it('分层标签三值齐全（缺一个会让整组磁贴渲染成 undefined）', () => {
    expect(Object.keys(LAYER_LABEL).sort()).toEqual(['agent', 'business', 'kernel']);
    expect(Object.keys(LAYER_SHORT).sort()).toEqual(['agent', 'business', 'kernel']);
  });

  it('matchPrefix 取同域路径的共同父目录（入口是深层叶子时兄弟页才能归属）', () => {
    const tree = [
      node('d', '智能理赔', {
        appId: 'claim',
        children: [
          node('a', '初审', { path: '/sclaim/claim/pre-exam', appId: 'claim' }),
          node('b', '核赔', { path: '/sclaim/claim/review', appId: 'claim' }),
          node('c', '申请', { path: '/sclaim/claim/submit', appId: 'claim' }),
        ],
      }),
    ];
    const [claim] = buildLauncherApps(tree);
    // 入口仍是树序第一项（磁贴点它）
    expect(claim.path).toBe('/sclaim/claim/pre-exam');
    // 匹配前缀退到共同父目录，不能等于入口自己
    expect(claim.matchPrefix).toBe('/sclaim/claim');
  });

  it('同域路径只有一层时 matchPrefix 回退到该路径（不能退化成根前缀）', () => {
    const tree = [node('a', '模型设计', { path: '/metadata', appId: 'metadata' })];
    const [meta] = buildLauncherApps(tree);
    // '/' 前缀会匹配所有页面，变成「永远命中第一个应用」
    expect(meta.matchPrefix).toBe('/metadata');
  });

  it('同域路径跨不同父目录时 matchPrefix 取它们真正共享的那一段', () => {
    const tree = [
      node('a', '甲', { path: '/ai/models', appId: 'ai' }),
      node('b', '乙', { path: '/ai/agents/x', appId: 'ai' }),
    ];
    expect(buildLauncherApps(tree)[0].matchPrefix).toBe('/ai');
  });

  it('首页仪表盘不占归属域的入口与前缀（点「身份与权限」不该回到首页）', () => {
    const tree = [
      node('home', '首页仪表盘', { path: '/', appId: 'iam' }),
      node('a', '组织机构', { path: '/iam', appId: 'iam' }),
      node('b', '用户管理', { path: '/iam', appId: 'iam' }),
    ];
    const [iam] = buildLauncherApps(tree);
    expect(iam.path).toBe('/iam');
    expect(iam.matchPrefix).toBe('/iam');
  });

  it('某域只有首页一个路径时仍保留磁贴，前缀回退到 `/`（不能凭空消失）', () => {
    const tree = [node('home', '首页仪表盘', { path: '/', appId: 'iam' })];
    const [iam] = buildLauncherApps(tree);
    expect(iam.path).toBe('/');
    expect(iam.matchPrefix).toBe('/');
  });
});

describe('resolveCurrentApp', () => {
  /** 磁贴图标不参与断言，复用内置项避免引入额外依赖。 */
  const icon = AGENT_LAUNCHER_APP.icon;
  const app = (partial: Omit<LauncherApp, 'icon' | 'desc'> & { desc?: string }): LauncherApp => ({
    desc: '',
    icon,
    ...partial,
  });
  const apps: LauncherApp[] = [
    app({ ...AGENT_LAUNCHER_APP }),
    app({ id: 'claim', name: '智能理赔', path: '/sclaim/claim/pre-exam', matchPrefix: '/sclaim/claim', layer: 'business' }),
    app({ id: 'iam', name: '身份与权限', path: '/iam', matchPrefix: '/iam', layer: 'kernel' }),
    app({ id: 'home', name: '控制台', path: '/', matchPrefix: '/', layer: 'business' }),
  ];

  it('入口是深层叶子时，同一应用的兄弟页仍能归属（前缀取共同父目录）', () => {
    // 回归钉子：拿 entry path `/sclaim/claim/pre-exam` 当前缀会匹配不到 `/sclaim/claim/submit`
    expect(resolveCurrentApp(apps, '/sclaim/claim/submit')?.id).toBe('claim');
    expect(resolveCurrentApp(apps, '/sclaim/claim')?.id).toBe('claim');
    expect(resolveCurrentApp(apps, '/sclaim/claim/pre-exam')?.id).toBe('claim');
    expect(resolveCurrentApp(apps, '/iam/accounts')?.id).toBe('iam');
  });

  it('最长前缀优先（/iam 不能抢走更长的 /iam/accounts 归属域）', () => {
    const withNested: LauncherApp[] = [
      ...apps,
      app({
        id: 'iam-sub',
        name: '子域',
        path: '/iam/accounts',
        matchPrefix: '/iam/accounts',
        layer: 'kernel',
      }),
    ];
    expect(resolveCurrentApp(withNested, '/iam/accounts/u1')?.id).toBe('iam-sub');
  });

  it('`/` 只接受精确匹配，否则会成为所有路径的兜底', () => {
    expect(resolveCurrentApp(apps, '/')?.id).toBe('home');
    expect(resolveCurrentApp(apps, '/unknown-page')).toBeNull();
  });

  it('前缀必须在路径分隔处（`/iamx` 不能命中 `/iam`）', () => {
    expect(resolveCurrentApp(apps, '/iamx')).toBeNull();
  });

  it('空应用清单返回 null（不崩）', () => {
    expect(resolveCurrentApp([], '/iam')).toBeNull();
  });
});
