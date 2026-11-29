/**
 * synapClaim · 任务分派/转交接面。
 *
 * 案件任务列表与自领在 `/api/v1/claims`，转交在 `/api/v1/review/inspection-handoff`；
 * 两者都只传字符串 ID，避免雪花 ID 被 JS number 截断。转交写动作带稳定幂等键：
 * 同任务、同转入人、同原因的重试复用同键，网络超时后不会追加第二条转交留痕。
 */
import { createApiClient } from '@bone/shared-services';
import type { ApiResponse } from '@bone/shared-types';
import { stableClaimActionKey } from './claim';

const claimsClient = createApiClient('/api/v1/claims');
const reviewClient = createApiClient('/api/v1/review');

/** 后端 ClaimTaskApplicationService.MyTaskRow 的对外投影（不含租户/版本/规则ID）。 */
export interface ClaimTaskRow {
  taskId: string;
  taskNo: string;
  claimId: string;
  taskType: string;
  status: string;
  priority: number;
  claimType: string;
  sourceChannel: string;
  claimAmount: number;
  assignedAt?: string | null;
  claimedAt?: string | null;
  createdAt: string;
}

export interface TaskTransferResp {
  transferId: string;
  taskId: string;
  toAssigneeId: string;
}

export interface MyTaskQuery {
  status?: string;
  page?: number;
  size?: number;
}

export const claimTaskApi = {
  /** 我的任务（任务维分页；assignee 由服务端取认证主体）。 */
  myTasks(params: MyTaskQuery = {}): Promise<ApiResponse<{ records: ClaimTaskRow[]; total: string | number }>> {
    return claimsClient.get<never, ApiResponse<{ records: ClaimTaskRow[]; total: string | number }>>(
      '/tasks/my',
      { params },
    );
  },

  /** 某案任务列表（含终态；前端自行过滤可转交任务）。 */
  tasksOfClaim(claimId: string): Promise<ApiResponse<ClaimTaskRow[]>> {
    return claimsClient.get<never, ApiResponse<ClaimTaskRow[]>>(
      `/${encodeURIComponent(claimId)}/tasks`,
    );
  },

  /** 自领任务（并发恰 1 成功；领取人取认证主体）。 */
  claimTask(taskId: string): Promise<ApiResponse<ClaimTaskRow>> {
    return claimsClient.post<never, ApiResponse<ClaimTaskRow>>(
      `/tasks/${encodeURIComponent(taskId)}/claim`,
    );
  },

  /**
   * 转交任务：转出人由服务端从认证主体取，请求体不声明操作人。
   * Idempotency-Key 由业务标识派生；同键重试重放首次结果，原因变化则换键。
   */
  transferTask(
    taskId: string,
    toAssigneeId: string,
    reason: string,
    idempotencyKey: string = stableClaimActionKey(
      taskId,
      'task-transfer',
      `${toAssigneeId}|${reason}`,
    ),
  ): Promise<ApiResponse<TaskTransferResp>> {
    return reviewClient.post<
      { toAssigneeId: string; reason: string },
      ApiResponse<TaskTransferResp>
    >(
      `/inspection-handoff/tasks/${encodeURIComponent(taskId)}/transfer`,
      { toAssigneeId, reason },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  },
};
