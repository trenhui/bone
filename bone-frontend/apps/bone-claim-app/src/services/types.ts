/**
 * synapClaim 前端共享类型定义（从 claimApi.ts 拆分而来）。
 *
 * 把 9 个 domain service 文件共同依赖的类型集中到一处，避免循环依赖；
 * 每个 service 文件只放 API 调用函数 + 自身特有的局部类型。
 */

import type { ApiResponse } from '@bone/shared-types';

/** 费用类别（与后端 ItemCategory 枚举对齐）。 */
export type ItemCategory = 'DRUG' | 'SERVICE' | 'EXAM' | 'MATERIAL';

/** 案件状态（后端 ClaimStatus 枚举 name；DB 持久化口径）。 */
export type ClaimStatusName =
  | 'DRAFT'
  | 'ACCEPTED'
  | 'PENDING_PRE_EXAM'
  | 'PRE_EXAMINING'
  | 'AUTO_PRE_EXAMINING'
  | 'PRE_EXAMINED'
  | 'EVIDENCE_SUBMITTING'
  | 'PENDING_ADJUST'
  | 'ADJUSTING'
  | 'ADJUSTED'
  | 'REVIEWING'
  | 'CLOSED_REJECTED'
  | 'FINISHED'
  | 'APPEALING';

/** 人工审核决策（后端 Decision 字段）。 */
export type Decision = 'APPROVED' | 'REJECTED' | 'REQUEST_MORE_EVIDENCE';

/** 理赔申请请求（员工端提交）。 */
export interface ClaimItemReq {
  itemName: string;
  itemCode?: string;
  category?: ItemCategory;
  /** 费用类别编码（t_ref_fee_category.fee_code）；空 = 未分类，理算按责任主比例并落诊断提示。 */
  feeCode?: string;
  quantity?: number;
  unitPrice?: number;
  amount: number;
}

export interface SubmitClaimReq {
  /**
   * 平台保单号（t_claim_policy.policy_no）。
   *
   * 与 insurerPolicyNo 二者**至少填一个**（都为空后端返回 400 SC_CLAIM_POLICY_KEY_REQUIRED）。
   * 两者都填时以本字段为准，保司号作为交叉校验——两号指向不同保单会被拒收（422 SC_CLAIM_POLICY_NUMBER_CONFLICT）。
   */
  policyNo?: string;
  /**
   * 保司侧保单号（t_claim_policy.insurer_policy_no，§16-2）。
   *
   * 用于只拿得到保司自己保单号的场景（保司来单/团险成员卡面）。该号不唯一：命中多张可用保单且
   * 无法按被保人收敛时，后端返回 422 SC_CLAIM_POLICY_AMBIGUOUS，需改传平台保单号。
   */
  insurerPolicyNo?: string;
  planId: string;
  /** 旧渠道兼容字段；新端不传，服务端按已验签登录主体派生。 */
  insuredIdHash?: string;
  claimType?: string;
  invoiceCode?: string;
  invoiceNo?: string;
  /**
   * PIPL 单独同意记录号（后端 consent_record_id，选填）。
   *
   * 医疗数据属敏感个人信息，PIPL 第 29 条要求单独同意。选填而非必填：存量渠道与旁路同步尚无此字段，
   * 一刀切必填会让存量报案全线被拒；留痕一旦登记则不可改写（后端强约束）。
   */
  consentRecordId?: string;
  outInsureTime: string;
  batchNo?: string;
  items: ClaimItemReq[];
}

export interface ClaimCaseResp {
  claimId: string;
  claimNo: string;
  /**
   * 所属报案号（RP 前缀）。
   *
   * 报案与赔案是 1:0..N：一次事故告知（报案）可产生多笔赔付（赔案）。两个号都返回，
   * 是因为「报案号」与「赔案号」是不同命名空间的检索键，客服/对账分别用它们查不同的东西，
   * 前端拿一个去充另一个会让用户按报案号查不到自己的案子。
   */
  reportNo: string;
  /** 对外两值投影：PENDING_EVIDENCE / REVIEWING（终态为 null） */
  status: string;
}

