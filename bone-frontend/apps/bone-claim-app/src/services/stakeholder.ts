/**
 * synapClaim · 案件干系人（出险人 / 领款人 / 受益人）。
 *
 * 只读。独立于案件详情投影：干系人是 1:N，塞进「明细每行一行」的投影会按行数乘积放大。
 */

import { createApiClient } from '@bone/shared-services';
import type { ApiResponse } from '@bone/shared-types';
import type { ClaimStakeholder } from './types';

const client = createApiClient('/api/v1/claims');

export const stakeholderApi = {
  /** 案件干系人清单（服务端已按核对顺序排序：出险人 → 领款人 → 受益人）。 */
  list(claimId: string): Promise<ApiResponse<ClaimStakeholder[]>> {
    return client.get<never, ApiResponse<ClaimStakeholder[]>>(`/${claimId}/stakeholders`);
  },
};
