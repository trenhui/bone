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
    // 域名的第二次出现是筛选按钮，故分区标题用 heading 角色定位，避免歧义
    expect(screen.getByRole('heading', { name: '平台治理' })).not.toBeNull();
    expect(screen.getByRole('heading', { name: '数据治理' })).not.toBeNull();
    expect(screen.getByText('组织与成员')).not.toBeNull();
    expect(screen.getByText('主数据域')).not.toBeNull();
    // 业务页面混进 Setup 就是归口失守
    expect(screen.queryByText('理赔申请')).toBeNull();
    cleanup();
  });

  it('统计的是平台侧页面数，不是全量菜单数', () => {
    renderPage(TREE);
    const stat = screen.getByTestId('ac-total');
    expect(stat.querySelector('.ac-metric-num')?.textContent).toBe('3');
    expect(stat.textContent).toContain('个页面');
    cleanup();
  });

  it('卡片显示并导航到完整 URL（path + hash，不能退化成 /iam 应用根）', () => {
    const onNavigate = renderPage(TREE);
    // 回归钉子：此前只取 leaf.path，50 张卡全显示 /iam / system 这类短路径，
    // 点击后只能落到微应用根路由，用户以为入口坏了。
    expect(screen.getByText('/iam#/organizations')).not.toBeNull();
    expect(screen.getByText('/masterdata#/domains')).not.toBeNull();
    fireEvent.click(screen.getByText('组织与成员'));
    expect(onNavigate).toHaveBeenCalledWith('/iam#/organizations');
    cleanup();
  });

  it('搜索按名称 / 完整 URL / 所属域过滤，清空后完整恢复', () => {
    renderPage(TREE);
    const input = screen.getByLabelText('搜索平台管理页面');
    fireEvent.change(input, { target: { value: 'organizations' } });
    expect(screen.getByText('组织与成员')).not.toBeNull();
    expect(screen.queryByText('权限与角色')).toBeNull();
    expect(screen.queryByText('主数据域')).toBeNull();

    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByText('权限与角色')).not.toBeNull();
    expect(screen.getByText('主数据域')).not.toBeNull();
    cleanup();
  });

  it('搜索命中的卡片仍导航到完整 URL（过滤不得改变路径契约）', () => {
    const onNavigate = renderPage(TREE);
    fireEvent.change(screen.getByLabelText('搜索平台管理页面'), { target: { value: '组织' } });
    fireEvent.click(screen.getByText('组织与成员'));
    expect(onNavigate).toHaveBeenCalledWith('/iam#/organizations');
    cleanup();
  });

  it('按域筛选收窄入口，再点同一个域或「全部」恢复', () => {
    renderPage(TREE);
    const md = screen.getByRole('button', { name: /数据治理/ });
    fireEvent.click(md);
    expect(md.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('主数据域')).not.toBeNull();
    expect(screen.queryByText('组织与成员')).toBeNull();
    expect(screen.queryByText('权限与角色')).toBeNull();

    // 再点同一个 chip 是"取消选中"，不必绕回去点「全部」
    fireEvent.click(md);
    expect(md.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('组织与成员')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /数据治理/ }));
    fireEvent.click(screen.getByRole('button', { name: /全部/ }));
    expect(screen.getByText('主数据域')).not.toBeNull();
    expect(screen.getByText('组织与成员')).not.toBeNull();
    cleanup();
  });

  it('域筛选与关键词叠加，无交集时空态可一键重置两种条件', () => {
    renderPage(TREE);
    fireEvent.click(screen.getByRole('button', { name: /数据治理/ }));
    fireEvent.change(screen.getByLabelText('搜索平台管理页面'), { target: { value: '组织' } });
    expect(screen.getByText(/没有匹配/)).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '重置筛选' }));
    expect(screen.getByText('组织与成员')).not.toBeNull();
    expect(screen.getByText('主数据域')).not.toBeNull();
    cleanup();
  });

  it('搜索无结果给出空态提示，不渲染空白分区', () => {
    renderPage(TREE);
    fireEvent.change(screen.getByLabelText('搜索平台管理页面'), {
      target: { value: 'zzz-not-exist' },
    });
    expect(screen.getByText(/没有匹配/)).not.toBeNull();
    // 分区标题消失，但筛选按钮仍在（那是导航控件，不是结果）
    expect(screen.queryByRole('heading', { name: '平台治理' })).toBeNull();
    expect(screen.queryByRole('heading', { name: '数据治理' })).toBeNull();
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