/** 同案赔案摘要（报案详情里的清单行）。 */
export interface ClaimReportCaseBrief {
  claimId: string;
  claimNo: string;
  /** 领域状态枚举名（ClaimStatus）。 */
  status: string;
  /** 对外两值投影（PENDING_EVIDENCE / REVIEWING，终态 null）。 */
  externalStatus: string | null;
  stage: string;
  claimAmount: number | null;
  approvedAmount: number | null;
  createdAt: string;
}

/**
 * 报案详情（一次事故告知 + 其下的全部赔案）。
 *
 * <p>`allCasesFinished` / `caseCount` 是后端**派生**的，不落库：报案状态只表达「能否再追加」，
 * 赔付进度由赔案聚合算出来。前端不要自己再按 cases 重算一遍——两处算必然漂移。
 */
export interface ClaimReportDetail {
  reportNo: string;
  policyNo: string;
  planId: string;
  claimType: string;
  outInsureTime: string;
  /** REPORTED（可追加）/ CLOSED（已关闭，不再受理新赔案）。 */
  status: string;
  createdAt: string;
  caseCount: number;
  allCasesFinished: boolean;
  cases: ClaimReportCaseBrief[];
}

/**
 * 追加赔案请求。
 *
 * <p><b>刻意不含保单维度字段</b>（policyNo / insurerPolicyNo / planId / insuredIdHash / outInsureTime）：
 * 这些是事故维度上下文，一律从报案继承。后端用 `@JsonAnySetter` 捕获未知字段，命中这些键名直接 400
 * （`SC_CLAIM_REPORT_CONTEXT_MISMATCH`）——所以这里也不能声明它们，否则「传了就被拒」变成「传了能过」。
 */
export interface AppendCaseReq {
  /** 险种（空 = 继承报案的事故险种）。 */
  claimType?: string;
  invoiceCode?: string;
  invoiceNo?: string;
  /** 开票日期（yyyy-MM-dd）；「次」分组维度之一。 */
  invoiceDate?: string;
  hospitalCode?: string;
  diagnosisCode?: string;
  batchNo?: string;
  consentRecordId?: string;
  insurerCode?: string;
  items: ClaimItemReq[];
}

export interface ClaimDecisionReq {
  decision: Decision;
  /** 审核人不在请求体里：服务端取自已验签 token（身份若可声明，双人复核就只剩自我声明）。 */
  comment?: string;
  rejectType?: string;
  approvedAmount?: number;
}

/** 案件灵活查询参数（GET /api/v1/claims/query）。 */
export interface ClaimQueryParams {
  keyword?: string;
  claimId?: string;
  claimNo?: string;
  reportNo?: string;
  policyNo?: string;
  statuses?: ClaimStatusName[];
  taskStatus?: string;
  stage?: string;
  sourceChannel?: string;
  sourceSystem?: string;
  assigneeId?: string;
  hangUpStatus?: number;
  createdFrom?: string;
  createdTo?: string;
  amountMin?: number;
  amountMax?: number;
  page?: number;
  size?: number;
}

/** 赔案头（工作台列表行）。 */
export interface ClaimHeadProjection {
  claimId: string;
  claimNo: string;
  policyNo: string;
  planId: string;
  insuredIdHash: string;
  claimType: string;
  status: ClaimStatusName;
  stage?: string;
  externalStatus: string;
  hangUpStatus: number;
  sourceChannel: string;
  claimAmount: number;
  approvedAmount: number | null;
  firstReviewerId: string;
  createdAt: string;
}

