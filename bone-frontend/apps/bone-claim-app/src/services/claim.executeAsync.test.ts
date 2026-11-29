// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 异步决策前端契约测试：把「受理端点 + jobId 轮询」钉在真实请求路径上。
 *
 * <p>此前 `executeDecisionAsync` 只在 services 里定义、没有任何页面调用；这里同时锁定
 * 路径、幂等头与 jobId 原样返回，保证 UI 轮询拿到的就是后端落 RUNNING 执行行的 traceId。
 */
const { mockPost } = vi.hoisted(() => ({ mockPost: vi.fn() }));

vi.mock('@bone/shared-services', () => ({
  createApiClient: () => ({ get: vi.fn(), post: mockPost, put: vi.fn(), delete: vi.fn() }),
}));

import { claimApi } from './claim';

const accepted = { jobId: 'trace-uuid', claimId: '11', status: 'RUNNING' as const };

describe('claimApi.executeDecisionAsync', () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  it('POST /{claimId}/decision/execute-async 带稳定幂等键，返回 jobId 供轮询', async () => {
    mockPost.mockResolvedValue({ code: 200, message: 'ok', data: accepted });

    const res = await claimApi.executeDecisionAsync(
      '11',
      'claim:11|decision-execute-async|PENDING_PRE_EXAM',
    );

    expect(mockPost).toHaveBeenCalledTimes(1);
    const [path, body, config] = mockPost.mock.calls[0];
    expect(path).toBe('/11/decision/execute-async');
    expect(body).toBeUndefined();
    expect(config.headers['Idempotency-Key']).toBe('claim:11|decision-execute-async|PENDING_PRE_EXAM');
    expect(res.data).toEqual(accepted);
  });

  it('服务端拒收时错误原样上抛（409 活跃冲突不能被前端吞成受理成功）', async () => {
    const rejection = Object.assign(new Error('已有活跃执行'), {
      code: 'SC_CLAIM_DECISION_ACTIVE_CONFLICT',
    });
    mockPost.mockRejectedValue(rejection);

    await expect(claimApi.executeDecisionAsync('11')).rejects.toBe(rejection);
  });
});
