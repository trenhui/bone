import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 初审工作台 · 异步决策联调钉子。
 *
 * <p>后端 `DecisionGraphExecutor#requireDecisionSegment` 只放开 PENDING_PRE_EXAM /
 * AUTO_PRE_EXAMINING / PRE_EXAMINING 三态；前端按钮必须与之一致，否则点下去必 409。
 * 同时钉住「受理 ≠ 成功」：必须拿同一 jobId 轮询到终态才显示结论。
 */
const { mockExecuteAsync, mockWaitForExecution, mockPage } = vi.hoisted(() => ({
  mockExecuteAsync: vi.fn(),
  mockWaitForExecution: vi.fn(),
  mockPage: vi.fn(),
}));

const query = {
  keyword: '',
  filters: {},
  page: 1,
  size: 20,
};

vi.mock('../services/claimApi', async () => {
  const actual = await vi.importActual<typeof import('../services/claimApi')>('../services/claimApi');
  return {
    ...actual,
    claimApi: {
      page: mockPage,
      query: vi.fn(),
      executeDecisionAsync: mockExecuteAsync,
      allocate: vi.fn(),
      startPreExam: vi.fn(),
      escalate: vi.fn(),
      completePreExam: vi.fn(),
      revokeConsent: vi.fn(),
    },
  };
});

vi.mock('../services/reviewTask', () => ({
  reviewTaskApi: { waitForExecution: mockWaitForExecution },
}));

vi.mock('../hooks/useClaimQuery', () => ({
  useClaimQuery: () => ({
    query,
    setKeyword: vi.fn(),
    setFilter: vi.fn(),
    setPage: vi.fn(),
    setSize: vi.fn(),
    reset: vi.fn(),
    applyQueryString: vi.fn(),
    currentQueryString: () => '',
  }),
}));

vi.mock('../hooks/useSavedViews', () => ({
  useSavedViews: () => ({
    savedViews: { views: [], save: vi.fn(), remove: vi.fn(), togglePin: vi.fn() },
  }),
}));

vi.mock('../hooks/useDualReviewThreshold', () => ({
  useDualReviewThreshold: () => ({ threshold: 10000, error: null }),
}));

vi.mock('@bone/ui', async (importOriginal) => {
  // 部分替身：AuthButton/Auth 换成可见按钮，其余导出（PageScaffold 等）保留真实实现。
  // 整模块替换会让页面骨架变 undefined，页面直接渲染失败（不是断言失败）。
  const actual = await importOriginal<typeof import('@bone/ui')>();
  return {
    ...actual,
    Auth: ({ children }: { children: React.ReactNode }) => children,
    AuthButton: ({ children, code: _code, ...rest }: { children: React.ReactNode; code: string }) =>
      createElement('button', rest, children),
  };
});

import { PreExamWorkbenchPage } from './PreExamWorkbenchPage';

const ok = <T,>(data: T) => ({ code: 200, message: 'ok', data });

function row(status: string, claimId = '11') {
  return {
    claimId,
    claimNo: `CL${claimId}`,
    reportNo: 'RP1',
    policyNo: 'P1',
    planId: '7',
    insuredIdHash: 'hash',
    claimType: 'OUTPATIENT',
    status,
    externalStatus: 'REVIEWING',
    hangUpStatus: 0,
    sourceChannel: 'APP',
    claimAmount: 500,
    approvedAmount: null,
    firstReviewerId: '',
    createdAt: '2026-11-29T10:00:00Z',
  };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <PreExamWorkbenchPage />
    </MemoryRouter>,
  );
}

describe('PreExamWorkbenchPage · 异步决策执行', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPage.mockImplementation((params?: { page?: number; size?: number }) =>
      Promise.resolve(
        ok({
          records: params?.size === 1 ? [] : [row('PENDING_PRE_EXAM')],
          total: params?.size === 1 ? 0 : '1',
          page: params?.page ?? 1,
          size: params?.size ?? 20,
        }),
      ),
    );
  });

  it('初审段显示执行入口，受理后轮询同一 jobId 并显示终态（不把 RUNNING 当成功）', async () => {
    mockExecuteAsync.mockResolvedValue(ok({ jobId: 'job-9', claimId: '11', status: 'RUNNING' }));
    mockWaitForExecution.mockResolvedValue({
      traceId: 'job-9',
      status: 'SUCCESS',
      decisionResult: 'AUTO_APPROVE',
      decisionTier: 'AUTO',
    });

    renderPage();
    const button = await screen.findByTestId('pre-exam-decision-async-11');
    fireEvent.click(button);
    expect(await screen.findByText(/提交后立即返回 jobId/)).toBeTruthy();
    // antd 中英文混排会给双字按钮加空格（「执 行」），用空白容错匹配。
    fireEvent.click(await screen.findByRole('button', { name: /^执\s*行$/ }));

    await waitFor(() => expect(mockExecuteAsync).toHaveBeenCalledTimes(1));
    expect(mockExecuteAsync.mock.calls[0][0]).toBe('11');
    // 幂等键含案件 + 动作 + 状态快照：状态推进后重试是另一业务动作，不会误命中首次结果。
    expect(mockExecuteAsync.mock.calls[0][1]).toContain('11');
    expect(mockExecuteAsync.mock.calls[0][1]).toContain('decision-execute-async');

    expect(await screen.findByText(/job-9/)).toBeTruthy();
    expect(await screen.findByText('执行完成')).toBeTruthy();
    expect(mockWaitForExecution).toHaveBeenCalledWith(
      '11',
      'job-9',
      expect.objectContaining({ timeoutMs: 30_000 }),
    );
  });

  it('轮询说仍在 RUNNING 时只停止前端等待，不宣称成功或失败，也不重复提交', async () => {
    mockExecuteAsync.mockResolvedValue(ok({ jobId: 'job-10', claimId: '11', status: 'RUNNING' }));
    mockWaitForExecution.mockRejectedValue(
      new Error('决策执行仍在 RUNNING，前端停止等待（jobId=job-10）'),
    );

    renderPage();
    fireEvent.click(await screen.findByTestId('pre-exam-decision-async-11'));
    expect(await screen.findByText(/提交后立即返回 jobId/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: /^执\s*行$/ }));

    expect(await screen.findByText('前端停止等待（服务端可能仍在执行）')).toBeTruthy();
    expect(screen.getByText(/请勿重复提交/)).toBeTruthy();
    expect(mockExecuteAsync).toHaveBeenCalledTimes(1);
  });
});
