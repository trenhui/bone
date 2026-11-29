import { createApiClient } from '@bone/shared-services';
import type { ApiResponse } from '@bone/shared-types';
import { normalizeTotal } from '@bone/shared-utils';

/**
 * 保单 / 计划 / 险种 / 额度配置 API（后端 `synap-claim`，`/api/v1/claim-config/**`）。
 *
 * <p><b>为什么独立于 `claimApi.ts`</b>：后者是**理赔作业面**（报案、核赔、结算），
 * 本文件是**运营配置面**（保单规则、计划、额度）。两者的权限码、变更节奏、失败影响都不同
 * （作业面错一次影响一件赔案，配置面错一次影响所有未来赔案），混在一个文件里会让
 * "谁能改规则"与"谁能处理赔案"两件事看不出边界。
 *
 * <p><b>ID 一律 string</b>：后端 `Long` 全局序列化为 JSON 字符串（雪花 ID 18~19 位超出
 * JS Number 上限 2^53，按 number 声明会**静默截断末位**，回传后端即 404 且无任何 JS 报错）。
 */

const client = createApiClient('/api/v1/claim-config');

/** 规则开关三态。 */
export type PolicyConfigStatus = 'INACTIVE' | 'ACTIVE' | 'PAUSE';

/** 计划/险种状态。 */
export type ConfigStatus = 'DRAFT' | 'ACTIVE' | 'RETIRED';

/** 责任形式。 */
export type LiabilityType = 'REIMBURSEMENT' | 'FIXED_AMOUNT' | 'ALLOWANCE';

/** 额度变更类型（保全记录）。 */
export type QuotaChangeType = 'INIT' | 'ADJUST' | 'REMOVE' | 'RESTORE';

/** 额度维度。 */
export type QuotaType = 'PERSONAL' | 'LIABILITY_CAP' | 'LIABILITY_PERSONAL';

/** 作业开关：NEED 需生成 / NOT_NEED 无需生成。 */
export type DocFlag = 'NEED' | 'NOT_NEED';

/**
 * 决策图流程配置视图（后端 `GET/PUT /api/v1/claim-config/flows/decision-graph`）。
 *
 * <p>仅暴露 `skipNodes` 一个可写维度；`flowKey` / `configVersion` / `version` 只读。
 * `version` 是后端 `@Version` 乐观锁号（Long 全局序列化为字符串），只透传展示，不做数值运算。
 */
export interface DecisionFlowConfigView {
  flowKey: string;
  configVersion: number;
  skipNodes: string[];
  version?: string | null;
}

export interface PolicyView {
  policyNo: string;
  policyName: string;
  insurerName: string;
  branchName: string;
  insureName: string;
  bizIdentityCode: string;
  productType: string;
  /** 保单类型：GROUP 团体 / INDIVIDUAL 个人（历史数据可能为空，展示时按团体处理）。 */
  policyType: string;
  effectiveStart: string;
  effectiveEnd: string;
  waitingPeriod: number;
  policyVersion: string;
  /** 被保人清单（假名化 ID 的 JSON 数组字符串；不含明文证件）。 */
  insuredSnapshot: string;
  /** 保司侧保单号（§16-2 双保单号：policyNo 为平台号，本字段为保司自己的号；可能为空）。 */
  insurerPolicyNo?: string;
  configStatus: PolicyConfigStatus;
  /** 理赔申请书作业开关：NEED 需生成 / NOT_NEED 无需生成。 */
  docClaimApply: DocFlag;
  /** 理赔通知单作业开关：NEED 需生成 / NOT_NEED 无需生成。 */
  docClaimNotice: DocFlag;
  stale: boolean;
  createdAt: string;
  updatedAt: string;
  /**
   * 乐观锁版本号（编辑提交时原样带回，用于并发冲突检测）。
   *
   * <p><b>类型是 string 而非 number</b>：后端版本号是 {@code Long}，平台按「Long 全局序列化为
   * JSON 字符串」下发（如 {@code "1"}）。声明成 number 会让 TS 撒谎——真去比较大小就会踩
   * 「字符串被隐式转数字」的坑。这里保持与下发形态一致，**只透传、不做数值运算**。
   */
  version?: string;
}

// ===================== 保单聚合详情（/policies/{policyNo}/detail） =====================

/** 主体映射健康度（四域各一行；与 mappingApi.mappingHealth 同构）。 */
export interface MappingHealthRow {
  insurerCode: string;
  domain: MappingDomain;
  catalogTotal: number;
  mappedStandardCodes: number;
  /** 覆盖率 0~1；CERT_TYPE 域恒为 -1（无标准目录，不参与覆盖率口径）。 */
  coverage: number;
  openMissCount: number;
  recentMissCount: number;
}

/** STP 闸门单条件判定明细（保司×域映射质量→业务风险开关）。 */
export interface StpConditionRow {
  /** StpCondition 枚举名：ITEM_HIT_RATE / CASE_STRAIGHT_THROUGH_RATE / OPEN_MISS / CORRECTION_EVENTS_7D / CONFLICT。 */
  condition: string;
  passed: boolean;
  detail?: string;
}

/** STP 闸门视图（映射质量→业务风险开关，按保司×域）：allowAuto=false 即不得自动理算、赔案转人工。 */
export interface StpGateRow {
  insurerCode: string;
  domain: MappingDomain;
  allowAuto: boolean;
  itemHitRate: number;
  caseStraightThroughRate: number;
  openMissCount: number;
  correctionEvents7d: number;
  conflictCount: number;
  conditions: StpConditionRow[];
}

/** 标准码别名（1:1 归并/更名；标准码维度，跨保司生效，解析时 canonicalize）。 */
export interface AliasRow {
  id: string;
  domain: MappingDomain;
  /** 别名码（来件里可能出现的写法）。 */
  aliasCode: string;
  /** 标准码（别名应归并到的规范码）。 */
  canonicalCode: string;
}

/** 新增/编辑标准码别名请求。 */
export interface AddAliasReq {
  domain: MappingDomain;
  aliasCode: string;
  canonicalCode: string;
  /** MERGE 归并 / RENAME 更名；缺省 MERGE。 */
  relation?: string;
}

/** 标准码拆分（1:N；父码在解析时转人工拆分）。 */
export interface SplitRow {
  id: string;
  domain: MappingDomain;
  /** 拆分父码（来件里出现的打包码）。 */
  parentCode: string;
  /** 子码（拆分后的标准码）。 */
  childCode: string;
}

/** 新增标准码拆分请求。 */
export interface AddSplitReq {
  domain: MappingDomain;
  parentCode: string;
  childCode: string;
  /** 拆分规则（JSON，可选）。 */
  splitRuleJson?: string;
}

/** 字段-选项集绑定行（字段归一：保司字段 → 标准选项集；insurerCode='*' 为平台基线）。 */
export interface FieldBindingRow {
  id: string;
  /** 字段编码（如 gender / visit_type）。 */
  fieldCode: string;
  /** 承保主体；'*' 表示平台标准基线。 */
  insurerCode: string;
  /** 来源类型（可选）。 */
  sourceType: string;
  /** 绑定的标准选项集编码。 */
  refCode: string;
}

/** 绑定/更新字段到选项集请求（insurerCode 空 = 平台标准基线；已存在则覆盖更新）。 */
export interface BindFieldReq {
  fieldCode: string;
  /** 空 = 平台基线 '*'。 */
  insurerCode?: string;
  sourceType?: string;
  refCode: string;
}

/** 覆盖差异行（本保单主体在该责任上的覆盖行，含未发布——详情页可见但不标"生效"）。 */
export interface PolicyOverrideRow {
  overrideField: string;
  overrideValue: string;
  /** DISABLED 未发布 / ACTIVE 生效。 */
  status: string;
}