/** 赔案 + 明细扁平投影（后端每明细一行，无明细时明细列为 null）。 */
export interface ClaimWithItemsProjection {
  claimId: string;
  claimNo: string;
  /**
   * 所属报案 ID（1:0..N 的 N 侧）。
   *
   * 后端用 LEFT JOIN 取报案号：回填窗口内 report_id 尚未落库的赔案仍要能查出来（整行消失比少一个字段更糟），
   * 所以这两个字段可能是 null / 空串，前端必须按「未知」渲染而不是当 0 处理。
   */
  reportId: string | null;
  /** 所属报案号（RP 前缀）；空表示报案行缺失（数据未回填完），不是「没有报案」。 */
  reportNo: string | null;
  policyNo: string;
  planId: string;
  insuredIdHash: string;
  /**
   * PIPL 单独同意记录号（后端 t_claim_case.consent_record_id）。
   * null = 未登记引用（存量案件/该渠道未接同意流水），不等于未取得同意。
   */
  consentRecordId: string | null;
  /** 同意撤回标记（0 未撤回 / 1 已撤回）。撤回后后端处理类动作一律 422。 */
  consentWithdrawnFlag: number;
  claimType: string;
  status: ClaimStatusName;
  externalStatus: string;
  /**
   * 当前环节责任岗位（后端按 status 从领域枚举派生，不落库）。
   * 缺口表展示「谁负责处理」时消费此字段；后端未返回时前端降级为按阶段推导，不臆造具体处理人。
   * 取值：INTAKE / PRE_EXAM / ADJUST / REVIEW / FUND / COMPLIANCE / NONE。
   */
  currentOwnerRole?: string | null;
  stage: string;
  hangUpStatus: number;
  invoiceCode: string;
  invoiceNo: string;
  outInsureTime: string;
  sourceChannel: string;
  /** 来源系统（如 pk_tpa）；后端实际返回该列，未登记时为空。 */
  sourceSystem?: string;
  claimAmount: number;
  approvedAmount: number | null;
  firstReviewerId: string;
  secondReviewerId: string;
  rejectComment: string;
  rejectType: string;
  planVersion: string;
  createdAt: string;
  /**
   * SLA 物化列（后端 t_claim_case_sla，由定时任务每 20 分钟刷新）。
   * 四列同时为 null = 该案尚未物化 → 读侧显示「未物化」，禁止用创建时间估算。
   */
  slaDueAt?: string | null;
  legalDueAt?: string | null;
  remainingWorkHours?: number | string | null;
  slaRefreshedAt?: string | null;
  itemId: string | null;
  itemName: string | null;
  itemCode: string | null;
  itemCategory: ItemCategory | null;
  itemQuantity: number | null;
  itemUnitPrice: number | null;
  itemAmount: number | null;
  itemValidAmount: number | null;
  /** 费用编码（后端 item_fee_code）。医保/诊疗项目编码，缺值为 null。 */
  itemFeeCode: string | null;
  /** 社保标志（后端 item_social_flag，Y/N）。 */
  itemSocialFlag: string | null;
  /** 医保类型（后端 item_medical_type，如"甲类"）。 */
  itemMedicalType: string | null;
  /** 统筹支付金额（后端 item_pooling_amount）——理算输入事实，只读展示，不参与前端加总。 */
  itemPoolingAmount: number | null;
  /** 自付一（后端 item_self_pay_1，计入免赔）——理算输入事实。 */
  itemSelfPay1: number | null;
  /** 自付二（后端 item_self_pay_2，乙类先行自付）——理算输入事实。 */
  itemSelfPay2: number | null;
  /** 丙类自费（后端 item_self_pay_c）——理算输入事实。 */
  itemSelfPayC: number | null;
  /** 第三方已赔付（后端 item_third_party_paid）——理算输入事实。 */
  itemThirdPartyPaid: number | null;
  /** 不合理费用（后端 item_invalid_amount，初审核减的事实记录，非待扣金额）——只读展示。 */
  itemInvalidAmount: number | null;
  /** 就诊/票据上下文（后端 invoice_date / hospital_code / diagnosis_code / item_department）。 */
  invoiceDate: string | null;
  hospitalCode: string | null;
  diagnosisCode: string | null;
  itemDepartment: string | null;
}

export interface PageResult<T> {
  records: T[];
  // C1（P0）后端全局把 Long 序列化为字符串，分页 total 可能为 string；
  // 与 claimConfigApi 同口径用 string | number 容错，避免 JS 安全整数截断与类型漂移。
  total: string | number;
  page: number;
  size: number;
}

/** 把可能为 string 的分页 total 归一为 number（C1 容错）。 */
export function normalizeTotal(total: string | number | undefined): number {
  if (total == null) return 0;
  const n = typeof total === 'string' ? Number(total) : total;
  return Number.isFinite(n) ? n : 0;
}

/* ===================== 理算 ===================== */

