/** 采购交易前端类型（白名单投影，不含供应商 PII）。 */

export interface PurchaseOrderDTO {
  id?: string;
  poNo?: string;
  tenantId?: string;
  orgId?: string;
  vendorPartyId?: string;
  legalEntityId?: string;
  prNo?: string;
  contractNo?: string;
  sourceType?: string;
  status?: string;
  poAmount?: string;
  originalAmount?: string;
  receivedAmount?: string;
  currency?: string;
  taxAmount?: string;
  version?: number;
}

export interface RequisitionDTO {
  id?: string;
  prNo?: string;
  tenantId?: string;
  orgId?: string;
  requesterId?: string;
  purpose?: string;
  assetFlag?: boolean;
  deliveryAddress?: string;
  status?: string;
  totalAmount?: string;
  currency?: string;
  version?: number;
}

export interface RequisitionLineDTO {
  id?: string;
  lineNo?: number;
  itemId?: string;
  itemName?: string;
  quantity?: string;
  unit?: string;
  netPrice?: string;
  taxRate?: string;
  lineAmount?: string;
  currency?: string;
}

export interface CreateRequisitionPayload {
  tenantId: number;
  orgId: number;
  /** 法人实体：目录来源审批后自动下单必需；为空则保持已审批转人工下单。 */
  legalEntityId?: number;
  requesterId: number;
  purpose?: string;
  assetFlag?: boolean;
  deliveryAddress?: string;
  /** 资产类必填：资产管理员/收货人。 */
  assetReceiverId?: number;
  /** 补提关联的原请购单号（后端校验必须存在）。 */
  originalPrNo?: string;
  /** 验收标准（收货核对依据）。 */
  acceptanceCriteria?: string;
  currency: string;
  budgetRef?: string;
  declaredAmount?: string;
  /** 请购类型：STANDARD（默认）/ PROJECT（须填 projectRef）/ MANUAL。 */
  requisitionType?: 'STANDARD' | 'PROJECT' | 'MANUAL';
  /** 项目编号：PROJECT 类型必填。 */
  projectRef?: string;
  lines: Array<{
    itemId: string;
    itemName?: string;
    /** 采购品类（品类归集/寻源分组/跨品类认证）。 */
    categoryId?: string;
    quantity: string;
    unit?: string;
    netPrice: string;
    taxRate: string;
  }>;
}

/** 多方式合并请购：目录项 + 套餐 + 人工行合并一张 PR；目录/套餐行不传价格。 */
export interface CreateMergedRequisitionPayload {
  tenantId: number;
  orgId: number;
  /** 法人实体：目录/套餐行审批后自动下单必需。 */
  legalEntityId?: number;
  requesterId: number;
  purpose?: string;
  assetFlag?: boolean;
  deliveryAddress?: string;
  assetReceiverId?: number;
  originalPrNo?: string;
  acceptanceCriteria?: string;
  currency?: string;
  budgetRef?: string;
  catalogLines?: Array<{ catalogId: string; itemId: string; quantity: string }>;
  bundles?: Array<{ bundleId: string; quantity: string }>;
  manualLines?: Array<{
    itemId: string;
    itemName?: string;
    categoryId?: string;
    quantity: string;
    unit?: string;
    netPrice: string;
    taxRate: string;
  }>;
}

export interface PageQuery {
  page?: number;
  size?: number;
  status?: string;
  catalogId?: string;
  categoryId?: string;
  keyword?: string;
}

export interface NormalizedPage<T> {
  records: T[];
  total: number;
  page: number;
  size: number;
}

export interface ApiEnvelope<T> {
  success?: boolean;
  code?: number;
  message?: string;
  data?: T;
}

export interface CreatePurchaseOrderPayload {
  tenantId: number;
  orgId: number;
  vendorPartyId: string;
  legalEntityId: number;
  declaredAmount?: string;
  taxCodeVersion?: string;
  budgetRef?: string;
  lines: Array<{
    itemId: string;
    itemName?: string;
    quantity: string;
    unit?: string;
    netPrice: string;
    taxRate: string;
  }>;
}

/** 目录化自助采购项（目录价由服务端维护，前端只读展示）。 */
export interface CatalogItemDTO {
  id?: string;
  catalogId?: string;
  itemId?: string;
  itemName?: string;
  unit?: string;
  unitPrice?: string;
  currency?: string;
  vendorPartyId?: string;
  contractNo?: string;
  categoryId?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  active?: boolean;
}

/** 自助请购只提交目录项与数量，不传价格。 */
export interface CreateCatalogRequisitionPayload {
  tenantId: number;
  orgId: number;
  /** 法人实体：审批后自动下单必需。 */
  legalEntityId?: number;
  requesterId: number;
  purpose?: string;
  assetFlag?: boolean;
  deliveryAddress?: string;
  /** 资产类必填：资产管理员/收货人。 */
  assetReceiverId?: number;
  currency?: string;
  budgetRef?: string;
  lines: Array<{ catalogId: string; itemId: string; quantity: string }>;
}

/** 场景套餐（只打包目录项与每套数量，价格仍取目录价）。 */
export interface CatalogBundleDTO {
  id?: string;
  bundleId?: string;
  bundleName?: string;
  categoryId?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  active?: boolean;
}

/** 场景套餐请购：只提交套数与组织信息，不传价格。 */
export interface CreateCatalogBundleRequisitionPayload {
  tenantId: number;
  orgId: number;
  /** 法人实体：审批后自动下单必需。 */
  legalEntityId?: number;
  requesterId: number;
  purpose?: string;
  assetFlag?: boolean;
  deliveryAddress?: string;
  /** 资产类必填：资产管理员/收货人。 */
  assetReceiverId?: number;
  currency?: string;
  budgetRef?: string;
  bundleId: string;
  quantity: string;
}