/** 责任节点（计划→责任树叶子）。 */
export interface PolicyLiabilityNode {
  liabilityUuid: string;
  liabilityCode: string;
  liabilityType: string;
  payPercent: number;
  liabilityLimit: number;
  limitHospitalCodes: string;
  limitDiagnosisCodes: string;
  status: string;
  feeRules: {
    feeCode: string;
    feeName: string;
    payPercent: number;
    limitAmount: number;
    socialOnly: number;
  }[];
  overrides: PolicyOverrideRow[];
}

/** 计划节点。 */
export interface PolicyPlanNode {
  planId: string;
  planCode: string;
  planName: string;
  liabilities: PolicyLiabilityNode[];
}

/**
 * 适用被保人名单行：假名化 ID + 该人名下额度账户汇总。
 *
 * <p>名单以保单 {@code insured_snapshot} 为唯一真源（额度账户只覆盖已开户的人），
 * 响应里绝不出现明文证件；额度为三值口径（initial / claimed / frozen / available）。
 */
export interface PolicyInsuredRosterRow {
  insuredIdHash: string;
  accountCount: number;
  quotaInitial: number;
  quotaClaimed: number;
  quotaFrozen: number;
  available: number;
}

/** 额度池账户明细：available = initial − claimed − frozen。 */
export interface PolicyQuotaAccountRow {
  insuredIdHash: string;
  /** 计划 ID（雪花 ID，序列化为 string，禁 number 化 / toLocaleString）。 */
  planId: string;
  quotaYear: number;
  quotaType: string;
  liabilityUuid: string;
  quotaInitial: number;
  quotaClaimed: number;
  quotaFrozen: number;
  available: number;
  /** 0 正常 / 1 减人（减人不参与额度累计）。 */
  insuredState: number;
}

/** 保单聚合详情响应体。 */
export interface PolicyDetail {
  summary: Omit<PolicyView, 'insuredSnapshot' | 'stale' | 'createdAt' | 'docClaimApply' | 'docClaimNotice'>;
  /** 主体映射健康度（bizIdentityCode 为空时为空数组——存量保单尚未对齐主体）。 */
  insurerHealth: MappingHealthRow[];
  plans: PolicyPlanNode[];
  /** 适用被保人名单（假名化），对齐 policy-detail-view/spec.md。 */
  insuredRoster: PolicyInsuredRosterRow[];
  /** 额度池账户明细，对齐 policy-detail-view/spec.md。 */
  quotaAccounts: PolicyQuotaAccountRow[];
}

export interface PlanView {
  /** 计划 ID（雪花 ID，序列化为 string）。 */
  planId: string;
  policyNo: string;
  planCode: string;
  planName: string;
  planLimit: number;
  waitingPeriod: number;
  versionNo: string;
  status: ConfigStatus;
  createdAt: string;
  updatedAt: string;
  /**
   * 乐观锁版本号（编辑提交时原样带回，用于并发冲突检测）。
   *
   * <p><b>类型是 string 而非 number</b>：后端版本号是 {@code Long}，平台按「Long 全局序列化为
   * JSON 字符串」下发（如 {@code "1"}）。声明成 number 会让 TS 撒谎——真去比较大小就会踩
   * 「字符串被隐式转数字」的坑。这里保持与下发形态一致，**只透传、不做数值运算**。
   */
  version?: string;
}

export interface CoverageView {
  coverageId: string;
  planId: string;
  coverageCode: string;
  coverageName: string;
  coverageLimit: number;
  liabilityType: LiabilityType;
  status: ConfigStatus;
  createdAt: string;
  updatedAt: string;
  /**
   * 乐观锁版本号（编辑提交时原样带回，用于并发冲突检测）。
   *
   * <p><b>类型是 string 而非 number</b>：后端版本号是 {@code Long}，平台按「Long 全局序列化为
   * JSON 字符串」下发（如 {@code "1"}）。声明成 number 会让 TS 撒谎——真去比较大小就会踩
   * 「字符串被隐式转数字」的坑。这里保持与下发形态一致，**只透传、不做数值运算**。
   */
  version?: string;
}

export interface QuotaAccountView {
  quotaAccountId: string;
  insuredIdHash: string;
  policyNo: string;
  planId: string;
  quotaYear: number;
  quotaType: QuotaType;
  liabilityUuid: string;
  /** 初始额度。 */
  initial: number;
  /** 已扣减（理算已确认）。 */
  claimed: number;
  /** 已冻结（理算未确认）。 */
  frozen: number;
  /** 可用额度 = initial − claimed − frozen。 */
  available: number;
  deductibleUsed: number;
  capUsed: number;
  /** 是否已减人（减人后不再参与额度累计）。 */
  removed: boolean;
  updatedAt: string;
  /**
   * 乐观锁版本号（编辑提交时原样带回，用于并发冲突检测）。
   *
   * <p><b>类型是 string 而非 number</b>：后端版本号是 {@code Long}，平台按「Long 全局序列化为
   * JSON 字符串」下发（如 {@code "1"}）。声明成 number 会让 TS 撒谎——真去比较大小就会踩
   * 「字符串被隐式转数字」的坑。这里保持与下发形态一致，**只透传、不做数值运算**。
   */
  version?: string;
}

/** 公账（责任额度池）汇总：LIABILITY_CAP 账户按责任 UUID 聚合的池级口径。 */
export interface PublicQuotaSummaryView {
  /** 责任 UUID（理算按它占用/归还额度池）。 */
  liabilityUuid: string;
  policyNo: string;
  /** 计划 ID（雪花 ID 按平台约定序列化为字符串）。 */
  planId: string;
  /** 账户数（= 覆盖的被保人数）。 */
  accountCount: number;
  /** 已减人账户数。 */
  removedCount: number;
  initialTotal: number;
  claimedTotal: number;
  frozenTotal: number;
  availableTotal: number;
}

export interface QuotaChangeView {
  id: string;
  quotaAccountId: string;
  policyNo: string;
  insuredIdHash: string;
  changeType: QuotaChangeType;
  /** 变更前初始额度（绝对值快照）。 */
  beforeInitial: number;
  /** 变更后初始额度（绝对值快照）。 */
  afterInitial: number;
  operatorId: string;
  operatorName: string;
  remark: string;
  occurredAt: string;
}

/** 分页信封（后端 `PageResult`）。 */
export interface PageResult<T> {
  records: T[];
  /** 后端 Long 全局序列化为字符串 ⇒ 必须经 {@link normalizeTotal} 归一。 */
  total: string | number;
  page: number;
  size: number;
}

// ===================== 基础目录库（0094） =====================

/**
 * 医院目录项。socialFlag：1=社保定点 / 0=非定点（理算按它过滤"社保内医院"类规则）。
 * hospitalLevel：一甲/二甲/三甲/三特 等租户自定义等级。
 */
export interface HospitalView {
  id: string;
  hospitalCode: string;
  hospitalName: string;
  hospitalLevel?: string;
  socialFlag?: number;
  province?: string;
  city?: string;
}

/** 疾病目录项。icdCategory：ICD 大类（如 ICD-10 章节码），供筛选与展示。 */
export interface DiseaseView {
  id: string;
  diseaseCode: string;
  diseaseName: string;
  icdCategory?: string;
}

/** 药品目录项。medicalType：甲类/乙类/丙类 等医保分类。 */
export interface DrugView {
  id: string;
  drugCode: string;
  drugName: string;
  socialFlag?: number;
  medicalType?: string;
}

/** 费用类别目录项（床位费/检查费/手术费/药品费…；责任费用规则按 feeCode 挂载）。 */
export interface FeeCategoryView {
  id: string;
  feeCode: string;
  feeName: string;
  sortNo?: number;
}

export interface HospitalCommand {
  code: string;
  name: string;
  level?: string;
  socialFlag?: number;
  province?: string;
  city?: string;
}

export interface DiseaseCommand {
  code: string;
  name: string;
  icdCategory?: string;
}

export interface DrugCommand {
  code: string;
  name: string;
  socialFlag?: number;
  medicalType?: string;
}

export interface FeeCategoryCommand {
  code: string;
  name: string;
  sortNo?: number;
}