export type AdjustmentLineType = 'INPUT' | 'RULE' | 'OUTPUT';

export interface AdjustmentLine {
  /** 明细行主键（后端 t_adj_calculation_line.id；旧 DTO 未声名，展示层用作稳定 rowKey）。 */
  id?: string;
  lineType: AdjustmentLineType;
  /** 责任 UUID（OUTPUT 行为空）。 */
  liabilityUuid?: string;
  /** 输入快照 JSON（仅 INPUT 行有）。 */
  inputSnapshot?: string;
  /** 六归因成分金额（DDL DECIMAL(12,2)；12,2 在 JS 双精度安全整数范围内无损）。 */
  feeCalculate?: number;
  feeDeduct?: number;
  ratioPayout?: number;
  feeOccupied?: number;
  feePayout?: number;
  feeRemain?: number;
  /** 零赔付归因（受控枚举）。 */
  zeroReason?: string;
  /** 拒赔/零赔付原因码（§8.3 受控字典 01-13 + 20/30/40）。 */
  rejectType?: string;
  /** 逐行公式哈希（复算校验）。 */
  formulaHash?: string;
}

export interface AdjustmentResult {
  calculationId: string;
  totalAmount: number;
  formulaHash: string;
  snapshot: string;
  lines: AdjustmentLine[];
  /** 本次实际消抵的年度免赔额；后端 Settlement须把它累加进责任账 deductible_used。 */
  deductibleApplied?: number | null;
  /** 跨案累计账是否解析到（false = 没读到责任账，Settlement 会 fail-closed 拒绝占额）。 */
  accumulationAvailable?: boolean;
  liabilityUuid?: string;
}

/* ===================== 证据 ===================== */

export type DocType = string;
export type OcrStatus = string;

/** 影像作业台元数据：只来自后端 workbench 键，坏 JSON 时服务端返回空对象。 */
export interface EvidenceWorkbenchView {
  lastDiff?: {
    fields: string[];
    reasonCode: string;
    operatorId: string;
    at: string;
  };
  invoiceBinding?: {
    evidenceId: string;
    invoiceCode: string;
    invoiceNo: string;
    reasonCode: string;
    operatorId: string;
    at: string;
  };
  push?: {
    batchId: string;
    status: string;
    reasonCode: string;
    operatorId: string;
    at: string;
  };
  ocrBatch?: {
    batchId: string;
    status: string;
    reason: string;
    reasonCode: string;
    operatorId: string;
    at: string;
  };
  history?: Array<{ op: string; reasonCode: string; operatorId: string; at: string }>;
}

export interface EvidenceResp {
  id: string;
  claimId: string;
  docType?: string;
  fileRef?: string;
  contentHash?: string;
  ocrStatus?: string;
  ocrConfidence?: number;
  verifyValid?: string;
  locked?: boolean;
  /** 影像清晰度三态（后端 ImageClarity）；缺省视为未标注，锁定 fail-closed 时按非 CLEAR 处理。 */
  clearType?: 'CLEAR' | 'UNCLEAR' | 'INCOMPLETE';
  /** 解析结果原文；增量 diff 只改其中 fields，不整份覆盖。 */
  extractedJson?: string;
  /** 乐观锁版本：diff / 绑定提交时原样回传，过期由后端返回 409。 */
  version?: string;
  workbench?: EvidenceWorkbenchView;
}

/** 增量保存：只提交变化字段，字段码与值都受服务端校验。 */
export interface SaveEvidenceDiffReq {
  expectedVersion: string;
  reasonCode: string;
  changes: Record<string, string>;
}

export interface BindInvoiceReq {
  expectedVersion: string;
  invoiceEvidenceId: string;
  reasonCode: string;
}

export interface BatchEvidenceReq {
  evidenceIds: string[];
  reasonCode: string;
}

export interface BatchOcrReq {
  items: Array<{ evidenceId: string; rawText?: string }>;
  reasonCode: string;
}

export interface EvidenceBatchSummary {
  batchId: string;
  count: number;
  evidenceIds: string[];
}

export interface EvidenceOcrBatchResult {
  batchId: string;
  total: number;
  succeeded: number;
  items: Array<{
    evidenceId: string;
    success: boolean;
    status: string;
    available: boolean;
    reason: string;
  }>;
}

