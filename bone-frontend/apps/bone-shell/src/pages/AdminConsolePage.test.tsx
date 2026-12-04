import { describe, expect, it, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import type { ShellMenuItem } from '../shellContext';
import AdminConsolePage from './AdminConsolePage';

/**
 * 平台管理聚合页。
 *
 * <p>它没有自己的数据源——条目全部来自 IAM 菜单树，所以这里测的是**筛选与归口**：
 * 平台域进得来、业务域进不来、没有平台权限时是空态而不是空白页。
 */

const node = (key: string, label: string, extra: Partial<ShellMenuItem> = {}): ShellMenuItem => ({
  key,
  label,
  icon: null,
  ...extra,
});

const TREE: ShellMenuItem[] = [
  node('d-iam', '身份与权限', {
    workspace: '平台治理',
    layer: 'L0',
    children: [
      node('l-org', '组织与成员', {
        path: '/iam',
        hash: '/organizations',
        appId: 'iam',
        layer: 'L0',
      }),
      node('l-role', '权限与角色', { path: '/iam', hash: '/roles', appId: 'iam', layer: 'L0' }),
    ],
  }),
  node('d-md', '主数据管理', {
    workspace: '数据治理',
    layer: 'L1',
    children: [
      node('l-md', '主数据域', {
        path: '/masterdata',
        hash: '/domains',
        appId: 'masterdata',
        layer: 'L1',
      }),
    ],
  }),
  node('d-claim', '理赔作业', {
    workspace: '理赔运营',
    layer: 'L2',
    children: [
      node('l-claim', '理赔申请', { path: '/sclaim/claim/submit', appId: 'claim', layer: 'L2' }),
    ],
  }),
];

function renderPage(menuConfig: ShellMenuItem[]) {
  const onNavigate = vi.fn();
  render(<AdminConsolePage menuConfig={menuConfig} onNavigate={onNavigate} />);
  return onNavigate;
}

describe('AdminConsolePage', () => {
  it('按域分组渲染平台域入口，业务域不进来', () => {
    renderPage(TREE);
    expect(screen.getByText('平台治理')).not.toBeNull();
    expect(screen.getByText('数据治理')).not.toBeNull();
    expect(screen.getByText('组织与成员')).not.toBeNull();
    expect(screen.getByText('主数据域')).not.toBeNull();
    // 业务页面混进 Setup 就是归口失守
    expect(screen.queryByText('理赔申请')).toBeNull();
    cleanup();
  });

  it('统计的是平台侧页面数，不是全量菜单数', () => {
    renderPage(TREE);
    expect(screen.getByText(/3 个页面/)).not.toBeNull();
    cleanup();
  });

  it('点击卡片导航到真实路径', () => {
    const onNavigate = renderPage(TREE);
    fireEvent.click(screen.getByText('组织与成员'));
    expect(onNavigate).toHaveBeenCalledWith('/iam');
    cleanup();
  });

  it('没有平台域菜单时是空态（不能渲染成一张白纸）', () => {
    renderPage([TREE[2]]);
    expect(screen.getByText(/没有平台管理权限/)).not.toBeNull();
    cleanup();
  });

  it('空菜单不崩（首次加载 / 权限收回时会出现）', () => {
    renderPage([]);
    expect(screen.getByText(/没有平台管理权限/)).not.toBeNull();
    cleanup();
  });
});