/** 责任费用类别规则（一条责任 × 一个费用类别的赔付口径）。金额为字符串（同 LiabilityView 口径）。 */
export interface FeeRuleView {
  id: string;
  feeCode: string;
  feeName: string;
  /** 赔付比例（0-100 的数字文本）。 */
  payPercent: string;
  /** 单次限额（空/0 = 不限）。 */
  limitAmount: string;
  /** 1=仅社保内 / 0=不限。 */
  socialOnly: number;
}

/** 保存费用规则的单条项（全量替换语义）。 */
export interface FeeRuleItem {
  feeCode: string;
  payPercent?: string;
  limitAmount?: string;
  socialOnly?: number;
}

/** 保存费用规则请求：items 即该责任的最终规则集（后端先软删旧行再插入）。 */
export interface SaveFeeRulesReq {
  items: FeeRuleItem[];
}

/** 新建保单请求。 */
export interface CreatePolicyReq {
  policyNo: string;
  policyName?: string;
  insurerName?: string;
  branchName?: string;
  insureName?: string;
  bizIdentityCode?: string;
  productType?: string;
  /** 保单类型：GROUP 团体 / INDIVIDUAL 个人（缺省团体）。 */
  policyType?: string;
  effectiveStart: string;
  effectiveEnd: string;
  waitingPeriod?: number;
  policyVersion?: string;
  /** 被保人清单：假名化 ID 数组（后端接受 JSON 数组字符串或数组）。 */
  insuredSnapshot?: string | string[];
  /** 理赔申请书作业开关（缺省 NEED）。 */
  docClaimApply?: DocFlag;
  /** 理赔通知单作业开关（缺省 NEED）。 */
  docClaimNotice?: DocFlag;
  /** 保司侧保单号（§16-2；缺省空）。保司来单/对账只带保司自己的号，平台号另存 policyNo。 */
  insurerPolicyNo?: string;
}

/** 新建计划请求。 */
export interface CreatePlanReq {
  policyNo: string;
  planCode: string;
  planName?: string;
  planLimit?: number;
  waitingPeriod?: number;
  versionNo?: string;
}

/** 新建险种请求。 */
export interface CreateCoverageReq {
  planId: string;
  coverageCode: string;
  coverageName?: string;
  coverageLimit?: number;
  liabilityType?: LiabilityType;
}

/** 编辑保单请求（不改动保单号与规则开关）。 */
export interface UpdatePolicyReq {
  policyName?: string;
  insurerName?: string;
  branchName?: string;
  insureName?: string;
  bizIdentityCode?: string;
  productType?: string;
  /** 保单类型：GROUP 团体 / INDIVIDUAL 个人（缺省团体）。 */
  policyType?: string;
  effectiveStart: string;
  effectiveEnd: string;
  waitingPeriod?: number;
  policyVersion?: string;
  /** 被保人清单：假名化 ID 数组（后端接受 JSON 数组字符串或数组）。 */
  insuredSnapshot?: string | string[];
  /** 理赔申请书作业开关（不传沿用原值）。 */
  docClaimApply?: DocFlag;
  /** 理赔通知单作业开关（不传沿用原值）。 */
  docClaimNotice?: DocFlag;
  /** 保司侧保单号（§16-2）。不传=沿用原值；空串=显式清空；传值=覆盖（首尾空白后端归一）。 */
  insurerPolicyNo?: string;
  /**
   * 乐观锁版本号（来自列表/详情，提交时原样带回用于并发冲突检测）。
   * 后端是 {@code Long}，平台按「Long 全局序列化为 JSON 字符串」下发 ⇒ 用 string 承接，只透传。
   */
  version?: string;
}

/** 编辑计划请求（不改动计划编码与状态）。 */
export interface UpdatePlanReq {
  planName?: string;
  planLimit?: number;
  waitingPeriod?: number;
  versionNo?: string;
  /**
   * 乐观锁版本号（来自列表/详情，提交时原样带回用于并发冲突检测）。
   * 后端是 {@code Long}，平台按「Long 全局序列化为 JSON 字符串」下发 ⇒ 用 string 承接，只透传。
   */
  version?: string;
}

/** 编辑险种请求（不改动险种编码与状态）。 */
export interface UpdateCoverageReq {
  coverageName?: string;
  coverageLimit?: number;
  liabilityType?: LiabilityType;
  /**
   * 乐观锁版本号（来自列表/详情，提交时原样带回用于并发冲突检测）。
   * 后端是 {@code Long}，平台按「Long 全局序列化为 JSON 字符串」下发 ⇒ 用 string 承接，只透传。
   */
  version?: string;
}

/** 开户请求。 */
export interface OpenQuotaReq {
  insuredIdHash: string;
  policyNo: string;
  planId: string;
  quotaYear?: number;
  quotaType?: QuotaType;
  liabilityUuid?: string;
  quotaInitial: number;
  remark?: string;
}

/** 调额请求。 */
export interface AdjustQuotaReq {
  newInitial: number;
  remark?: string;
  /**
   * 乐观锁版本号（来自账户列表，提交时原样带回用于并发冲突检测）。
   * 后端是 {@code Long}，平台按「Long 全局序列化为 JSON 字符串」下发 ⇒ 用 string 承接，只透传。
   */
  version?: string;
}

/** 减人/恢复请求。 */
export interface InsuredStateReq {
  remark?: string;
  /**
   * 乐观锁版本号（来自账户列表，提交时原样带回用于并发冲突检测）。
   * 后端是 {@code Long}，平台按「Long 全局序列化为 JSON 字符串」下发 ⇒ 用 string 承接，只透传。
   */
  version?: string;
}

/** 责任视图（配置面读模型）。金额类字段均为字符串：后端 BigDecimal 序列化为纯文本，前端只展示/回传不运算。 */
export interface LiabilityView {
  liabilityId: string;
  liabilityUuid: string;
  liabilityVersion: string;
  planId: string;
  /** 所属保障/险种 ID（四级建模：保单→方案→保障→责任）。 */
  coverageId: string;
  liabilityCode: string;
  liabilityType: LiabilityType;
  payPercent: string;
  liabilityDeduct: string;
  liabilityLimit: string;
  invoiceDeduct: string;
  adjustDeduct: string;
  dailyLimit: string;
  dailyLimitBasis: string;
  limitMode: string;
  limitHospitalCodes: string;
  limitDiagnosisCodes: string;
  catalogPolicy: string;
  catalogCode: string;
  socialOnly: number;
  waitingPeriod: number;
  status: ConfigStatus;
}

/** 新建责任请求。 */
export interface CreateLiabilityReq {
  planId: string;
  /** 所属保障/险种 ID（四级建模：保单→方案→保障→责任）。 */
  coverageId?: string;
  liabilityCode: string;
  liabilityType?: LiabilityType;
  payPercent?: string;
  liabilityDeduct?: string;
  liabilityLimit?: string;
  invoiceDeduct?: string;
  adjustDeduct?: string;
  dailyLimit?: string;
  dailyLimitBasis?: string;
  limitMode?: string;
  limitHospitalCodes?: string;
  limitDiagnosisCodes?: string;
  catalogPolicy?: string;
  catalogCode?: string;
  /**
   * 目录准入 MANDATORY 的二次确认位。后端 Liabilities 写接口在「合并后的生效策略」为
   * MANDATORY 时要求显式 true：目录未接入会让整批费用明细落 CATALOG_UNRESOLVED 转人工补件。
   * 编辑一条本就是 MANDATORY 的责任时同样要带（哪怕本次没改策略），否则等于绕过确认。
   */
  confirmCatalogMandatory?: boolean;
  socialOnly?: number;
  waitingPeriod?: number;
  status?: ConfigStatus;
}

