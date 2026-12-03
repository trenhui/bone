/**
 * 理算快照解析与展示口径（纯函数，无 React 依赖）。
 *
 * <p>后端把复算所需的责任参数、池级归因与诊断序列化进 `AdjustmentResult.snapshot`；
 * 明细行另有 `inputSnapshot`（JSON 字符串）。两处都是**历史数据 + 容错读取**场景：
 * 解析失败不能让整页崩，也不能把「未知」伪装成 0。这里统一提供宽松解析与展示映射，
 * 供可读结论组件和原 schema 适配层共用，避免两处各写一份解析产生口径漂移。
 */

/** 明细行 `inputSnapshot` 中由引擎写入的字段（旧数据可能只有 bucket/scope）。 */
export interface LineSnapshot {
  bucket?: string;
  bucketLabel?: string;
  scope?: string;
  ratioPercent?: number | null;
  /** 费用项标识：后端 Long 统一序列化为字符串；历史数值需在读取处 String() 归一。 */
  itemId?: string;
  itemName?: string;
  cappedBy?: string;
}

/** 顶层 `snapshot`：复算快照（VARCHAR(4000)，池级口径，不逐费用项展开）。 */
export interface FormulaSnapshot {
  liabilityUuid?: string;
  liabilityVersion?: string;
  payPercent?: number | null;
  ruleVersion?: string;
  deduct?: number;
  invoiceDeduct?: number;
  adjustDeduct?: number;
  deductibleKind?: string;
  deductibleTarget?: string;
  deductibleGranularity?: string;
  deductibleBasis?: string;
  deductibleBefore?: number;
  deductibleUsedBefore?: number;
  limit?: number;
  limitUsedBefore?: number;
  dailyLimit?: number;
  dailyBasis?: string;
  dailyUsedBefore?: number;
  dailyWindow?: string | null;
  dailyRemaining?: number | null;
  catalogCode?: string;
  catalogAsOf?: string | null;
  catalogExcludedCount?: number;
  catalogExcludedAmount?: number;
  accumulationAvailable?: boolean;
  socialOnly?: boolean;
  base?: number;
  selfPay1Total?: number;
  afterDeduct?: number;
  ratioPayout?: number;
  occupied?: number;
  feeRemain?: number;
  total?: number;
  zeroReason?: string;
  pools?: Record<string, { inScope?: number; outOfScope?: number }>;
  ratioHits?: string[];
  deductibleBranches?: string[];
  quotaSteps?: unknown[];
  grouping?: {
    basis?: string;
    occurrenceLimit?: number;
    groups?: number;
    singleInvoiceProvable?: boolean;
    dimensions?: string[];
    degraded?: string[];
  };
  diagnostics?: string[];
  lines?: Array<{ bucket?: string; calc?: number; deduct?: number; ratio?: number; payout?: number }>;
  /** 引擎快照键名就是 `valid`（有效金额）；加引号声明它是 JSON 键、非标识符，避免 ID 型门禁误判（valid 恰好以 id 结尾）。 */
  items?: Array<{ item?: string; 'valid'?: number; inScope?: boolean }>;
}

/** 宽松解析 JSON 对象：坏数据返回 null，绝不让展示页因为历史脏数据白屏。 */
export function parseJsonObject<T>(raw?: string | null): T | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as T) : null;
  } catch {
    return null;
  }
}

export function parseLineSnapshot(raw?: string | null): LineSnapshot {
  return parseJsonObject<LineSnapshot>(raw) ?? {};
}

export function parseFormulaSnapshot(raw?: string | null): FormulaSnapshot | null {
  return parseJsonObject<FormulaSnapshot>(raw);
}

/** 医保内外（引擎写 `IN` / `OUT`）。 */
export const SCOPE_LABEL: Record<string, string> = { IN: '医保内', OUT: '医保外' };

/** 责任分层范围：仅医保内 / 含医保外。避免把布尔 `socialOnly` 原样上屏。 */
export const SOCIAL_ONLY_LABEL: Record<string, string> = {
  true: '仅医保内费用',
  false: '含医保外费用',
};

const DEDUCTIBLE_LABELS: Record<string, Record<string, string>> = {
  deductibleKind: {
    ABSOLUTE: '绝对免赔（符合条件即扣）',
    RELATIVE: '相对免赔（达门槛不扣）',
  },
  deductibleTarget: {
    CALCULATED_AMOUNT: '先按比例、再扣免赔',
    INVOICE_AMOUNT: '先扣免赔、再按比例',
  },
  deductibleGranularity: {
    LIABILITY: '责任级合并扣减',
    FEE_TYPE: '按费用类型分别扣减',
  },
  deductibleBasis: {
    ANNUAL: '按保单年度累计',
    PER_CLAIM: '按次独立（不累计）',
    PER_DAY: '按天累计',
  },
};

/**
 * 免赔受控码 → 业务中文；未知码回退原码（降级可见，不编造语义）。
 * 用 `kind` 区分四类同名字段，避免 `ANNUAL` 同时命中 basis / 其他枚举。
 */
export function deductibleLabel(kind: keyof typeof DEDUCTIBLE_LABELS, code?: string): string {
  if (!code) return '未配置';
  return DEDUCTIBLE_LABELS[kind][code] ?? code;
}

/**
 * 行快照里的 `ratioPercent` 是百分数（引擎落库 90 即 90%，不是 0~1 小数），展示层不得再乘 100。
 */
export function formatRatioPercent(value?: number | null): string {
  return value == null ? '-' : `${Number(value).toFixed(2)}%`;
}

/** 费用池英文码 → 业务中文；未知码保留原码，避免把新池名吞掉。 */
const BUCKET_LABEL: Record<string, string> = {
  REASONABLE: '合理金额',
  SELF_PAY_2: '自付二',
  TOTAL_SELF_PAY: '总自费',
  CUSTOM: '自定义费用',
};

/**
 * 引擎 `ratioHits` 形如 `REASONABLE=90%(统一比例)`；原样上屏是英文码，业务读不懂。
 * 转成「合理金额 按 90.00%（统一比例）」；未知格式原样返回，保持可追溯。
 */
export function formatRatioHits(hits?: string[] | null): string {
  if (!hits?.length) return '';
  return hits
    .map((hit) => {
      const matched = /^([A-Z][A-Z0-9_]*)=(-?[\d.]+)%(?:\((.*)\))?$/.exec(hit);
      if (!matched) return hit;
      const [, bucket, percent, note] = matched;
      const bucketLabel = BUCKET_LABEL[bucket] ?? bucket;
      const percentText = Number.isFinite(Number(percent))
        ? `${Number(percent).toFixed(2)}%`
        : `${percent}%`;
      return `${bucketLabel} 按 ${percentText}${note ? `（${note}）` : ''}`;
    })
    .join('；');
}
