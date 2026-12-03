/**
 * synapClaim · 审核缺口处置与任务归属摘要。
 *
 * <p>处置是服务端事实（append-only）：换设备、换审核员后状态一致，交接与质检可追溯。
 * 只记录作业状态，不触发理算、核赔、支付或额度变化。
 */

import { createApiClient } from '@bone/shared-services';
import type { ApiResponse } from '@bone/shared-types';
import type { GapDisposition, GapDispositionReq, TaskSummary } from './types';

const client = createApiClient('/api/v1/claims');

export const gapDispositionApi = {
  /** 按案件读取每个缺口的最新处置；无处置的缺口不出现（前端按待处理处理）。 */
  list(claimId: string): Promise<ApiResponse<GapDisposition[]>> {
    return client.get<never, ApiResponse<GapDisposition[]>>(`/${claimId}/gap-dispositions`);
  },

  /** 记录一次处置；同人同结论重复提交由服务端幂等。 */
  record(
    claimId: string,
    req: GapDispositionReq,
  ): Promise<ApiResponse<GapDisposition>> {
    return client.post<GapDispositionReq, ApiResponse<GapDisposition>>(
      `/${claimId}/gap-dispositions`,
      req,
    );
  },

  /** 当前生效任务的归属摘要；无任务时 data 为 null。 */
  taskSummary(claimId: string): Promise<ApiResponse<TaskSummary | null>> {
    return client.get<never, ApiResponse<TaskSummary | null>>(`/${claimId}/task-summary`);
  },
};