/** 编辑责任请求（空字段沿用原值；ACTIVE 责任将生成新版本）。 */
export interface UpdateLiabilityReq {
  liabilityCode?: string;
  /** 所属保障/险种 ID（编辑时可改归属，与编辑目标同 UUID 的新版本草稿）。 */
  coverageId?: string;
  liabilityType?: LiabilityType;
  payPercent?: string;
  liabilityDeduct?: string;
  liabilityLimit?: string;
  invoiceDeduct?: string;
  adjustDeduct?: string;
  dailyLimit?: string;
  dailyLimitBasis?: string;
  limitMode?: string;
  limitHospitalCodes?: string;
  limitDiagnosisCodes?: string;
  catalogPolicy?: string;
  catalogCode?: string;
  /** 目录准入 MANDATORY 二次确认；后端按合并后的生效策略校验，编辑时同样需要。 */
  confirmCatalogMandatory?: boolean;
  socialOnly?: number;
  waitingPeriod?: number;
  /**
   * 解除保障归属（把责任退回"方案级"）。
   *
   * <p>为什么需要独立标志位：JSON 里 `coverageId: null` 与"没传该字段"在反序列化后都是 null，
   * 后端无法区分「清空归属」与「本次不改归属」。只依赖 coverageId 会让"清空"被静默忽略——
   * 界面上已经清掉、库里还是旧保障，属于最典型的"配了不生效"。
   */
  detachCoverage?: boolean;
}

/** 规则开关展示元数据（唯一真源，避免多处各写一份文案）。 */
export const POLICY_CONFIG_STATUS_META: Record<PolicyConfigStatus, { color: string; label: string }> = {
  INACTIVE: { color: 'default', label: '未启用' },
  ACTIVE: { color: 'green', label: '启用中' },
  PAUSE: { color: 'orange', label: '停用中' },
};

/**
 * 保单类型展示元数据。
 *
 * <p>历史数据 policyType 可能为空 ⇒ 按团体（GROUP）展示，与后端建单缺省口径一致。
 */
export const POLICY_TYPE_META: Record<string, { color: string; label: string }> = {
  GROUP: { color: 'blue', label: '团体' },
  INDIVIDUAL: { color: 'purple', label: '个人' },
};

/** 保单类型展示（空值按团体处理）。 */
export const policyTypeLabel = (v?: string | null): { color: string; label: string } =>
  POLICY_TYPE_META[v || 'GROUP'] ?? POLICY_TYPE_META.GROUP;

/** 计划/险种状态展示元数据。 */
export const CONFIG_STATUS_META: Record<ConfigStatus, { color: string; label: string }> = {
  DRAFT: { color: 'default', label: '草稿' },
  ACTIVE: { color: 'green', label: '已发布' },
  RETIRED: { color: 'red', label: '已下线' },
};

/** 额度变更类型展示元数据。 */
export const QUOTA_CHANGE_TYPE_META: Record<QuotaChangeType, { color: string; label: string }> = {
  INIT: { color: 'blue', label: '开户' },
  ADJUST: { color: 'gold', label: '调额' },
  REMOVE: { color: 'red', label: '减人' },
  RESTORE: { color: 'green', label: '恢复' },
};

/** 被保人清单展示：把 JSON 数组串拆成可读列表。 */
export function parseInsuredSnapshot(snapshot?: string): string[] {
  if (!snapshot) return [];
  try {
    const parsed = JSON.parse(snapshot);
    return Array.isArray(parsed) ? parsed.map((v) => String(v)) : [];
  } catch {
    // 清单不是合法 JSON 数组时按逗号分隔兜底（不抛错：展示层不该因脏数据白屏）
    return snapshot
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map((v) => v.trim().replace(/^"|"$/g, ''))
      .filter(Boolean);
  }
}

/** 保单列表/导出共用筛选参数：结构化字段与 keyword 可叠加，日期统一 ISO-8601 Instant。 */
export interface PolicyListParams {
  keyword?: string;
  configStatus?: PolicyConfigStatus;
  policyNo?: string;
  insurerPolicyNo?: string;
  insuranceName?: string;
  insureName?: string;
  effectiveStartFrom?: string;
  effectiveStartTo?: string;
  effectiveEndFrom?: string;
  effectiveEndTo?: string;
  page?: number;
  size?: number;
}