/** 上传时 canvas 提取的影像版式信号（后端 DocTypeClassifier 的内容证据）。 */
export interface DocTypeImageSignals {
  inkRatio?: number;
  inkConcentration?: number;
  tableLineRatio?: number;
  aspectPercent?: number;
}

export interface RegisterEvidenceReq {
  fileRef: string;
  contentHash: string;
  docType?: string;
  verifyValid?: string;
  /** 上传时的原始文件名，仅用于后端自动分类，不落库。 */
  originalName?: string;
  /** true 时按文件名 + 版式信号自动识别；用户显式选择 docType 时忽略此标志。 */
  autoClassify?: boolean;
  /** TPA imageType 元数据，仅作弱证据。 */
  imageType?: string;
  /** canvas 提取的版式信号，能识别 hash 文件名的签名图。 */
  imageSignals?: DocTypeImageSignals;
}

/* ===================== 资金 ===================== */

export type AccountType = 'NO_ACCOUNT' | 'PUBLIC' | 'PERSONAL';

export interface SettlementResult {
  settlementNo: string;
  claimId: string;
  amount: number;
  fundingStage: string;
  attempt: number;
  /** 建单时冻结的收款人快照；历史单/未登记角色为 undefined，页面不得据此推测人选。 */
  payeeRole?: 'PAYEE' | 'BENEFICIARY' | 'INSURED';
  payeeName?: string;
  payeeCollectType?: 'person' | 'company';
  /** 已收敛到尾号的账户，不可能是完整卡号。 */
  payeeAccountMasked?: string;
}

export interface QuotaTxn {
  direction: string;
  txnType: string;
  amount: number;
  beforeAmount: number;
  afterAmount: number;
  bizDate?: string;
  idempotencyKey: string;
  occurredAt?: string;
}

/**
 * A5 额度账户快照（三值：initial/claimed/frozen）+ 流水。
 *
 * 渲染前必须先看 opened：账户按 (被保人, 保单, 计划, 年度, 维度) 开户，
 * "这个案子还没有额度账户"是合法状态（年度口径切换、开户未跑、报案数据缺行键）。
 */
export interface QuotaSummary {
  quotaYear: number | null;
  quotaYearBasis: string;
  opened: boolean;
  initial: number;
  claimed: number;
  frozen: number;
  deductibleUsed: number;
  capUsed: number;
  available: number;
  capReached: boolean;
  transactions: QuotaTxn[];
}

/* ===================== 决策执行（轨迹回放） ===================== */

/** 自动通过 + 建结算单的结果（12→50 且资金链有单）。 */
export interface AutoApprovalOutcome {
  applied: boolean;
  /** APPLIED / AUTO_APPROVE_DISABLED / CAP_EXCEEDED / ALREADY_SETTLED / NOT_AUTO_APPROVE:<结论> */
  reason: string;
  settlementNo?: string;
  amount?: number;
}

/** 异步决策受理结果：jobId 就是执行行 traceId，终态通过 execution 轮询。 */
export interface DecisionAsyncAccepted {
  jobId: string;
  claimId: string;
  status: 'RUNNING';
}

export interface DecisionTraceNode {
  traceId: string;
  claimId: string;
  executionId: string;
  nodeSeq: number;
  nodeType: string;
  nodeName: string;
  inputSummary: string;
  output?: string;
  actionResult: string;
  durationMs: number;
}

export interface DecisionExecutionSummary {
  traceId: string;
  decisionResult: string;
  decisionTier: string;
  status: string;
  /** APPLIED / AUTO_APPROVE_DISABLED / CAP_EXCEEDED / ALREADY_SETTLED / NOT_AUTO_APPROVE:<结论> / null */
  consumptionReason?: string | null;
  consumedAt?: string | null;
  finishedAt?: string | null;
  /** 0-1；null/undefined=后端未提供，前端不得估算。 */
  aiConfidence?: number | string | null;
  /** MODEL/STUB/FALLBACK/UNKNOWN。 */
  confidenceSource?: string | null;
  /** 分诊受控原因码，如 RISK_HIT / AI_CONFIDENCE_LOW。 */
  triageReason?: string | null;
}

