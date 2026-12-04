import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ListReport } from './ListReport';
import type { BatchAction } from './types';

interface Row {
  id: string;
  status: string;
}

const columns = [
  { title: '编号', dataIndex: 'id' },
  { title: '状态', dataIndex: 'status' },
];
const rows: Row[] = [
  { id: 'A-1', status: 'DRAFT' },
  { id: 'A-2', status: 'ACTIVE' },
];

describe('ListReport', () => {
  it('渲染数据与分页总数', () => {
    render(
      <ListReport
        columns={columns}
        rows={rows}
        rowKey="id"
        pagination={{ page: 1, size: 20, total: 42, onChange: () => {} }}
      />
    );
    expect(screen.getByText('A-1')).toBeInTheDocument();
    expect(screen.getByText('A-2')).toBeInTheDocument();
    expect(screen.getAllByText(/共 42 条/).length).toBeGreaterThan(0);
  });

  it('加载失败时用页面级告警替代表格，并可重试', async () => {
    const retry = vi.fn();
    render(
      <ListReport
        columns={columns}
        rows={[]}
        rowKey="id"
        error={{ message: '列表加载失败', code: 'COMMON_INTERNAL_ERROR', retry }}
      />
    );
    expect(screen.getByText('列表加载失败')).toBeInTheDocument();
    expect(screen.getByText(/COMMON_INTERNAL_ERROR/)).toBeInTheDocument();
    expect(screen.queryByText('A-1')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(retry).toHaveBeenCalled();
  });

  it('无数据时展示调用方给的空态文案', () => {
    render(
      <ListReport
        columns={columns}
        rows={[]}
        rowKey="id"
        empty={{ title: '还没有保单', description: '新建后可在此查看' }}
      />
    );
    expect(screen.getByText('还没有保单')).toBeInTheDocument();
    expect(screen.getByText('新建后可在此查看')).toBeInTheDocument();
  });

  it('行支持鼠标与键盘两种打开方式', async () => {
    const onRowOpen = vi.fn();
    render(<ListReport columns={columns} rows={rows} rowKey="id" onRowOpen={onRowOpen} />);

    await userEvent.click(screen.getByText('A-1'));
    expect(onRowOpen).toHaveBeenCalledWith(rows[0]);

    const row = screen.getByText('A-2').closest('tr');
    expect(row).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(row!, { key: 'Enter' });
    expect(onRowOpen).toHaveBeenCalledWith(rows[1]);
  });

  it('批量动作把 id 抛给调用方，并显示选中数量', async () => {
    const onBatchAction = vi.fn();
    const actions: BatchAction<Row>[] = [
      { id: 'approve', label: '批量通过' },
      { id: 'reject', label: '批量拒赔', danger: true },
    ];
    render(
      <ListReport
        columns={columns}
        rows={rows}
        rowKey="id"
        batchActions={actions}
        onBatchAction={onBatchAction}
        selection={{ selected: ['A-1'], onChange: () => {} }}
      />
    );
    expect(screen.getByText('已选 1 项')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '批量拒赔' }));
    expect(onBatchAction).toHaveBeenCalledWith('reject');
  });

  it('未选中时不渲染批量条', () => {
    render(
      <ListReport
        columns={columns}
        rows={rows}
        rowKey="id"
        batchActions={[{ id: 'approve', label: '批量通过' }]}
        selection={{ selected: [], onChange: () => {} }}
      />
    );
    expect(screen.queryByRole('button', { name: '批量通过' })).toBeNull();
  });
});