export const claimConfigApi = {
  /** 保单列表（分页；支持 keyword、结构化筛选与规则开关）。 */
  listPolicies(params: PolicyListParams): Promise<ApiResponse<PageResult<PolicyView>>> {
    return client.get<never, ApiResponse<PageResult<PolicyView>>>('/policies', { params });
  },

  /** 保单详情。 */
  getPolicy(policyNo: string): Promise<ApiResponse<PolicyView>> {
    return client.get<never, ApiResponse<PolicyView>>(`/policies/${encodeURIComponent(policyNo)}`);
  },

  /**
   * 保单聚合详情：一张视图回答「这个保单按什么规则赔、各主体差异化在哪」。
   *
   * <p>聚合保单概要 + 主体映射健康度（四域覆盖率/未命中）+ 计划→责任树（含费用规则与覆盖差异）。
   * 主体为空的存量保单不含健康度（insurerHealth 为空数组）。
   */
  getPolicyDetail(policyNo: string): Promise<ApiResponse<PolicyDetail>> {
    return client.get<never, ApiResponse<PolicyDetail>>(
      `/policies/${encodeURIComponent(policyNo)}/detail`,
    );
  },

  /**
   * 导出保单列表（CSV，UTF-8 BOM）。
   *
   * <p><b>为什么返回 Blob 而不是走通用 client</b>：`responseType: 'blob'` 时响应拦截器
   * 返回的 `response.data` 就是 Blob 本体（非 ApiResponse 信封），下载逻辑在
   * `downloadBlob` 里统一处理。
   */
  exportPolicies(params: PolicyListParams): Promise<Blob> {
    return client.get<never, Blob>('/policies/export', { params, responseType: 'blob' });
  },

  /** 导出某保单下的计划列表（CSV）。 */
  exportPlans(policyNo: string): Promise<Blob> {
    return client.get<never, Blob>('/plans/export', {
      params: { policyNo },
      responseType: 'blob',
    });
  },

  /** 新建保单。 */
  createPolicy(req: CreatePolicyReq): Promise<ApiResponse<PolicyView>> {
    return client.post<CreatePolicyReq, ApiResponse<PolicyView>>('/policies', req);
  },

  /** 启用保单责任（INACTIVE/PAUSE → ACTIVE）。 */
  activatePolicy(policyNo: string): Promise<ApiResponse<PolicyView>> {
    return client.post<never, ApiResponse<PolicyView>>(
      `/policies/${encodeURIComponent(policyNo)}/activate`,
    );
  },

  /** 停用保单责任（ACTIVE → PAUSE）。 */
  pausePolicy(policyNo: string): Promise<ApiResponse<PolicyView>> {
    return client.post<never, ApiResponse<PolicyView>>(
      `/policies/${encodeURIComponent(policyNo)}/pause`,
    );
  },

  /** 某保单下的计划列表。 */
  listPlans(policyNo: string): Promise<ApiResponse<PlanView[]>> {
    return client.get<never, ApiResponse<PlanView[]>>('/plans', { params: { policyNo } });
  },

  /** 新建计划（草稿态）。 */
  createPlan(req: CreatePlanReq): Promise<ApiResponse<PlanView>> {
    return client.post<CreatePlanReq, ApiResponse<PlanView>>('/plans', req);
  },

  /** 发布计划（DRAFT → ACTIVE）。 */
  publishPlan(planId: string): Promise<ApiResponse<PlanView>> {
    return client.post<never, ApiResponse<PlanView>>(`/plans/${encodeURIComponent(planId)}/publish`);
  },

  /** 下线计划。 */
  retirePlan(planId: string): Promise<ApiResponse<PlanView>> {
    return client.post<never, ApiResponse<PlanView>>(`/plans/${encodeURIComponent(planId)}/retire`);
  },

  /** 某计划下的险种列表。 */
  listCoverages(planId: string): Promise<ApiResponse<CoverageView[]>> {
    return client.get<never, ApiResponse<CoverageView[]>>('/coverages', { params: { planId } });
  },

  /** 新建险种（草稿态）。 */
  createCoverage(req: CreateCoverageReq): Promise<ApiResponse<CoverageView>> {
    return client.post<CreateCoverageReq, ApiResponse<CoverageView>>('/coverages', req);
  },

  /** 编辑保单（不改动保单号与规则开关；启用中不可改承保期间）。 */
  updatePolicy(policyNo: string, req: UpdatePolicyReq): Promise<ApiResponse<PolicyView>> {
    return client.put<UpdatePolicyReq, ApiResponse<PolicyView>>(
      `/policies/${encodeURIComponent(policyNo)}`,
      req,
    );
  },

  /**
   * 读取决策图流程配置（后端 `claim:policy:read`）。
   *
   * <p>只读视图：节点顺序由后端 `DecisionGraph.canonical()` 决定，接口不暴露顺序字段。
   */
  getFlowConfig(): Promise<ApiResponse<DecisionFlowConfigView>> {
    return client.get<never, ApiResponse<DecisionFlowConfigView>>('/flows/decision-graph');
  },

  /**
   * 保存决策图流程配置（后端 `claim:policy:write`）。
   *
   * <p>请求体只含 `skipNodes`；传空数组 = 恢复 canonical 图（秒级回滚的落点）。
   * 服务端会拒绝白名单外节点（`SC_CLAIM_FLOW_CONFIG_INVALID`）并递增 config_version、
   * 发布 `ClaimFlowConfigChangedEvent` 留痕；前端不重复实现这套门禁。
   */
  updateFlowConfig(skipNodes: string[]): Promise<ApiResponse<DecisionFlowConfigView>> {
    return client.put<{ skipNodes: string[] }, ApiResponse<DecisionFlowConfigView>>(
      '/flows/decision-graph',
      { skipNodes },
    );
  },

  /** 编辑计划（不改动计划编码与状态）。 */
  updatePlan(planId: string, req: UpdatePlanReq): Promise<ApiResponse<PlanView>> {
    return client.put<UpdatePlanReq, ApiResponse<PlanView>>(`/plans/${encodeURIComponent(planId)}`, req);
  },

  /** 编辑险种（不改动险种编码与状态）。 */
  updateCoverage(coverageId: string, req: UpdateCoverageReq): Promise<ApiResponse<CoverageView>> {
    return client.put<UpdateCoverageReq, ApiResponse<CoverageView>>(
      `/coverages/${encodeURIComponent(coverageId)}`,
      req,
    );
  },

  /** 发布险种（DRAFT → ACTIVE）：与计划同语义的二级发布。 */
  publishCoverage(coverageId: string): Promise<ApiResponse<CoverageView>> {
    return client.post<never, ApiResponse<CoverageView>>(
      `/coverages/${encodeURIComponent(coverageId)}/publish`,
    );
  },

  /** 下线险种（ACTIVE/DRAFT → RETIRED）。 */
  retireCoverage(coverageId: string): Promise<ApiResponse<CoverageView>> {
    return client.post<never, ApiResponse<CoverageView>>(
      `/coverages/${encodeURIComponent(coverageId)}/retire`,
    );
  },

  /** 某保单下的额度账户列表（分页 + 筛选）。 */
  listQuotaAccounts(params: {
    policyNo: string;
    /** 被保人假名化 ID 关键字（模糊匹配）。 */
    keyword?: string;
    /** 额度维度过滤。 */
    quotaType?: QuotaType;
    /** 减人状态过滤：true=已减人 false=正常，缺省不过滤。 */
    removed?: boolean;
    page?: number;
    size?: number;
  }): Promise<ApiResponse<PageResult<QuotaAccountView>>> {
    return client.get<never, ApiResponse<PageResult<QuotaAccountView>>>('/quota-accounts', {
      params,
    });
  },

  /**
   * 导出额度账户（CSV）：与列表同一套筛选条件、全量不分页。
   *
   * <p><b>口径保证</b>：后端导出复用列表的 Criteria，"页面所见 = 导出所得"；
   * 若前端自行翻页拼接导出，翻页间数据变动会导致漏行/重行。
   */
  exportQuotaAccounts(params: {
    policyNo: string;
    keyword?: string;
    quotaType?: QuotaType;
    removed?: boolean;
  }): Promise<Blob> {
    return client.get<never, Blob>('/quota-accounts/export', {
      params,
      responseType: 'blob',
    });
  },

  /**
   * 公账（责任额度池）汇总：LIABILITY_CAP 账户按责任 UUID 聚合。
   * 池级口径（"这项责任今年总共还能赔多少"），供公账视图顶部对账用。
   */
  async publicSummary(policyNo: string): Promise<ApiResponse<PublicQuotaSummaryView[]>> {
    return client.get<never, ApiResponse<PublicQuotaSummaryView[]>>(
      '/quota-accounts/public-summary',
      { params: { policyNo } },
    );
  },

  /** 某被保人在某保单下的额度账户列表。 */
  listQuotaAccountsByInsured(
    policyNo: string,
    insuredIdHash: string,
  ): Promise<ApiResponse<QuotaAccountView[]>> {
    return client.get<never, ApiResponse<QuotaAccountView[]>>('/quota-accounts/by-insured', {
      params: { policyNo, insuredIdHash },
    });
  },

  /** 某额度账户的保全记录（谁、何时、从多少改到多少）。 */
  listQuotaChanges(quotaAccountId: string): Promise<ApiResponse<QuotaChangeView[]>> {
    return client.get<never, ApiResponse<QuotaChangeView[]>>(
      `/quota-accounts/${encodeURIComponent(quotaAccountId)}/changes`,
    );
  },

  /** 开户（初始化个人额度）；同键重复调用幂等返回既有账户。 */
  openQuotaAccount(req: OpenQuotaReq): Promise<ApiResponse<QuotaAccountView>> {
    return client.post<OpenQuotaReq, ApiResponse<QuotaAccountView>>('/quota-accounts', req);
  },

  /** 调额；下调不得低于已占用额度（已赔 + 已冻结）。 */
  adjustQuota(
    quotaAccountId: string,
    req: AdjustQuotaReq,
  ): Promise<ApiResponse<QuotaAccountView>> {
    return client.post<AdjustQuotaReq, ApiResponse<QuotaAccountView>>(
      `/quota-accounts/${encodeURIComponent(quotaAccountId)}/adjust`,
      req,
    );
  },

  /** 减人（不再参与额度累计）。 */
  removeInsured(
    quotaAccountId: string,
    req: InsuredStateReq,
  ): Promise<ApiResponse<QuotaAccountView>> {
    return client.post<InsuredStateReq, ApiResponse<QuotaAccountView>>(
      `/quota-accounts/${encodeURIComponent(quotaAccountId)}/remove`,
      req,
    );
  },

  /** 恢复（撤销减人）。 */
  restoreInsured(
    quotaAccountId: string,
    req: InsuredStateReq,
  ): Promise<ApiResponse<QuotaAccountView>> {
    return client.post<InsuredStateReq, ApiResponse<QuotaAccountView>>(
      `/quota-accounts/${encodeURIComponent(quotaAccountId)}/restore`,
      req,
    );
  },

  /** 按计划列出责任（含各版本）。 */
  listLiabilities(planId: string): Promise<ApiResponse<LiabilityView[]>> {
    return client.get<never, ApiResponse<LiabilityView[]>>(
      `/liabilities/plan/${encodeURIComponent(planId)}`,
    );
  },

  /** 新建责任（草稿态，版本 v1）。 */
  createLiability(req: CreateLiabilityReq): Promise<ApiResponse<LiabilityView>> {
    return client.post<CreateLiabilityReq, ApiResponse<LiabilityView>>('/liabilities', req);
  },

  /** 编辑责任（ACTIVE 生成新版本，DRAFT 原地编辑；空字段沿用原值）。 */
  updateLiability(
    liabilityId: string,
    req: UpdateLiabilityReq,
  ): Promise<ApiResponse<LiabilityView>> {
    return client.put<UpdateLiabilityReq, ApiResponse<LiabilityView>>(
      `/liabilities/${encodeURIComponent(liabilityId)}`,
      req,
    );
  },

  /** 发布责任（DRAFT → ACTIVE；同 UUID 旧 ACTIVE 版本自动下线）。 */
  publishLiability(liabilityId: string): Promise<ApiResponse<LiabilityView>> {
    return client.post<never, ApiResponse<LiabilityView>>(
      `/liabilities/${encodeURIComponent(liabilityId)}/publish`,
    );
  },

  /** 下线责任（ACTIVE/DRAFT → RETIRED）。 */
  retireLiability(liabilityId: string): Promise<ApiResponse<LiabilityView>> {
    return client.post<never, ApiResponse<LiabilityView>>(
      `/liabilities/${encodeURIComponent(liabilityId)}/retire`,
    );
  },

  // ===================== 基础目录库（0094） =====================

  /** 医院库分页列表（keyword 模糊匹配编码/名称）。 */
  listHospitals(params: {
    keyword?: string;
    page?: number;
    size?: number;
  }): Promise<ApiResponse<PageResult<HospitalView>>> {
    return client.get<never, ApiResponse<PageResult<HospitalView>>>('/libraries/hospitals', {
      params,
    });
  },

  /** 新建医院目录项（同租户同编码唯一）。 */
  createHospital(req: HospitalCommand): Promise<ApiResponse<HospitalView>> {
    return client.post<HospitalCommand, ApiResponse<HospitalView>>('/libraries/hospitals', req);
  },

  /** 编辑医院目录项。 */
  updateHospital(id: string, req: HospitalCommand): Promise<ApiResponse<HospitalView>> {
    return client.put<HospitalCommand, ApiResponse<HospitalView>>(
      `/libraries/hospitals/${encodeURIComponent(id)}`,
      req,
    );
  },

  /** 疾病库分页列表。 */
  listDiseases(params: {
    keyword?: string;
    page?: number;
    size?: number;
  }): Promise<ApiResponse<PageResult<DiseaseView>>> {
    return client.get<never, ApiResponse<PageResult<DiseaseView>>>('/libraries/diseases', {
      params,
    });
  },

  /** 新建疾病目录项。 */
  createDisease(req: DiseaseCommand): Promise<ApiResponse<DiseaseView>> {
    return client.post<DiseaseCommand, ApiResponse<DiseaseView>>('/libraries/diseases', req);
  },

  /** 编辑疾病目录项。 */
  updateDisease(id: string, req: DiseaseCommand): Promise<ApiResponse<DiseaseView>> {
    return client.put<DiseaseCommand, ApiResponse<DiseaseView>>(
      `/libraries/diseases/${encodeURIComponent(id)}`,
      req,
    );
  },

  /** 药品库分页列表。 */
  listDrugs(params: {
    keyword?: string;
    page?: number;
    size?: number;
  }): Promise<ApiResponse<PageResult<DrugView>>> {
    return client.get<never, ApiResponse<PageResult<DrugView>>>('/libraries/drugs', { params });
  },

  /** 新建药品目录项。 */
  createDrug(req: DrugCommand): Promise<ApiResponse<DrugView>> {
    return client.post<DrugCommand, ApiResponse<DrugView>>('/libraries/drugs', req);
  },

  /** 编辑药品目录项。 */
  updateDrug(id: string, req: DrugCommand): Promise<ApiResponse<DrugView>> {
    return client.put<DrugCommand, ApiResponse<DrugView>>(
      `/libraries/drugs/${encodeURIComponent(id)}`,
      req,
    );
  },

  /** 费用类别分页列表。 */
  listFeeCategories(params: {
    keyword?: string;
    page?: number;
    size?: number;
  }): Promise<ApiResponse<PageResult<FeeCategoryView>>> {
    return client.get<never, ApiResponse<PageResult<FeeCategoryView>>>('/libraries/fee-categories', {
      params,
    });
  },

  /** 费用类别全量列表（按 sortNo 升序；供费用规则下拉等场景）。 */
  listAllFeeCategories(): Promise<ApiResponse<FeeCategoryView[]>> {
    return client.get<never, ApiResponse<FeeCategoryView[]>>('/libraries/fee-categories/all');
  },

  /** 新建费用类别。 */
  createFeeCategory(req: FeeCategoryCommand): Promise<ApiResponse<FeeCategoryView>> {
    return client.post<FeeCategoryCommand, ApiResponse<FeeCategoryView>>(
      '/libraries/fee-categories',
      req,
    );
  },

  /** 编辑费用类别。 */
  updateFeeCategory(id: string, req: FeeCategoryCommand): Promise<ApiResponse<FeeCategoryView>> {
    return client.put<FeeCategoryCommand, ApiResponse<FeeCategoryView>>(
      `/libraries/fee-categories/${encodeURIComponent(id)}`,
      req,
    );
  },

  // ===================== 责任费用类别规则（0094） =====================

  /** 某责任的费用类别规则列表（全量）。 */
  listFeeRules(liabilityId: string): Promise<ApiResponse<FeeRuleView[]>> {
    return client.get<never, ApiResponse<FeeRuleView[]>>(
      `/liabilities/${encodeURIComponent(liabilityId)}/fee-rules`,
    );
  },

  /** 保存某责任的费用类别规则（全量替换：先软删旧行再插入新行）。 */
  saveFeeRules(liabilityId: string, req: SaveFeeRulesReq): Promise<ApiResponse<FeeRuleView[]>> {
    return client.put<SaveFeeRulesReq, ApiResponse<FeeRuleView[]>>(
      `/liabilities/${encodeURIComponent(liabilityId)}/fee-rules`,
      req,
    );
  },
};