/* ===================== 申诉 ===================== */

export type AppealReviewResult = 'UPHELD' | 'REOPEN';

export interface AppealResult {
  appealNo: string;
  claimId: string;
  originalStatus: string;
  status: string;
  reviewResult?: string;
}

export type HangUpType = 'EVIDENCE' | 'INVESTIGATION' | 'TIMEOUT' | 'FRAUD';

/* ===================== 后督抽检 ===================== */

export type InspectionDimension = 'AMOUNT' | 'DOCUMENT' | 'MEDICAL' | 'PROCESS';
export type InspectionResult = 'PASS' | 'DIFF';
export type InspectionDiffType =
  | 'ADJUST_MISMATCH'
  | 'RULE_MISS'
  | 'AI_MISJUDGE'
  | 'QUOTA_ABNORMAL'
  | 'NONE';
export type InspectionAction = 'RECALCULATE' | 'REVIEW' | 'REFUND' | 'CLOSE' | 'NONE';

export interface InspectionView {
  inspectionNo: string;
  claimId: string;
  claimNo: string;
  dimension: InspectionDimension;
  sampleStratum: string;
  inspectType: 'AUTO' | 'MANUAL';
  status: 'PENDING' | 'IN_PROGRESS' | 'CONCLUDED';
  inspectorId: string;
  result: '' | InspectionResult;
  diffType: InspectionDiffType;
  diffDetail?: string | null;
  actionTaken: InspectionAction;
  targetStatus: string;
}

export interface ConcludeInspectionReq {
  result: InspectionResult;
  diffType?: InspectionDiffType;
  diffDetail?: Record<string, string>;
  action?: InspectionAction;
  targetStatus?: string;
}

/* ===================== 文件服务 ===================== */

export interface FileObjectResp {
  objectName: string;
  originalName: string;
  bucket: string;
  contentType: string;
  size: number;
  tenantId: string;
}

/* ===================== 工作台任务中心 ===================== */

export type ReviewTaskStatus = 'WAITING' | 'ASSIGNED' | 'PROCESSING' | 'DONE';

export interface ReviewTaskDecisionReq {
  decision: 'APPROVED' | 'REJECTED' | 'REQUEST_MORE_EVIDENCE';
  comment?: string;
  /** 拒赔结构化五要素（R-MAN-03）。 */
  rejection?: {
    factFindings?: string;
    clauseBasis?: string;
    evidenceRefs?: string[];
    appealChannel?: string;
    legalDeadline?: string;
  };
  /** 内部扩展：受控拒赔原因码（REJECTED 必填）。 */
  rejectType?: string;
  approvedAmount?: number;
}

/**
 * 把 ApiResponse 的泛型传递到底：服务层直接返回 ApiResponse<T>，
 * 业务组件解包后拿到 T，类型链路不断。
 */
export type ApiResult<T> = ApiResponse<T>;

/** 审核疲劳评估：只读 soft prompt，不阻断人工终审。 */
export interface ReviewFatigueConfig {
  maxPerShift: number;
  restPromptMinutes: number;
  shiftEndExclusionMinutes: number;
  sensitiveAmountYuan: number;
  rejected: Record<string, string>;
}

export interface ReviewFatigueEvaluation {
  overloaded: boolean;
  restPrompt: boolean;
  sensitiveEligible: boolean;
  config: ReviewFatigueConfig;
}

/** 抽检比例上屏（批 4 任务 4.1）：当前生效比例 + 未生效配置说明。 */
export interface SamplingConfig {
  samplingRatePercent: number;
  rejected: Record<string, string>;
}

/** 单个赔案的保司推送状态（Outbox 只读视图）。 */
export interface InsurerPushStatus {
  outboxId: string;
  claimId: string;
  claimNo: string;
  status: string;
  payload: string;
  retryCount: number | null;
  createdAt: string | null;
}

/** 异常件：保司推送失败件。失败原因未落库时后端返回明确提示，前端不得编造。 */
export interface InsurerPushFailure {
  outboxId: string;
  claimId: string;
  claimNo: string;
  status: string;
  retryCount: number | null;
  createdAt: string | null;
  updatedAt: string | null;
  insurerName: string;
  lastError: string;
  returnedAt: string;
}

