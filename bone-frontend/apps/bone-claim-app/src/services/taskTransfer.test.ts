// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** 任务转交 API 契约：端点、请求体与稳定幂等键（同键重试不追加第二条留痕）。 */
const { claimsGet, claimsPost, reviewGet, reviewPost } = vi.hoisted(() => ({
  claimsGet: vi.fn(),
  claimsPost: vi.fn(),
  reviewGet: vi.fn(),
  reviewPost: vi.fn(),
}));

vi.mock('@bone/shared-services', () => ({
  createApiClient: (base: string) =>
    base === '/api/v1/claims'
      ? { get: claimsGet, post: claimsPost, put: vi.fn(), delete: vi.fn() }
      : { get: reviewGet, post: reviewPost, put: vi.fn(), delete: vi.fn() },
}));

import { claimTaskApi } from './taskTransfer';
import { stableClaimActionKey } from './claim';

const ok = <T,>(data: T) => ({ code: 200, message: 'ok', success: true, data });

describe('claimTaskApi · 任务分派/转交契约', () => {
  beforeEach(() => {
    claimsGet.mockReset();
    claimsPost.mockReset();
    reviewGet.mockReset();
    reviewPost.mockReset();
  });

  it('按案件取任务列表，雪花 ID 以字符串进路径', async () => {
    const tasks = [
      {
        taskId: '1900000000000000001',
        taskNo: 'T1',
        claimId: '1001',
        taskType: 'INITIAL_REVIEW',
        status: 'PROCESSING',
        priority: 100,
        claimType: 'OUTPATIENT',
        sourceChannel: 'APP',
        claimAmount: 1200,
        createdAt: '2026-11-29T10:00:00Z',
      },
    ];
    claimsGet.mockResolvedValue(ok(tasks));

    const res = await claimTaskApi.tasksOfClaim('1900000000000000002');

    expect(claimsGet).toHaveBeenCalledWith('/1900000000000000002/tasks');
    expect(res.data).toEqual(tasks);
  });

  it('转交端点只带转入人与原因，操作人不由客户端声明', async () => {
    reviewPost.mockResolvedValue(
      ok({ transferId: '9', taskId: '7', toAssigneeId: 'u-8' }),
    );

    await claimTaskApi.transferTask('7', 'u-8', '夜班交接');

    expect(reviewPost).toHaveBeenCalledTimes(1);
    const [url, body, config] = reviewPost.mock.calls[0];
    expect(url).toBe('/inspection-handoff/tasks/7/transfer');
    expect(body).toEqual({ toAssigneeId: 'u-8', reason: '夜班交接' });
    expect(body).not.toHaveProperty('operatorId');
    expect(config.headers['Idempotency-Key']).toBe(
      stableClaimActionKey('7', 'task-transfer', 'u-8|夜班交接'),
    );
    expect(config.headers['Idempotency-Key'].length).toBeLessThanOrEqual(64);
  });

  it('同任务同转入人同原因重试复用同一键；换原因视为新转交', async () => {
    reviewPost.mockResolvedValue(ok(null));

    await claimTaskApi.transferTask('7', 'u-8', '夜班交接');
    await claimTaskApi.transferTask('7', 'u-8', '夜班交接');
    await claimTaskApi.transferTask('7', 'u-8', '病假交接');

    const keys = reviewPost.mock.calls.map((call) => call[2].headers['Idempotency-Key']);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});