// ===================== 多保司主数据映射（承保主体 / 保司码表 / 码值映射 / 未命中队列） =====================
// 后端 `CodeMappingController`，挂在 `/api/v1/claim-config/mappings`。
//
// <p><b>为什么需要这一族接口</b>：保单上的 `insurer_name` 此前只是自由文本，无法作为映射键——同一家保司被写成
// "永诚财险" / "永诚财产保险股份有限公司" 时映射会分裂成两套。承保主体（insurer）是受控替代：保单通过
// `bizIdentityCode` 引用 `insurer_code`；不同保司对同一主数据（医院/疾病/药品/费用类别）的码值、名称、标准不同，
// 由「保司码 → 标准码」映射层消化，责任规则只认标准码。

/** 主数据域（与后端 `MasterDataDomain` 对齐）。 */
export type MappingDomain = 'HOSPITAL' | 'DISEASE' | 'DRUG' | 'FEE_CATEGORY' | 'CERT_TYPE';

/** 映射类型（与后端 `MappingType` 对齐）。 */
export type MappingType = 'EXACT' | 'SYNONYM' | 'GROUP';

/** 匹配规则（与后端 `MatchRule` 对齐）。 */
export type MatchRule =
  | 'CODE_EQUAL'
  | 'CREDIT_CODE'
  | 'NAME_NORM'
  | 'FUZZY'
  | 'MANUAL'
  | 'AI_SUGGEST';

/** 映射来源（与后端 `MappingSource` 对齐）。 */
export type MappingSource = 'MANUAL' | 'IMPORT' | 'SUGGEST_CONFIRMED';

/** 承保主体类型（与后端 `InsurerType` 对齐）。 */
export type InsurerType = 'DIRECT' | 'BROKER' | 'AGENT';

/** 承保主体状态（与后端 `InsurerStatus` 对齐）。 */
export type InsurerStatus = 'ACTIVE' | 'DISABLED' | 'TERMINATED';

/** 承保主体视图。 */
export interface InsurerView {
  id: string;
  insurerCode: string;
  insurerName: string;
  insurerShortName?: string;
  insurerType?: InsurerType;
  creditCode?: string;
  parentCode?: string;
  status?: InsurerStatus;
  /** 关联保单数（不分规则开关口径——停用中的保单也是"已关联"）。 */
  policyCount?: number;
}

