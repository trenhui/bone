/**
 * synapClaim · 案件干系人（出险人 / 领款人 / 受益人）。
 *
 * 只读。独立于案件详情投影：干系人是 1:N，塞进「明细每行一行」的投影会按行数乘积放大。
 */

import { createApiClient } from '@bone/shared-services';
import type { ApiResponse } from '@bone/shared-types';
import type { ClaimStakeholder, StakeholderProfileReq } from './types';

const client = createApiClient('/api/v1/claims');

export const stakeholderApi = {
  /** 案件干系人清单（服务端已按核对顺序排序：出险人 → 领款人 → 受益人）。 */
  list(claimId: string): Promise<ApiResponse<ClaimStakeholder[]>> {
    return client.get<never, ApiResponse<ClaimStakeholder[]>>(`/${claimId}/stakeholders`);
  },

  /**
   * 补录扩展信息（关系三视角 / 受益份额 / 对公主体）。
   *
   * version 取自本行回传值；乐观锁不匹配 409 时必须刷新，不静默重试（避免覆盖他人补录）。
   * 份额只做合同事实校验，不触发分账或出金。
   */
  updateProfile(
    claimId: string,
    stakeholderId: string,
    version: string,
    req: StakeholderProfileReq,
  ): Promise<ApiResponse<ClaimStakeholder[]>> {
    return client.put<StakeholderProfileReq, ApiResponse<ClaimStakeholder[]>>(
      `/${claimId}/stakeholders/${stakeholderId}/profile?version=${version}`,
      req,
    );
  },
};
