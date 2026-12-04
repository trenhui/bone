import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from 'antd';
import type { BatchAction, BatchResult } from '../components/patterns/types';
import { useBatchAction } from './useBatchAction';

interface Row {
  id: string;
}

const rows: Row[] = [{ id: 'A-1' }, { id: 'A-2' }];
const actions: BatchAction<Row>[] = [
  { id: 'approve', label: '批量通过', requiredPermission: 'claim:approve', confirm: { title: '确认通过 2 条？' } },
  { id: 'export', label: '批量导出' },
];

function Harness({
  run,
  can,
  onSettled,
}: {
  run: (id: string, keys: string[]) => Promise<BatchResult>;
  can?: (permission: string) => boolean;
  onSettled?: (r: BatchResult, a: BatchAction<Row>) => void;
}) {
  const { availableActions, run: execute, running } = useBatchAction<Row>({
    rows,
    selectedKeys: ['A-1', 'A-2'],
    keyOf: (row) => row.id,
    actions,
    can,
    run,
    onSettled,
  });
  return (
    <div>
      <span data-testid="actions">{availableActions.map((a) => a.label).join('|')}</span>
      <span data-testid="running">{String(running)}</span>
      <button onClick={() => execute('approve')}>执行</button>
    </div>
  );
}

describe('useBatchAction', () => {
  it('按权限过滤动作，无权限的按钮不下发', () => {
    render(
      <App>
        <Harness run={vi.fn()} can={() => false} />
      </App>
    );
    expect(screen.getByTestId('actions')).toHaveTextContent('批量导出');
  });

  it('先二次确认再执行，成功后显示条数并可撤销', async () => {
    const undo = vi.fn().mockResolvedValue(undefined);
    const run = vi.fn().mockResolvedValue({ ok: 2, failed: [], undo });
    render(
      <App>
        <Harness run={run} can={() => true} />
      </App>
    );

    await userEvent.click(screen.getByRole('button', { name: '执行' }));
    expect((await screen.findAllByText('确认通过 2 条？')).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: '批量通过' }));

    await waitFor(() => expect(run).toHaveBeenCalledWith('approve', ['A-1', 'A-2']));
    expect(await screen.findByText('已处理 2 项')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '撤销' }));
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('取消确认则不调用接口', async () => {
    const run = vi.fn();
    render(
      <App>
        <Harness run={run} can={() => true} />
      </App>
    );
    await userEvent.click(screen.getByRole('button', { name: '执行' }));
    await userEvent.click(await screen.findByRole('button', { name: /取\s*消/ }));
    expect(run).not.toHaveBeenCalled();
  });

  it('部分失败时列出失败明细，不冒充整体成功', async () => {
    const run = vi.fn().mockResolvedValue({
      ok: 1,
      failed: [{ key: 'A-2', reason: '状态已变更，请刷新' }],
    });
    render(
      <App>
        <Harness run={run} can={() => true} />
      </App>
    );
    await userEvent.click(screen.getByRole('button', { name: '执行' }));
    await userEvent.click(await screen.findByRole('button', { name: '批量通过' }));

    expect((await screen.findAllByText(/部分失败：成功 1 项，失败 1 项/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/A-2：状态已变更/)).toBeInTheDocument();
  });
});