/** 码值映射视图（保司码 → 标准码）。 */
export interface MappingView {
  id: string;
  insurerCode: string;
  domain: MappingDomain;
  insurerItemCode: string;
  disambiguationKey?: string;
  standardCode: string;
  /** 标准名称（按域回填自基础目录库；幽灵码为空串）。 */
  standardName?: string;
  status: string;
  active: boolean;
  versionNo?: string;
}

/** 未命中队列项（收单侧遇保司码无映射时入队，供运营补映射）。 */
export interface MissView {
  id: string;
  insurerCode: string;
  domain: MappingDomain;
  rawCode: string;
  rawName?: string;
  occurCount: number;
  reopenCount: number;
  status: string;
  lastCaseNo?: string;
  resolvedMappingId?: string;
  /** 处置人（建立映射/忽略时的操作人 ID；未处置为空）。 */
  resolvedBy?: string;
}

/** 保司码表项（这家保司怎么叫某条主数据）。 */
export interface CodeItemView {
  id: string;
  insurerCode: string;
  domain: MappingDomain;
  itemCode: string;
  itemName: string;
  nameNormalized?: string;
  status?: string;
}

/** 主数据域展示标签（前端单选用，与库内 `domain` 码值一一对应）。 */
export const DOMAIN_LABEL: Record<MappingDomain, string> = {
  HOSPITAL: '医院',
  DISEASE: '疾病',
  DRUG: '药品',
  FEE_CATEGORY: '费用类别',
  CERT_TYPE: '证件类型',
};

/** 承保主体类型展示标签。 */
export const INSURER_TYPE_LABEL: Record<InsurerType, string> = {
  DIRECT: '直保',
  BROKER: '经纪',
  AGENT: '代理',
};

/** 承保主体状态展示标签。 */
export const INSURER_STATUS_LABEL: Record<InsurerStatus, string> = {
  ACTIVE: '启用',
  DISABLED: '停用',
  TERMINATED: '终止合作',
};

export interface RegisterInsurerReq {
  insurerCode: string;
  insurerName: string;
  insurerShortName?: string;
  insurerType?: InsurerType;
  creditCode?: string;
  parentCode?: string;
}

export interface PublishMappingReq {
  insurerCode: string;
  domain: MappingDomain;
  insurerItemCode: string;
  disambiguationKey?: string;
  standardCode: string;
  mappingType?: MappingType;
  matchRule?: MatchRule;
  matchScore?: number;
  disambiguationJson?: string;
  source?: MappingSource;
  versionNo?: string;
  reviewerId?: string;
}

export interface UpsertCodeItemReq {
  insurerCode: string;
  domain: MappingDomain;
  itemCode: string;
  itemName: string;
  extraJson?: string;
  sourceBatchNo?: string;
}

export const mappingApi = {
  /** 注册承保主体。 */
  registerInsurer(req: RegisterInsurerReq): Promise<ApiResponse<InsurerView>> {
    return client.post<RegisterInsurerReq, ApiResponse<InsurerView>>('/mappings/insurers', req);
  },

  /** 承保主体分页列表（keyword 模糊匹配编码/名称）。 */
  listInsurers(params: { keyword?: string; page?: number; size?: number }): Promise<
    ApiResponse<PageResult<InsurerView>>
  > {
    return client.get<never, ApiResponse<PageResult<InsurerView>>>('/mappings/insurers', { params });
  },

  /** 维护保司码表项（同键 upsert）。 */
  upsertCodeItem(req: UpsertCodeItemReq): Promise<ApiResponse<CodeItemView>> {
    return client.post<UpsertCodeItemReq, ApiResponse<CodeItemView>>('/mappings/code-items', req);
  },

  /** 保司码表项分页列表。 */
  listCodeItems(params: {
    insurerCode?: string;
    domain?: MappingDomain;
    keyword?: string;
    page?: number;
    size?: number;
  }): Promise<ApiResponse<PageResult<CodeItemView>>> {
    return client.get<never, ApiResponse<PageResult<CodeItemView>>>('/mappings/code-items', {
      params,
    });
  },

  /** 发布一条映射（同键旧行自动失效）。 */
  publishMapping(req: PublishMappingReq): Promise<ApiResponse<MappingView>> {
    return client.post<PublishMappingReq, ApiResponse<MappingView>>('/mappings', req);
  },

  /** 当前生效映射分页（includeHistory=true 时回放历史行——含已停用/被替代的旧版本）。 */
  listMappings(params: {
    insurerCode?: string;
    domain?: MappingDomain;
    keyword?: string;
    includeHistory?: boolean;
    page?: number;
    size?: number;
  }): Promise<ApiResponse<PageResult<MappingView>>> {
    return client.get<never, ApiResponse<PageResult<MappingView>>>('/mappings', { params });
  },

  /** 停用映射（保留历史行）。 */
  disableMapping(id: string, reasonCode?: string): Promise<ApiResponse<MappingView>> {
    return client.post<unknown, ApiResponse<MappingView>>(
      `/mappings/${encodeURIComponent(id)}/disable`,
      null,
      { params: { reasonCode } },
    );
  },

  /** 未命中队列分页（可选按承保主体过滤；sortBy=occurCount 按出现次数降序，缺省按最近出现）。 */
  listMisses(params: {
    insurerCode?: string;
    status?: string;
    sortBy?: string;
    page?: number;
    size?: number;
  }): Promise<ApiResponse<PageResult<MissView>>> {
    return client.get<never, ApiResponse<PageResult<MissView>>>('/mappings/misses', { params });
  },

  /** 处置未命中：建立映射并关闭队列项。 */
  resolveMiss(id: string, req: PublishMappingReq): Promise<ApiResponse<MissView>> {
    return client.post<PublishMappingReq, ApiResponse<MissView>>(
      `/mappings/misses/${encodeURIComponent(id)}/resolve`,
      req,
    );
  },

  /** 忽略未命中（运营判定该码无需映射）。 */
  ignoreMiss(id: string, reason: string): Promise<ApiResponse<MissView>> {
    return client.post<unknown, ApiResponse<MissView>>(
      `/mappings/misses/${encodeURIComponent(id)}/ignore`,
      null,
      { params: { reason } },
    );
  },

  /** 解析保司码到标准码（试算；未命中会入队）。 */
  resolve(req: {
    insurerCode: string;
    domain: MappingDomain;
    rawCode: string;
    rawName?: string;
    disambiguationKey?: string;
    caseNo?: string;
  }): Promise<
    ApiResponse<{ status: string; standardCode?: string; mappingId?: string; reasonCode?: string; missRecorded: boolean }>
  > {
    return client.post<
      unknown,
      ApiResponse<{
        status: string;
        standardCode?: string;
        mappingId?: string;
        reasonCode?: string;
        missRecorded: boolean;
      }>
    >('/mappings/resolve', req);
  },

  /** 编辑承保主体（编码不可改——保单/映射的外键锚点）。 */
  updateInsurer(insurerCode: string, req: RegisterInsurerReq): Promise<ApiResponse<InsurerView>> {
    return client.post<RegisterInsurerReq, ApiResponse<InsurerView>>(
      `/mappings/insurers/${encodeURIComponent(insurerCode)}`,
      req,
    );
  },

  /** 主体启停/终止合作（target=ACTIVE/DISABLED/TERMINATED；不删行只改状态）。 */
  changeInsurerStatus(insurerCode: string, target: InsurerStatus): Promise<ApiResponse<InsurerView>> {
    return client.post<unknown, ApiResponse<InsurerView>>(
      `/mappings/insurers/${encodeURIComponent(insurerCode)}/status`,
      null,
      { params: { target } },
    );
  },

  /** 主体映射健康度（四域覆盖率 + 未命中数；覆盖率 CERT_TYPE 恒 -1）。 */
  mappingHealth(insurerCode: string, domain: MappingDomain): Promise<ApiResponse<MappingHealthRow>> {
    return client.get<never, ApiResponse<MappingHealthRow>>('/mappings/health', {
      params: { insurerCode, domain },
    });
  },

  /**
   * STP 闸门状态（映射质量→业务风险开关，按保司×域）。
   *
   * <p>任一条件不达标即 {@code allowAuto=false}：该保司×域不得自动理算，赔案须转人工。 条件明细随返回，前端直接渲染
   * 「为什么这单不能直通」，而不是只给一个布尔黑盒——运营据此知道该优先补哪类映射缺口。
   */
  stpGate(insurerCode: string, domain: MappingDomain): Promise<ApiResponse<StpGateRow>> {
    return client.get<never, ApiResponse<StpGateRow>>('/mappings/stp-gate', {
      params: { insurerCode, domain },
    });
  },

  /** 标准码别名列表（按域；标准码维度，跨保司生效）。 */
  listAliases(domain: MappingDomain): Promise<ApiResponse<AliasRow[]>> {
    return client.get<never, ApiResponse<AliasRow[]>>('/mappings/aliases', { params: { domain } });
  },

  /** 登记标准码别名（归并/更名）。 */
  addAlias(req: AddAliasReq): Promise<ApiResponse<AliasRow>> {
    return client.post<AddAliasReq, ApiResponse<AliasRow>>('/mappings/aliases', req);
  },

  /** 标准码拆分列表（按域；标准码维度，跨保司生效）。 */
  listSplits(domain: MappingDomain): Promise<ApiResponse<SplitRow[]>> {
    return client.get<never, ApiResponse<SplitRow[]>>('/mappings/splits', { params: { domain } });
  },

  /** 登记标准码拆分（1:N，父码解析时转人工）。 */
  addSplit(req: AddSplitReq): Promise<ApiResponse<SplitRow>> {
    return client.post<AddSplitReq, ApiResponse<SplitRow>>('/mappings/splits', req);
  },

  /** 停用标准码别名（保留行，解析不再自动归并）。 */
  disableAlias(id: string): Promise<ApiResponse<AliasRow>> {
    return client.delete<unknown, ApiResponse<AliasRow>>(`/mappings/aliases/${encodeURIComponent(id)}`);
  },

  /** 停用标准码拆分（保留行，解析不再据此父码转人工拆分）。 */
  disableSplit(id: string): Promise<ApiResponse<SplitRow>> {
    return client.delete<unknown, ApiResponse<SplitRow>>(`/mappings/splits/${encodeURIComponent(id)}`);
  },

  /** 字段-选项集绑定列表（平台基线 '*' + 指定保司专属；insurerCode 空 = 仅基线）。 */
  listFieldBindings(insurerCode?: string): Promise<ApiResponse<FieldBindingRow[]>> {
    return client.get<never, ApiResponse<FieldBindingRow[]>>('/mappings/field-bindings', {
      params: insurerCode ? { insurerCode } : {},
    });
  },

  /** 绑定/更新字段到选项集（已存在同 (fieldCode, insurerCode) 则覆盖更新）。 */
  bindField(req: BindFieldReq): Promise<ApiResponse<FieldBindingRow>> {
    return client.post<BindFieldReq, ApiResponse<FieldBindingRow>>('/mappings/field-bindings', req);
  },

  /**
   * Excel 批量导入映射（整批 validate-then-commit：任一行非法则整批拒绝，不产生半批数据）。
   *
   * <p>内容 SHA-256 指纹作幂等键：同一文件重复上传直接返回上次结果，不产生重复映射。
   */
  importMappings(insurerCode: string, domain: MappingDomain, file: File): Promise<ApiResponse<MappingImportResult>> {
    const form = new FormData();
    form.append('file', file);
    return client.post<unknown, ApiResponse<MappingImportResult>>(
      `/mappings/import?insurerCode=${encodeURIComponent(insurerCode)}&domain=${encodeURIComponent(domain)}`,
      form,
    );
  },

  /** 导入模板下载（xlsx；Blob 直下，见 exportPolicies 同款注释）。 */
  importTemplate(): Promise<Blob> {
    return client.get<never, Blob>('/mappings/import/template', { responseType: 'blob' });
  },
};

