import { createApiClient, setQiankunToken } from '@bone/shared-services';
import { normalizeTotal } from '@bone/shared-utils';
import type {
  ApiEnvelope,
  CatalogBundleDTO,
  CatalogItemDTO,
  CreateCatalogBundleRequisitionPayload,
  CreateCatalogRequisitionPayload,
  CreateMergedRequisitionPayload,
  CreatePurchaseOrderPayload,
  CreateRequisitionPayload,
  NormalizedPage,
  PageQuery,
  PurchaseOrderDTO,
  RequisitionDTO,
  RequisitionLineDTO,
} from '../types/purchase';

export { setQiankunToken };

/** 与后端 Controller 的 @RequestMapping 严格一致。 */
export const REQUISITIONS_BASE = '/api/v1/procurement/requisitions';
export const PURCHASE_ORDERS_BASE = '/api/v1/procurement/purchase-orders';
export const CATALOG_BASE = '/api/v1/procurement/catalog';

const apiClient = createApiClient('');

/** 分页归一化：只读 records/total，total 用 normalizeTotal 处理 Long→String。 */
export function normalizePurchasePage<T>(
  resp: ApiEnvelope<{ records?: T[]; total?: string | number; page?: number; size?: number } | null>,
): NormalizedPage<T> {
  const data = resp.data ?? {};
  return {
    records: Array.isArray(data.records) ? data.records : [],
    total: normalizeTotal(data.total),
    page: data.page ?? 1,
    size: data.size ?? 10,
  };
}