/** 材料解析端点返回值（parse / parse-image 共用）。 */
export interface EvidenceParseOutcome {
  status: string;
  available: boolean;
  complete: boolean;
  minConfidence: number | null;
  fieldCount: number;
  reason: string;
}

/** 发票验真端点返回值；UNVERIFIABLE 是「无法判定」，不是通过。 */
export interface InvoiceVerificationResult {
  available: boolean;
  verifyValid: 'PASS' | 'FAIL' | 'UNVERIFIABLE' | 'UNKNOWN' | string;
  reason: string;
  channel: string;
}

/* ===================== 案件干系人（出险人 / 领款人 / 受益人） ===================== */

/**
 * 案件干系人（`GET /api/v1/claims/{id}/stakeholders`）。
 *
 * <p>一张赔案可以有多个领款人和多个受益人，故这里是数组而不是案件头上的单值字段。
 * `name` 是审核核对用的明文姓名（与身份证/银行卡影像逐字比对），证件号与账号已由服务端掩码——
 * 页面不得自行拼凑完整证件号。
 */
export interface ClaimStakeholder {
  /** INSURED / PAYEE / BENEFICIARY / APPLICANT / REPORTER */
  role: string;
  /** 服务端翻译的角色名（出险人 / 领款人 / 受益人 …），前端不另维护映射 */
  roleLabel: string;
  name: string;
  idNoMasked: string | null;
  phoneMasked: string | null;
  relation: string;
  /** person / company；非领款人为空 */
  collectType: string;
  /** 开户行 + 尾号，不含完整卡号 */
  accountMasked: string;
  /** 干系人行ID（补录扩展信息用；实名不可改） */
  stakeholderId: string;
  /** 乐观锁版本（后端 Long 全局序列化为 string，只透传不运算） */
  version: string;
  /** 与出险人关系（归一中文；空=未登记，回落单列 relation） */
  relationToInsured: string;
  /** 与主被保人/申请人关系 */
  relationToApplicant: string;
  /** 与受益人关系 */
  relationToBeneficiary: string;
  /** 受益份额百分比文本（如 "30.00%"；空=未登记）；只记录合同权利，不参与分账 */
  benefitPercentage: string;
  /** 关联受益行ID（同案另一受益人） */
  relatedBenefitId: string | null;
  /** 主体类型（person/company；空=未登记） */
  businessType: string;
  /** 企业名称（对公登记时） */
  businessName: string;
  /** 法定代表人（公开工商登记信息） */
  businessLegalPerson: string;
}

/** 干系人扩展信息补录请求；实名/角色/账户不在此端点修改。 */
export interface StakeholderProfileReq {
  relationToInsured?: string;
  relationToApplicant?: string;
  relationToBeneficiary?: string;
  /** 0..100，两位小数；null=未登记 */
  benefitPercentage?: number | null;
  relatedBenefitId?: string | null;
  /** person / company */
  businessType?: string;
  businessName?: string;
  businessLicenseNo?: string;
  businessLegalPerson?: string;
}

/** 缺口处置结论：DEFERRED=稍后，DONE=已处理。 */
export type GapDispositionKind = 'DEFERRED' | 'DONE';

/** 缺口处置的当前状态（每个 gapKey 一条最新记录）。 */
export interface GapDisposition {
  gapKey: string;
  gapSource: string;
  disposition: GapDispositionKind;
  handlerId: string;
  handlerRole: string | null;
  note: string | null;
  handledAt: string;
  /** 记录ID（乐观锁版本），后端 Long 序列化为 string */
  version: string;
}

/** 缺口处置请求。 */
export interface GapDispositionReq {
  gapKey: string;
  gapSource: string;
  disposition: GapDispositionKind;
  note?: string;
  expectedVersion?: string | null;
}

/** 案件当前生效任务的归属摘要；无生效任务时 data 为 null。 */
export interface TaskSummary {
  taskId: string;
  taskNo: string;
  taskType: string;
  status: string;
  assigneeId: string | null;
  assigneeType: string | null;
  pooled: boolean;
  assignedAt: string | null;
}