// ===================== 两段式覆盖（标准配置不动，覆盖项 DISABLED→ACTIVE 两段生效） =====================

/** 合并预览行：标准值实时取 + 覆盖值叠加 = 生效值。 */
export interface MergePreviewRow {
  /** 覆盖维度：limit_hospital_codes / limit_diagnosis_codes / FEE_RULE.<feeCode>。 */
  overrideField: string;
  standardValue: string;
  overrideValue: string;
  effectiveValue: string;
  /** STANDARD 无覆盖或未发布 / OVERRIDE 覆盖已生效。 */
  source: string;
  /** 覆盖行 ID（无覆盖为 null；按行停用需要它）。 */
  overrideId?: string;
  /** 覆盖行状态 DISABLED/ACTIVE（无覆盖为 null）。 */
  overrideStatus?: string;
}

/** 受影响保单数（发布确认页）。 */
export interface AffectedPoliciesView {
  bizIdentityCode: string;
  affectedCount: number;
}

/** 单行错误定位（后端 CodeMappingApplicationService.ImportRowError；field/rawRow 可能为空）。 */
export interface MappingImportRowError {
  rowNo: number;
  field: string;
  /** 真机契约字段名是 reason，不是 message。 */
  reason: string;
  rawRow: Record<string, string>;
}

/** Excel 导入结果（幂等：重复文件返回上次结果，created=0）。 */
export interface MappingImportResult {
  totalRows: number;
  createdCount: number;
  unchangedCount: number;
  failedCount: number;
  /** 版本 No（历史字段，保留兼容）。 */
  versionNo: string;
  /** 本次导入批次号（BATCH+yyyyMMdd+内容序号），同内容重传不变。 */
  batchNo?: string;
  errors: MappingImportRowError[];
}

export const coverageOverrideApi = {
  /** 创建/更新覆盖项（同维度唯一；已发布行须先停用再改）。 */
  upsert(req: {
    bizIdentityCode: string;
    coverageUuid: string;
    overrideField: string;
    overrideValue: string;
  }): Promise<ApiResponse<MergePreviewRow>> {
    return client.post<typeof req, ApiResponse<MergePreviewRow>>('/coverage-overrides', req);
  },

  /** 合并预览（只读；标准行实时 + 覆盖行叠加，"同步标准"无需写操作）。 */
  preview(bizIdentityCode: string, coverageUuid: string): Promise<ApiResponse<MergePreviewRow[]>> {
    return client.get<never, ApiResponse<MergePreviewRow[]>>('/coverage-overrides/preview', {
      params: { bizIdentityCode, coverageUuid },
    });
  },

  /** 受影响保单数（规则开关 ACTIVE 且挂该主体的保单）。 */
  affectedCount(bizIdentityCode: string): Promise<ApiResponse<AffectedPoliciesView>> {
    return client.get<never, ApiResponse<AffectedPoliciesView>>('/coverage-overrides/affected-count', {
      params: { bizIdentityCode },
    });
  },

  /** 发布该主体该责任的全部未发布覆盖项（DISABLED→ACTIVE）。 */
  publish(bizIdentityCode: string, coverageUuid: string): Promise<ApiResponse<number>> {
    return client.post<unknown, ApiResponse<number>>(
      `/coverage-overrides/publish?bizIdentityCode=${encodeURIComponent(bizIdentityCode)}&coverageUuid=${encodeURIComponent(coverageUuid)}`,
      null,
    );
  },

  /** 停用单条覆盖项（生效值回落标准）。 */
  disable(id: string): Promise<ApiResponse<void>> {
    return client.post<unknown, ApiResponse<void>>(`/coverage-overrides/${encodeURIComponent(id)}/disable`, null);
  },
};

/** 把后端分页信封的 total 归一成 number（后端 Long 序列化为字符串）。 */
export function toTotal(result: PageResult<unknown> | undefined): number {
  return normalizeTotal(result?.total);
}
