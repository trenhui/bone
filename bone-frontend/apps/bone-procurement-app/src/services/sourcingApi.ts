import { createApiClient } from '@bone/shared-services';

/** 与后端 BusinessController 的 @RequestMapping 严格一致。 */
export const SOURCING_BASE = '/api/v1/procurement/business';

/** RFx 过程操作端点（SourcingController）：改截止/新一轮/撤回/作废回池/转移/比价审批。 */
export const RFX_PROCESS_BASE = '/api/v1/procurement';

const apiClient = createApiClient('');

/** 统一结果：失败态必须带降级原因，绝不让调用方误当成功。 */
export interface SourcingResult<T> {
  success: boolean;
  data: T | null;
  degradedReason: string | null;
}

export interface AwardDTO {
  tenantId?: string;
  rfxNo?: string;
  supplierId?: string;
  confirmedBy?: string;
  confirmedAt?: string;
  reason?: string;
}

export interface EvaluationReminderDTO {
  reminderNo?: string;
  rfxNo?: string;
  pendingCount?: number;
  remindedBy?: string;
  remindedAt?: string;
}

export interface QuotationComparisonDTO {
  quoteId?: string;
  supplierId?: string;
  amount?: string;
  currency?: string;
  comparable?: boolean;
  reasonCode?: string;
  aiScore?: string;
  aiRecommendation?: string;
}

export interface SubmitBidPayload {
  bidId: string;
  rfxNo: string;
  supplierId: string;
  sourceRef: string;
}

export interface RecordQuotationPayload {
  quoteId: string;
  rfxNo: string;
  supplierId: string;
  amount: string;
  currency: string;
  validUntil: string;
  aiScore?: string;
  aiRecommendation?: string;
}

export interface AwardPayload {
  supplierId: string;
  reason: string;
}

function unwrap<T>(envelope: unknown): SourcingResult<T> {
  const env = envelope as { success?: boolean; message?: string; data?: T } | null;
  if (!env || env.success === false) {
    return {
      success: false,
      data: null,
      degradedReason: env?.message?.trim() || '无法确认',
    };
  }
  return { success: true, data: env.data ?? null, degradedReason: null };
}

function fail(reason: string): SourcingResult<never> {
  return { success: false, data: null, degradedReason: reason };
}

function degrade(error: unknown): string {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 403) return '无权限';
  if (status === 404) return '能力未启用';
  return '无法确认';
}

/**
 * 寻源/授标 API。请求体只含业务标识与理由，不含前端自报 tenantId/operator/confirmedBy；
 * 身份一律由后端登录态裁决，前端不参与身份判定（fail-closed）。
 */
