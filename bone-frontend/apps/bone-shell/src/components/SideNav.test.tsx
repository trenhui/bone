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

const node = (
  key: string,
  label: string,
  extra: Partial<ShellMenuItem> = {},
): ShellMenuItem => ({ key, label, icon: null, ...extra });

function renderSideNav(menuConfig: ShellMenuItem[]): void {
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
      currentPath="/iam"
    />,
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
      JSON.stringify([{ key: 'mark', path: '/system', label: '平台内核页' }]),
    );
    renderSideNav(TREE);
    // 「已置顶」区不渲染，且该项没有取消置顶按钮
    expect(screen.queryByLabelText('已置顶')).toBeNull();
    expect(screen.queryByRole('button', { name: /取消置顶 平台内核页/ })).toBeNull();
    window.localStorage.removeItem('bone-shell:nav:pins');
    cleanup();
  });
});
