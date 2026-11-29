import { describe, expect, it, vi } from 'vitest';

import { reviewTaskApi } from './reviewTask';
import type { DecisionExecutionSummary } from './types';

const ok = (data: DecisionExecutionSummary) => ({ code: 200, message: 'ok', data });

function execution(status: string, traceId = 'job-1'): DecisionExecutionSummary {
  return {
    traceId,
    decisionResult: 'MANUAL_REQUIRED',
    decisionTier: 'MANUAL',
    status,
    aiConfidence: null,
    confidenceSource: null,
    triageReason: null,
  };
}

describe('reviewTaskApi.waitForExecution', () => {
  it('RUNNING 时继续轮询，终态立即返回', async () => {
    const spy = vi
      .spyOn(reviewTaskApi, 'execution')
      .mockResolvedValueOnce(ok(execution('RUNNING')))
      .mockResolvedValueOnce(ok(execution('SUCCESS')));
    const sleep = vi.fn(async () => undefined);

    const result = await reviewTaskApi.waitForExecution('11', 'job-1', { sleep });

    expect(result.status).toBe('SUCCESS');
    expect(spy).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('轮询结果与 jobId 不一致时拒绝，避免把别人的执行当成本次任务终态', async () => {
    const spy = vi
      .spyOn(reviewTaskApi, 'execution')
      .mockResolvedValue(ok(execution('SUCCESS', 'other-job')));

    await expect(
      reviewTaskApi.waitForExecution('11', 'job-1', { sleep: async () => undefined }),
    ).rejects.toThrow(/jobId 与轮询结果不一致/);

    spy.mockRestore();
  });
});