export const sourcingApi = {
  getAward: async (rfxNo: string): Promise<SourcingResult<AwardDTO>> => {
    try {
      return unwrap<AwardDTO>(await apiClient.get(`${SOURCING_BASE}/${encodeURIComponent(rfxNo)}/award`));
    } catch (error) {
      return fail(degrade(error));
    }
  },

  listQuotations: async (
    rfxNo: string,
    budgetCurrency: string,
  ): Promise<SourcingResult<QuotationComparisonDTO[]>> => {
    try {
      return unwrap<QuotationComparisonDTO[]>(
        await apiClient.get(`${SOURCING_BASE}/${encodeURIComponent(rfxNo)}/quotations`, {
          params: { budgetCurrency },
        }),
      );
    } catch (error) {
      return fail(degrade(error));
    }
  },

  submitBid: async (payload: SubmitBidPayload): Promise<SourcingResult<null>> => {
    try {
      return unwrap<null>(await apiClient.post(`${SOURCING_BASE}/bids`, payload));
    } catch (error) {
      return fail(degrade(error));
    }
  },

  recordQuotation: async (payload: RecordQuotationPayload): Promise<SourcingResult<null>> => {
    try {
      return unwrap<null>(await apiClient.post(`${SOURCING_BASE}/quotations`, payload));
    } catch (error) {
      return fail(degrade(error));
    }
  },

  award: async (rfxNo: string, payload: AwardPayload): Promise<SourcingResult<AwardDTO>> => {
    try {
      return unwrap<AwardDTO>(
        await apiClient.post(`${SOURCING_BASE}/${encodeURIComponent(rfxNo)}/award`, payload),
      );
    } catch (error) {
      return fail(degrade(error));
    }
  },

  /** 改截止时间：后端只允许向后顺延。 */
  extendDueAt: async (
    rfxNo: string,
    payload: { tenantId: number; dueAt: string },
  ): Promise<SourcingResult<string>> => {
    try {
      return unwrap<string>(
        await apiClient.post(
          `${RFX_PROCESS_BASE}/rfx/${encodeURIComponent(rfxNo)}/due-at`,
          payload,
        ),
      );
    } catch (error) {
      return fail(degrade(error));
    }
  },

  /** 新一轮：同项目追加新 RFx，旧轮次不可变。 */
  newRound: async (
    rfxNo: string,
    payload: { tenantId: number; newRfxNo: string; rfxType: string; dueAt: string },
  ): Promise<SourcingResult<{ rfxNo?: string }>> => {
    try {
      return unwrap<{ rfxNo?: string }>(
        await apiClient.post(
          `${RFX_PROCESS_BASE}/rfx/${encodeURIComponent(rfxNo)}/new-round`,
          payload,
        ),
      );
    } catch (error) {
      return fail(degrade(error));
    }
  },

  /** 撤回 RFx：撤回后不可再收标。 */
  withdrawRfx: async (rfxNo: string, tenantId: number): Promise<SourcingResult<null>> => {
    try {
      return unwrap<null>(
        await apiClient.post(
          `${RFX_PROCESS_BASE}/rfx/${encodeURIComponent(rfxNo)}/withdraw`,
          { tenantId },
        ),
      );
    } catch (error) {
      return fail(degrade(error));
    }
  },

  /** 作废回需求池：返回来源 PR 号。 */
  voidToDemandPool: async (
    rfxNo: string,
    tenantId: number,
  ): Promise<SourcingResult<{ prNo?: string | null }>> => {
    try {
      return unwrap<{ prNo?: string | null }>(
        await apiClient.post(
          `${RFX_PROCESS_BASE}/rfx/${encodeURIComponent(rfxNo)}/void-to-demand-pool`,
          { tenantId },
        ),
      );
    } catch (error) {
      return fail(degrade(error));
    }
  },

  /** 转移负责人：授标前可转移。 */
  transferProject: async (
    projectNo: string,
    payload: { tenantId: number; newOwner: string },
  ): Promise<SourcingResult<null>> => {
    try {
      return unwrap<null>(
        await apiClient.post(
          `${RFX_PROCESS_BASE}/sourcing-projects/${encodeURIComponent(projectNo)}/transfer`,
          payload,
        ),
      );
    } catch (error) {
      return fail(degrade(error));
    }
  },

  /** 比价审批：确认人由后端登录态裁决，前端不提交身份。 */
  approveComparison: async (
    rfxNo: string,
    tenantId: number,
  ): Promise<SourcingResult<null>> => {
    try {
      return unwrap<null>(
        await apiClient.post(
          `${RFX_PROCESS_BASE}/rfx/${encodeURIComponent(rfxNo)}/comparison-approval`,
          { tenantId },
        ),
      );
    } catch (error) {
      return fail(degrade(error));
    }
  },

  /** 催评：开标后催办未完成技术评审的报价，后端留痕催评人与待评数量。 */
  remindEvaluation: async (
    rfxNo: string,
    tenantId: number,
  ): Promise<SourcingResult<EvaluationReminderDTO>> => {
    try {
      return unwrap<EvaluationReminderDTO>(
        await apiClient.post(
          `${SOURCING_BASE}/${encodeURIComponent(rfxNo)}/evaluation-reminders`,
          { tenantId },
        ),
      );
    } catch (error) {
      return fail(degrade(error));
    }
  },

  /** 催评历史：只读回溯，不改变评审结论。 */
  listEvaluationReminders: async (
    rfxNo: string,
    tenantId: number,
  ): Promise<SourcingResult<EvaluationReminderDTO[]>> => {
    try {
      return unwrap<EvaluationReminderDTO[]>(
        await apiClient.get(
          `${SOURCING_BASE}/${encodeURIComponent(rfxNo)}/evaluation-reminders`,
          { params: { tenantId } },
        ),
      );
    } catch (error) {
      return fail(degrade(error));
    }
  },
};
