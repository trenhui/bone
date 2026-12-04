import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** 后督抽检页 · 任务转交联调钉子：只列可转交任务，转入人/原因送后端契约并留痕。 */
const { latest, samplingConfig, tasksOfClaim, transferTask } = vi.hoisted(() => ({
  latest: vi.fn(),
  samplingConfig: vi.fn(),
  tasksOfClaim: vi.fn(),
  transferTask: vi.fn(),
}));

vi.mock('../services/claimApi', () => ({
  inspectionApi: { latest, open: vi.fn(), claim: vi.fn(), conclude: vi.fn() },
  inspectionHandoffApi: { samplingConfig },
}));

vi.mock('../services/taskTransfer', () => ({
  claimTaskApi: { tasksOfClaim, transferTask, myTasks: vi.fn(), claimTask: vi.fn() },
}));

vi.mock('../hooks/useClaimIdParam', () => ({
  useClaimIdParam: () => ({
    claimId: '',
    input: '',
    setInput: vi.fn(),
    submit: vi.fn(),
    clear: vi.fn(),
  }),
}));

vi.mock('@bone/ui', async (importOriginal) => {
  // 部分替身：AuthButton/Auth 换成可见按钮，其余导出（PageScaffold 等）保留真实实现。
  // 整模块替换会让页面骨架变 undefined，页面直接渲染失败（不是断言失败）。
  const actual = await importOriginal<typeof import('@bone/ui')>();
  return {
    ...actual,
    AuthButton: ({
      children,
      code: _code,
      loading: _loading,
      ...rest
    }: {
      children: React.ReactNode;
      code: string;
      onClick?: () => void;
      'data-testid'?: string;
      disabled?: boolean;
      loading?: boolean;
    }) => createElement('button', rest, children),
  };
});

import { InspectionWorkbenchPage } from './InspectionWorkbenchPage';

const ok = <T,>(data: T) => ({ code: 200, message: 'ok', success: true, data });
const CLAIM_ID = '1900000000000001001';

function renderPage() {
  return render(<InspectionWorkbenchPage embeddedClaimId={CLAIM_ID} />);
}

describe('InspectionWorkbenchPage · 任务转交', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    latest.mockResolvedValue(ok(null));
    samplingConfig.mockResolvedValue(ok({ samplingRatePercent: 5, rejected: {} }));
    tasksOfClaim.mockResolvedValue(
      ok([
        {
          taskId: '9001',
          taskNo: 'T1',
          claimId: CLAIM_ID,
          taskType: 'INITIAL_REVIEW',
          status: 'DONE',
          priority: 100,
          claimType: 'OUTPATIENT',
          sourceChannel: 'APP',
          claimAmount: 1200,
          createdAt: '2026-11-29T10:00:00Z',
        },
        {
          taskId: '9002',
          taskNo: 'T2',
          claimId: CLAIM_ID,
          taskType: 'INITIAL_REVIEW',
          status: 'PROCESSING',
          priority: 100,
          claimType: 'OUTPATIENT',
          sourceChannel: 'APP',
          claimAmount: 1200,
          createdAt: '2026-11-29T10:00:00Z',
        },
      ]),
    );
    transferTask.mockResolvedValue(ok({ transferId: '7', taskId: '9002', toAssigneeId: 'u-9' }));
  });

  it('转交只列活跃任务，并把转入人/原因送后端契约', async () => {
    renderPage();

    fireEvent.click(await screen.findByTestId('inspection-task-transfer'));

    await waitFor(() => expect(tasksOfClaim).toHaveBeenCalledWith(CLAIM_ID));
    expect(await screen.findByText(/T2 · INITIAL_REVIEW · PROCESSING/)).toBeTruthy();
    expect(screen.queryByText(/T1 · INITIAL_REVIEW · DONE/)).toBeNull();

    fireEvent.change(await screen.findByTestId('task-transfer-assignee'), {
      target: { value: 'u-9' },
    });
    fireEvent.change(await screen.findByTestId('task-transfer-reason'), {
      target: { value: '夜班交接' },
    });
    fireEvent.click(screen.getByTestId('task-transfer-confirm'));

    await waitFor(() =>
      expect(transferTask).toHaveBeenCalledWith('9002', 'u-9', '夜班交接'),
    );
  });
});