export const purchaseApi = {
  createRequisition: (cmd: CreateRequisitionPayload): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.post(REQUISITIONS_BASE, cmd),

  listRequisitions: async (
    query: PageQuery,
    tenantId: number,
  ): Promise<ApiEnvelope<NormalizedPage<RequisitionDTO>>> => {
    const resp = (await apiClient.get(REQUISITIONS_BASE, {
      params: {
        tenantId,
        page: query.page ?? 1,
        size: query.size ?? 20,
        status: query.status,
      },
    })) as unknown as ApiEnvelope<NormalizedPage<RequisitionDTO>>;
    return { ...resp, data: normalizePurchasePage(resp) };
  },

  /** 审批中心：「待我审批」由后端按登录人排除本人提交（四眼原则）。 */
  listPendingApprovals: async (
    query: PageQuery,
    tenantId: number,
  ): Promise<ApiEnvelope<NormalizedPage<RequisitionDTO>>> => {
    const resp = (await apiClient.get(`${REQUISITIONS_BASE}/pending-approval`, {
      params: { tenantId, page: query.page ?? 1, size: query.size ?? 20 },
    })) as unknown as ApiEnvelope<NormalizedPage<RequisitionDTO>>;
    return { ...resp, data: normalizePurchasePage(resp) };
  },

  /** 审批中心：「我提交」。 */
  listMyRequisitions: async (
    query: PageQuery,
    tenantId: number,
  ): Promise<ApiEnvelope<NormalizedPage<RequisitionDTO>>> => {
    const resp = (await apiClient.get(`${REQUISITIONS_BASE}/mine`, {
      params: {
        tenantId,
        page: query.page ?? 1,
        size: query.size ?? 20,
        status: query.status,
      },
    })) as unknown as ApiEnvelope<NormalizedPage<RequisitionDTO>>;
    return { ...resp, data: normalizePurchasePage(resp) };
  },

  /** 审批中心：「我处理」。 */
  listHandledRequisitions: async (
    query: PageQuery,
    tenantId: number,
  ): Promise<ApiEnvelope<NormalizedPage<RequisitionDTO>>> => {
    const resp = (await apiClient.get(`${REQUISITIONS_BASE}/handled-by-me`, {
      params: { tenantId, page: query.page ?? 1, size: query.size ?? 20 },
    })) as unknown as ApiEnvelope<NormalizedPage<RequisitionDTO>>;
    return { ...resp, data: normalizePurchasePage(resp) };
  },

  getRequisition: (no: string, tenantId: number): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.get(`${REQUISITIONS_BASE}/${encodeURIComponent(no)}`, { params: { tenantId } }),

  getRequisitionLines: (
    no: string,
    tenantId: number,
  ): Promise<ApiEnvelope<RequisitionLineDTO[]>> =>
    apiClient.get(`${REQUISITIONS_BASE}/${encodeURIComponent(no)}/lines`, {
      params: { tenantId },
    }),

  submitRequisition: (no: string, tenantId: number): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.post(`${REQUISITIONS_BASE}/${encodeURIComponent(no)}/submit`, null, {
      params: { tenantId },
    }),

  approveRequisition: (no: string, tenantId: number): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.post(`${REQUISITIONS_BASE}/${encodeURIComponent(no)}/approve`, null, {
      params: { tenantId },
    }),

  /** 取消请购：必须申请人本人确认并填写原因。 */
  cancelRequisition: (
    no: string,
    cmd: { tenantId: number; reason: string; requesterConfirmed: boolean },
  ): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.post(`${REQUISITIONS_BASE}/${encodeURIComponent(no)}/cancel`, cmd),

  /** 拆分需求：切出未转单数量为一张新 PR（关联原 PR）。 */
  splitRequisitionLine: (
    no: string,
    cmd: { tenantId: number; lineNo: number; quantity: string },
  ): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.post(`${REQUISITIONS_BASE}/${encodeURIComponent(no)}/split-line`, cmd),

  /** 转移采购员：终态不可转移。 */
  transferRequisition: (
    no: string,
    cmd: { tenantId: number; newBuyerId: number },
  ): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.post(`${REQUISITIONS_BASE}/${encodeURIComponent(no)}/transfer`, cmd),

  /** 改采购类别：终态不可改。 */
  changeRequisitionCategory: (
    no: string,
    cmd: { tenantId: number; categoryId: string },
  ): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.post(`${REQUISITIONS_BASE}/${encodeURIComponent(no)}/category`, cmd),

  /** 主管批量转单：离职/转岗时把原采购员名下未终结需求整体转给接手人，返回转移条数。 */
  bulkTransferRequisitions: (cmd: {
    tenantId: number;
    fromBuyerId: number;
    toBuyerId: number;
  }): Promise<ApiEnvelope<number>> => apiClient.post(`${REQUISITIONS_BASE}/bulk-transfer`, cmd),

  convertRequisition: (
    no: string,
    cmd: { tenantId: number; vendorPartyId: string; legalEntityId: number },
  ): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.post(`${REQUISITIONS_BASE}/${encodeURIComponent(no)}/convert`, cmd),

  /** PR → 寻源：审批通过后一键生成寻源项目与 RFx。 */
  startSourcingFromPr: (
    prNo: string,
    cmd: {
      tenantId: number;
      categoryId: string;
      ownerId: string;
      strategy?: string;
      rfxNo?: string;
      rfxType?: string;
    },
  ): Promise<ApiEnvelope<{ projectNo?: string; rfxNo?: string; projectId?: number }>> =>
    apiClient.post(
      `/api/v1/procurement/flow/requisitions/${encodeURIComponent(prNo)}/sourcing-projects`,
      cmd,
    ),

  createPoFromContract: (cmd: {
    tenantId: number;
    orgId: number;
    contractNo: string;
    legalEntityId?: number;
    lines: Array<{ itemId: string; itemName?: string; quantity: string; unit?: string }>;
  }): Promise<ApiEnvelope<PurchaseOrderDTO>> =>
    apiClient.post('/api/v1/procurement/flow/purchase-orders/from-contract', cmd),

  getPurchaseOrderLines: (
    no: string,
    tenantId: number,
  ): Promise<ApiEnvelope<Array<Record<string, unknown>>>> =>
    apiClient.get(`${PURCHASE_ORDERS_BASE}/${encodeURIComponent(no)}/lines`, {
      params: { tenantId },
    }),

  closePurchaseOrder: (no: string, tenantId: number): Promise<ApiEnvelope<PurchaseOrderDTO>> =>
    apiClient.post(`${PURCHASE_ORDERS_BASE}/${encodeURIComponent(no)}/close`, null, {
      params: { tenantId },
    }),

  createPurchaseOrder: (cmd: CreatePurchaseOrderPayload): Promise<ApiEnvelope<PurchaseOrderDTO>> =>
    apiClient.post(PURCHASE_ORDERS_BASE, cmd),

  submitPurchaseOrder: (no: string, tenantId: number): Promise<ApiEnvelope<PurchaseOrderDTO>> =>
    apiClient.post(`${PURCHASE_ORDERS_BASE}/${encodeURIComponent(no)}/submit`, null, {
      params: { tenantId },
    }),

  /** 审批通过：SUBMITTED → APPROVED；审批人由后端登录态裁决。 */
  approvePurchaseOrder: (no: string, tenantId: number): Promise<ApiEnvelope<PurchaseOrderDTO>> =>
    apiClient.post(`${PURCHASE_ORDERS_BASE}/${encodeURIComponent(no)}/approve`, null, {
      params: { tenantId },
    }),

  /** 整单改单：金额只能下调、不超过原始金额；reason 为改单审批依据（后端必填）。 */
  amendPurchaseOrder: (
    no: string,
    cmd: {
      tenantId: number;
      taxCodeVersion?: string;
      declaredAmount?: string;
      reason: string;
      lines: Array<{
        itemId: string;
        itemName?: string;
        quantity: string;
        unit?: string;
        netPrice: string;
        taxRate: string;
      }>;
    },
  ): Promise<ApiEnvelope<PurchaseOrderDTO>> =>
    apiClient.post(`/api/v1/procurement/flow/purchase-orders/${encodeURIComponent(no)}/amend`, cmd),

  /** 改单留痕：按 amendment_no 升序返回每次改单的前后金额、行数与改单人。 */
  listPurchaseOrderAmendments: (
    no: string,
    tenantId: number,
  ): Promise<ApiEnvelope<Array<Record<string, unknown>>>> =>
    apiClient.get(`${PURCHASE_ORDERS_BASE}/${encodeURIComponent(no)}/amendments`, {
      params: { tenantId },
    }),

  /** 取消订单并由编排层释放合同额度（仅未收货订单）。 */
  cancelPurchaseOrder: (no: string, tenantId: number): Promise<ApiEnvelope<PurchaseOrderDTO>> =>
    apiClient.post(`/api/v1/procurement/flow/purchase-orders/${encodeURIComponent(no)}/cancel`, null, {
      params: { tenantId },
    }),

  sendPurchaseOrder: (no: string, tenantId: number): Promise<ApiEnvelope<PurchaseOrderDTO>> =>
    apiClient.post(`${PURCHASE_ORDERS_BASE}/${encodeURIComponent(no)}/send`, null, {
      params: { tenantId },
    }),

  getPurchaseOrder: (no: string, tenantId: number): Promise<ApiEnvelope<PurchaseOrderDTO>> =>
    apiClient.get(`${PURCHASE_ORDERS_BASE}/${encodeURIComponent(no)}`, {
      params: { tenantId },
    }),

  listPurchaseOrders: async (
    query: PageQuery,
    tenantId: number,
  ): Promise<ApiEnvelope<NormalizedPage<PurchaseOrderDTO>>> => {
    const resp = (await apiClient.get(PURCHASE_ORDERS_BASE, {
      params: {
        tenantId,
        page: query.page ?? 1,
        size: query.size ?? 10,
        status: query.status,
      },
    })) as unknown as ApiEnvelope<NormalizedPage<PurchaseOrderDTO>>;
    return { ...resp, data: normalizePurchasePage(resp) };
  },

  /** 可购目录：后端只返回启用且当前在有效期内的目录项。 */
  listCatalogItems: async (
    query: PageQuery,
    tenantId: number,
  ): Promise<ApiEnvelope<NormalizedPage<CatalogItemDTO>>> => {
    const resp = (await apiClient.get(`${CATALOG_BASE}/items`, {
      params: {
        tenantId,
        catalogId: query.catalogId,
        categoryId: query.categoryId,
        keyword: query.keyword,
        page: query.page ?? 1,
        size: query.size ?? 20,
      },
    })) as unknown as ApiEnvelope<NormalizedPage<CatalogItemDTO>>;
    return { ...resp, data: normalizePurchasePage(resp) };
  },

  /** 目录化自助请购：价格由后端按目录价注入，前端不提交价格。 */
  createCatalogRequisition: (
    cmd: CreateCatalogRequisitionPayload,
  ): Promise<ApiEnvelope<RequisitionDTO>> => apiClient.post(`${CATALOG_BASE}/requisitions`, cmd),

  /** 多方式合并提交：目录项 + 套餐 + 人工行合并为一张 PR，目录价仍由服务端注入。 */
  createMergedRequisition: (
    cmd: CreateMergedRequisitionPayload,
  ): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.post(`${CATALOG_BASE}/merged-requisitions`, cmd),

  /** 可购场景套餐：后端只返回启用且当前在有效期内的套餐。 */
  listCatalogBundles: async (
    query: PageQuery,
    tenantId: number,
  ): Promise<ApiEnvelope<NormalizedPage<CatalogBundleDTO>>> => {
    const resp = (await apiClient.get(`${CATALOG_BASE}/bundles`, {
      params: {
        tenantId,
        categoryId: query.categoryId,
        keyword: query.keyword,
        page: query.page ?? 1,
        size: query.size ?? 20,
      },
    })) as unknown as ApiEnvelope<NormalizedPage<CatalogBundleDTO>>;
    return { ...resp, data: normalizePurchasePage(resp) };
  },

  /** 场景套餐请购：按套数展开，价格由后端按各目录项目录价注入。 */
  createCatalogBundleRequisition: (
    cmd: CreateCatalogBundleRequisitionPayload,
  ): Promise<ApiEnvelope<RequisitionDTO>> =>
    apiClient.post(`${CATALOG_BASE}/bundles/requisitions`, cmd),
};
