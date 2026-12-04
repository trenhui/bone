import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PageScaffold } from './PageScaffold';

describe('PageScaffold', () => {
  it('渲染标题、副标题与操作区', () => {
    render(
      <PageScaffold title="保单管理" subtitle="配置保单与责任" actions={<button>新建</button>}>
        <p>内容</p>
      </PageScaffold>
    );
    expect(screen.getByRole('heading', { name: '保单管理' })).toBeInTheDocument();
    expect(screen.getByText('配置保单与责任')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '新建' })).toBeInTheDocument();
    expect(screen.getByText('内容')).toBeInTheDocument();
  });

  it('没有 onBack 时不渲染返回按钮', () => {
    render(<PageScaffold title="列表">x</PageScaffold>);
    expect(screen.queryByRole('button', { name: '返回' })).toBeNull();
  });

  it('返回按钮是带可访问名的真按钮', async () => {
    const onBack = vi.fn();
    render(
      <PageScaffold title="案件" onBack={onBack} backLabel="返回案件列表">
        x
      </PageScaffold>
    );
    await userEvent.click(screen.getByRole('button', { name: '返回案件列表' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('面包屑回溯走回调而不是整页跳转', async () => {
    const onRoot = vi.fn();
    render(
      <PageScaffold title="保单详情" breadcrumb={[{ title: '理赔运营', onClick: onRoot }]}>
        x
      </PageScaffold>
    );
    await userEvent.click(screen.getByRole('button', { name: '理赔运营' }));
    expect(onRoot).toHaveBeenCalledTimes(1);
  });
});
