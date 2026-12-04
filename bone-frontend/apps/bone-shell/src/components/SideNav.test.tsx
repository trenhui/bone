import { describe, expect, it, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import type { ShellMenuItem } from '../shellContext';
import { AGENT_LAUNCHER_APP, buildLauncherApps } from './AppLauncher';
import SideNav from './SideNav';

/**
 * 侧栏个性化闸门。
 *
 * <p>这里必须**真渲染**而不是只测 `groupByWorkspace`：置顶图钉是在 `renderLeafExtra`
 * 里按 `personalizable` 决定要不要挂的，纯函数测试测不到「图钉到底有没有出现在 DOM 里」。
 */

const node = (key: string, label: string, extra: Partial<ShellMenuItem> = {}): ShellMenuItem => ({
  key,
  label,
  icon: null,
  ...extra,
});

function renderSideNav(menuConfig: ShellMenuItem[], currentPath = '/iam'): void {
  render(
    <SideNav
      collapsed={false}
      onExpandRequest={() => {}}
      onToggleCollapse={() => {}}
      menuConfig={menuConfig}
      menuLoading={false}
      menuError={null}
      selectedKey=""
      openKeys={[]}
      onOpenChange={() => {}}
      onMenuClick={vi.fn()}
      onNavigate={() => {}}
      theme="light"
      apps={[AGENT_LAUNCHER_APP, ...buildLauncherApps(menuConfig)]}
      currentPath={currentPath}
    />
  );
}

const TREE: ShellMenuItem[] = [
  node('d-iam', '身份与权限', {
    workspace: '平台管理',
    layer: 'L1',
    appId: 'iam',
    children: [
      node('mark', '平台内核页', { path: '/system', personalizable: false, layer: 'L1' }),
      node('pin', '可个性化页', { path: '/iam', personalizable: true, layer: 'L1' }),
    ],
  }),
];

describe('SideNav · 工作区分组', () => {
  it('渲染常驻分组标题（不是折叠的 SubMenu）', () => {
    renderSideNav(TREE);
    expect(screen.getByText('平台管理')).not.toBeNull();
    // 分组标题里带层级徽标
    expect(screen.getByText('L1')).not.toBeNull();
    cleanup();
  });

  it('缺 workspace 的节点渲染在「未分组」下且仍可点（不丢菜单）', () => {
    renderSideNav([node('x', '历史页面', { path: '/legacy' })]);
    expect(screen.getByText('未分组')).not.toBeNull();
    expect(screen.getByText('历史页面')).not.toBeNull();
    cleanup();
  });
});

describe('SideNav · personalizable 闸门', () => {
  it('personalizable=false 的菜单项不渲染置顶图钉', () => {
    renderSideNav(TREE);
    // 正向钉子：允许个性化的那条必须有图钉
    expect(screen.getByRole('button', { name: '置顶 可个性化页' })).not.toBeNull();
    // 反向钉子：平台内核页（L0/L1）禁止个性化，DOM 里不能出现它的图钉
    expect(screen.queryByRole('button', { name: /置顶 平台内核页/ })).toBeNull();
    cleanup();
  });

  it('缺 personalizable 字段时按可个性化处理（历史数据不能失去置顶能力）', () => {
    renderSideNav([node('x', '老菜单', { path: '/legacy' })]);
    expect(screen.getByRole('button', { name: '置顶 老菜单' })).not.toBeNull();
    cleanup();
  });

  it('陈旧的置顶记录在菜单变成不可个性化后被丢弃', () => {
    window.localStorage.setItem(
      'bone-shell:nav:pins',
      JSON.stringify([{ key: 'mark', path: '/system', label: '平台内核页' }])
    );
    renderSideNav(TREE);
    // 「已置顶」区不渲染，且该项没有取消置顶按钮
    expect(screen.queryByLabelText('已置顶')).toBeNull();
    expect(screen.queryByRole('button', { name: /取消置顶 平台内核页/ })).toBeNull();
    window.localStorage.removeItem('bone-shell:nav:pins');
    cleanup();
  });
});

/**
 * 三层一区：侧栏范围收敛。
 *
 * <p>核心断言是**平台域不出现在业务侧栏**——那是 58/111 个节点（52%）的去向。
 * 这一条错了，整个改造就只是把分组换了个名字，用户照样要滚过一半管理员内容。
 */
const SCOPED_TREE: ShellMenuItem[] = [
  node('d-claim', '理赔作业', {
    workspace: '理赔运营',
    layer: 'L2',
    children: [
      node('l-pre', '初审工作台', {
        path: '/sclaim/claim/pre-exam',
        appId: 'claim',
        layer: 'L2',
        personalizable: true,
      }),
      node('l-sub', '理赔申请', {
        path: '/sclaim/claim/submit',
        appId: 'claim',
        layer: 'L2',
        personalizable: true,
      }),
    ],
  }),
  node('d-proc', '采购协同', {
    workspace: '采购运营',
    layer: 'L2',
    children: [
      node('l-po', '采购订单', {
        path: '/procurement/orders',
        appId: 'procure',
        layer: 'L2',
        personalizable: true,
      }),
    ],
  }),
  node('d-plat', '平台治理', {
    workspace: '平台治理',
    layer: 'L0',
    children: [
      node('l-iam', '组织与成员', {
        path: '/iam',
        appId: 'iam',
        layer: 'L0',
        personalizable: false,
      }),
    ],
  }),
];

describe('SideNav · 当前应用聚焦', () => {
  it('业务应用内只显示该应用自己的节点（不再平铺全租户菜单）', () => {
    renderSideNav(SCOPED_TREE, '/sclaim/claim/submit');
    expect(screen.getByText('初审工作台')).not.toBeNull();
    expect(screen.getByText('理赔申请')).not.toBeNull();
    // 兄弟应用的页面不能出现在当前应用侧栏里
    expect(screen.queryByText('采购订单')).toBeNull();
    // 平台域永远不在业务侧栏
    expect(screen.queryByText('组织与成员')).toBeNull();
    cleanup();
  });

  it('首页（无归属）显示全部业务应用，但平台域仍然不出现', () => {
    renderSideNav(SCOPED_TREE, '/');
    expect(screen.getByText('理赔申请')).not.toBeNull();
    expect(screen.getByText('采购订单')).not.toBeNull();
    expect(screen.queryByText('组织与成员')).toBeNull();
    cleanup();
  });

  it('/admin 下只显示平台域，并给出返回业务导航的出口', () => {
    renderSideNav(SCOPED_TREE, '/admin');
    expect(screen.getByText('组织与成员')).not.toBeNull();
    expect(screen.queryByText('理赔申请')).toBeNull();
    expect(screen.getByRole('button', { name: /返回业务导航/ })).not.toBeNull();
    cleanup();
  });

  it('/admin 的当前应用上下文显示「平台管理」，不会退化成「平台控制台」', () => {
    renderSideNav(SCOPED_TREE, '/admin');
    expect(screen.getByText('平台管理')).not.toBeNull();
    cleanup();
  });

  it('页脚计数只算当前范围（显示 94 会让人以为侧栏还有 80 条没滚到）', () => {
    renderSideNav(SCOPED_TREE, '/sclaim/claim/submit');
    expect(screen.getByText('2 个页面')).not.toBeNull();
    cleanup();
  });
});

describe('SideNav · 平台管理入口闸门', () => {
  it('有平台域菜单时渲染入口，并标出平台侧页面数', () => {
    renderSideNav(SCOPED_TREE, '/');
    const entry = screen.getByRole('button', { name: /平台管理/ });
    expect(entry.textContent).toContain('1');
    cleanup();
  });

  it('没有任何平台域菜单时不渲染入口（普通业务岗一个像素都看不到）', () => {
    const businessOnly = SCOPED_TREE.filter((n) => n.workspace !== '平台治理');
    renderSideNav(businessOnly, '/');
    expect(screen.queryByRole('button', { name: /平台管理/ })).toBeNull();
    cleanup();
  });

  it('置顶跨应用仍然有效 —— 这是「侧栏只显示一个应用」后仍能横向跳转的保证', () => {
    window.localStorage.setItem(
      'bone-shell:nav:pins',
      JSON.stringify([{ key: 'l-po', path: '/procurement/orders', label: '采购订单' }])
    );
    // 当前在理赔应用内，置顶里仍能看到采购的页面
    renderSideNav(SCOPED_TREE, '/sclaim/claim/submit');
    expect(screen.getByLabelText('已置顶')).not.toBeNull();
    expect(screen.getByRole('button', { name: '取消置顶 采购订单' })).not.toBeNull();
    window.localStorage.removeItem('bone-shell:nav:pins');
    cleanup();
  });
});
