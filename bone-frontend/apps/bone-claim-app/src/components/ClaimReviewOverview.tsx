/**
 * 案件审核工作台（案件 360 · overview）。
 *
 * <p>信息架构对标 Guidewire ClaimCenter / Duck Creek 的单案视图与 SAP Fiori 1-1-3：
 * 首屏只回答「下一步做什么 / 有什么坑 / 哪些已核对」，原始字段按审核顺序分组折叠，
 * 费用原表与 AI 披露保留在下方供逐字段追溯。
 *
 * <p>边界：本组件**不调用任何决策写接口**。终审必须在核赔工作台执行（幂等键、拒赔五要素、
 * 双人复核、token 主体校验都在那里）；这里只做风险事实呈现与带案件上下文的导航。
 * 金额口径沿用后端字段，不在此重算；风险信号只翻译已取得的事实，缺失上游显示「不可判断」。
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactElement } from 'react';
import {
  Alert, Button, Card, Checkbox, Collapse, Descriptions, Segmented, Skeleton,
  Space, Table, Tag, Tooltip, Typography, theme,
} from 'antd';
import { ArrowRightOutlined, InfoCircleOutlined, WarningOutlined } from '@ant-design/icons';
import { AuthButton } from '@bone/ui';
import { claimApi } from '../services/claimApi';
import type { ClaimSearchHit } from '../services/aiFeedback';
import type {
  AdjustmentResult, ClaimStakeholder, ClaimWithItemsProjection, EvidenceResp, GapDisposition,
  GapDispositionKind, ItemCategory, QuotaSummary, TaskSummary,
} from '../services/types';
import { AsyncBoundary } from './AsyncBoundary';
import { AiSuggestionCard } from './AiSuggestionCard';
import { PolicyNoLink } from './PolicyNoLink';
import { MoneyText } from './Money';
import { EvidenceImage, isPreviewableImage, type EvidenceImageFailure } from './EvidenceImage';
import { StakeholderProfileModal } from './StakeholderProfileModal';
import { buildReadableAdjustment } from './AdjustmentReadableSummary';
import { readableTextColor } from './a11yColor';
import { formatMoney } from '../services/money';
import { claimStatusMeta } from '../services/claimStatus';
import { PERMISSIONS } from '../constants/permissions';
import { buildCaseDeepLink, type CaseTab } from '../workbench/caseDeepLinks';
import { parseFormulaSnapshot } from '../services/adjustmentSnapshot';
import { SIGN_IMPORT_PLACEHOLDER_CODE } from '../services/reviewSignals';
import {
  RISK_LEVEL_COLOR, RISK_LEVEL_LABEL, adjustRatioNote, buildEvidenceDigest,
  buildReviewDigest, buildReviewSignals, buildStoryline, computeRiskScore, nextReviewStep,
  slaRemaining, stageDoneCount, stageProgress,
  type ReviewSignal,
} from '../services/reviewSignals';
import type { CaseTabHealth } from '../cases/caseHealth';

/** WCAG 2.2：链接型按钮视觉小，点击区不得小于 24×24。 */
const A11Y_CLICK_TARGET = { minWidth: 24, minHeight: 24 };

const ITEM_CATEGORY_LABEL: Record<ItemCategory, string> = {
  DRUG: '药品',
  SERVICE: '诊疗服务',
  EXAM: '检查检验',
  MATERIAL: '医用材料',
};

/**
 * 首屏只放「审核必看」的核心单证：身份证件 / 发票 / 病历。
 *
 * <p>TPA 审核最耗时的是看图核票，概览页此前完全没有影像，等于把主任务藏在二级 Tab。
 * 这里只做缩略图与状态角标，内容认定仍在材料页完成。
 */
const CORE_DOC_LABEL: Record<string, string> = {
  ID_CARD: '身份证件',
  INVOICE: '发票',
  MEDICAL_RECORD: '病历/就诊记录',
};

/**
 * 常见案件类型只做**已知码**翻译，未知码原样显示。
 *
 * <p>审核员不该先背枚举才能读懂案件；但没有字典时也不能猜成一个看似正常的中文业务名。
 */
const CLAIM_TYPE_LABEL: Record<string, string> = {
  OUTPATIENT: '门诊',
  INPATIENT: '住院',
  EMERGENCY: '急诊',
  CLINIC: '门诊',
  HOSPITALIZATION: '住院',
};

function shortText(value: string | null | undefined, fallback = '—'): string {
  return value && value.trim() ? value.trim() : fallback;
}

function claimTypeLabel(value: string | null | undefined): string {
  if (!value || !value.trim()) return '—';
  return CLAIM_TYPE_LABEL[value.trim().toUpperCase()] ?? value.trim();
}

/** 来源系统码 → 业务名。未登记码原样显示，不猜业务名。 */
const SOURCE_SYSTEM_LABEL: Record<string, string> = {
  PK_TPA: 'TPA 直连',
  PK_TPA_SAAS: 'TPA 直连',
};

function sourceSystemLabel(value: string | null | undefined): string {
  const raw = shortText(value);
  if (raw === '—') return raw;
  return SOURCE_SYSTEM_LABEL[raw.toUpperCase()] ?? raw;
}

/** 案件速览字段：标签固定、值可截断，完整值保留在 title 供审计核对。 */
function SummaryField({ label, value, detail }: {
  label: string; value: ReactElement | string; detail?: string;
}): ReactElement {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ color: 'var(--claim-text-secondary)', fontSize: 11.5, marginBottom: 2 }}>{label}</div>
      <div
        title={detail}
        style={{
          fontSize: 13, color: 'var(--claim-text)', fontWeight: 500,
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}
      >
        {value}
      </div>
    </div>
  );
}

/**
 * 干系人一行文本（出险人 / 领款人 / 受益人）。
 *
 * <p>三个状态必须分开：取数失败说「读取失败」、还在读取说「读取中」、确实是空才说「未登记」。
 * 把前两者写成「未登记」，审核员会当成案件缺件去发起补件——这是最容易被忽略的假事实。
 *
 * <p>同名时补证件尾号：受益人清单里出现两个「受益人二」时，只显示姓名等于没区分（真实数据就有）。
 */
function partyText(rows: ClaimStakeholder[], loaded: boolean, pending: boolean): string {
  if (!loaded) return pending ? '读取中…' : '读取失败';
  if (rows.length === 0) return '未登记';
  const nameCount = new Map<string, number>();
  rows.forEach((r) => nameCount.set(r.name, (nameCount.get(r.name) ?? 0) + 1));
  return rows
    .map((r) => {
      const dup = (nameCount.get(r.name) ?? 0) > 1 && r.idNoMasked
        ? `（尾号${r.idNoMasked.slice(-4)}）`
        : '';
      const relation = r.relation ? `（${r.relation}）` : '';
      const share = r.benefitPercentage ? `（份额 ${r.benefitPercentage}）` : '';
      return `${r.name || '—'}${relation}${share}${dup}`;
    })
    .join('、');
}

/**
 * TPA 上游状态码 → 业务语。只登记已确认的码；未登记的原值原样返回，禁止猜测中文名。
 * 原值始终保留在 tooltip，供与上游系统逐字核对。
 */
const EXTERNAL_STATUS_LABELS: Record<string, string> = {
  REVIEWING: '待复核',
  APPROVED: '已通过',
  REJECTED: '已拒赔',
  PENDING: '待处理',
};

function externalStatusLabel(raw?: string | null): string {
  if (!raw) return '—';
  return EXTERNAL_STATUS_LABELS[raw] ?? raw;
}

/**
 * 补录按钮上的人名：同案重名时补证件尾号，避免 5 个同名「补录」按钮让审核员猜对应谁。
 * 与 partyText 的重名口径同源（同一份清单、同一个尾号截取规则），不让两处显示不一致。
 */
function profileButtonLabel(rows: ClaimStakeholder[], row: ClaimStakeholder): string {
  const name = row.name || '未命名';
  const dup = rows.filter((r) => r.name === row.name).length > 1 && row.idNoMasked
    ? `·尾号${row.idNoMasked.slice(-4)}`
    : '';
  return `${name}${dup}`;
}

/**
 * 干系人明细（悬停可见）：逐人给证件、关系、账户与受领约定，供审核与影像逐字核对。
 *
 * 关系三视角（与出险人/主被保人/受益人）分别列出：同一个人在不同基准下关系不同，压成一个值会丢事实。
 * 份额只是合同权利的记录，明确标注「不参与分账」，避免审核员误以为系统已按份额拆好出金金额。
 */
function partyDetail(rows: ClaimStakeholder[], label: string): string {
  if (rows.length === 0) return `${label}：本案件未登记。`;
  return rows
    .map((r) => {
      const parts = [`${label}：${r.name || '—'}`];
      if (r.idNoMasked) parts.push(`证件 ${r.idNoMasked}`);
      if (r.relation) parts.push(`关系（被保人）${r.relation}`);
      if (r.relationToInsured) parts.push(`与出险人 ${r.relationToInsured}`);
      if (r.relationToApplicant) parts.push(`与主被保人 ${r.relationToApplicant}`);
      if (r.relationToBeneficiary) parts.push(`与受益人 ${r.relationToBeneficiary}`);
      if (r.accountMasked) parts.push(`账户 ${r.accountMasked}`);
      if (r.benefitPercentage) parts.push(`受益份额 ${r.benefitPercentage}（仅登记，不参与分账）`);
      if (r.businessName) parts.push(`对公主体 ${r.businessName}`);
      if (r.businessLegalPerson) parts.push(`法定代表人 ${r.businessLegalPerson}`);
      return parts.join('｜');
    })
    .join('\n');
}

/** 锚点 → 结构化事实分组 key：跳转前必须展开分组，否则 rc-collapse 未挂载子节点。 */
const FACT_GROUP_BY_ANCHOR: Record<string, string> = {
  'claim-policy': 'policy',
  'claim-compliance': 'compliance',
};

/** 页内导航只保留 5 个主区块：22 个首屏按钮已偏多，AI 与清单紧邻风险，不值得再占两个入口。 */
const NAV_SECTIONS: Array<[string, string]> = [
  ['claim-decision', '决策'],
  ['claim-risk', '风险'],
  ['claim-facts', '事实'],
  ['claim-fee-detail', '费用'],
  ['claim-related-cases', '关联'],
];

/**
 * OCR 置信度三档：只对后端**确实给出**的数值分档；缺失一律不判档。
 *
 * <p>不能把「未提供」显示成「高置信」——那会让审核员跳过本该人看的模糊件。
 * 后端口径是 0~1（材料页按 ×100 展示），此处对历史 >1 的百分数做一次容错归一。
 */
function ocrConfidenceTier(value?: number | null): { label: string; color: string } | null {
  if (value == null || !Number.isFinite(value)) return null;
  const normalized = value > 1 ? value / 100 : value;
  if (normalized >= 0.9) return { label: '置信度高', color: 'green' };
  if (normalized >= 0.7) return { label: '置信度中', color: 'orange' };
  return { label: '置信度低', color: 'red' };
}

const TONE_META: Record<ReviewSignal['tone'], { label: string; color: string }> = {
  block: { label: '阻断', color: 'red' },
  review: { label: '需核实', color: 'orange' },
  notice: { label: '提示', color: 'blue' },
};

/** 后端 currentOwnerRole 的人类可读名；未知值原样返回，不猜成某个岗位。 */
const OWNER_ROLE_LABEL: Record<string, string> = {
  INTAKE: '受理岗',
  PRE_EXAM: '初审岗',
  ADJUST: '理算岗',
  REVIEW: '核赔岗',
  FUND: '资金岗',
  APPEAL: '申诉岗',
  COMPLIANCE: '合规岗',
  NONE: '无在办环节',
};

/**
 * 缺口的责任岗位。
 *
 * <p>优先级：后端派生字段 > 信号目标的环节推断 > 「—」。
 * 后端 currentOwnerRole 是**当前案件环节**的责任岗；单条信号若明确指向别的作业页
 * （material→初审、adjust→理算、fund→资金），按信号目标更精确。两者都不知时显示「—」，
 * 不写「待分配」——那会被读成「有人在等认领」，而流程自查项本来就没有作业归属。
 */
function signalOwner(signal: ReviewSignal, currentOwnerRole?: string | null): string {
  const byTarget: Record<string, string> = {
    material: '初审岗', adjust: '理算岗', fund: '资金岗', trace: '核赔岗',
    appeal: '核赔岗', suspend: '合规岗',
  };
  const byAnchor: Record<string, string> = {
    'claim-fee-detail': '理算岗',
    'claim-related-cases': '核赔岗',
    'claim-compliance': '合规岗',
    'claim-policy': '初审岗',
  };
  if (signal.id === 'consent-missing' || signal.id === 'consent-withdrawn' || signal.id === 'hang-up') return '合规岗';
  if (signal.id === 'related-cases') return '核赔岗';
  if (signal.tab && byTarget[signal.tab]) return byTarget[signal.tab];
  if (signal.anchor && byAnchor[signal.anchor]) return byAnchor[signal.anchor];
  if (currentOwnerRole && OWNER_ROLE_LABEL[currentOwnerRole]) return OWNER_ROLE_LABEL[currentOwnerRole];
  return '—';
}

/**
 * 风险行视觉：仅靠彩色标签不足以让风险「跳出来」，按等级加左侧色条与浅底，
 * 扫读时阻断/需核实能第一眼定位；提示级保持白底，避免整块泛彩造成审核疲劳。
 */
const SIGNAL_ROW_STYLE: Record<ReviewSignal['tone'], CSSProperties> = {
  block: { background: 'var(--claim-fill)', borderLeft: '3px solid var(--claim-error)' },
  review: { background: 'var(--claim-fill)', borderLeft: '3px solid var(--claim-warning)' },
  notice: { background: 'transparent', borderLeft: '3px solid transparent' },
};

interface AugmentData {
  adjust: AdjustmentResult | null;
  evidences: EvidenceResp[];
  quota: QuotaSummary | null;
  /** 出险人 / 领款人 / 受益人：1:N，独立端点取数，不混进案件头投影。 */
  stakeholders: ClaimStakeholder[];
  adjustLoaded: boolean;
  evidencesLoaded: boolean;
  quotaLoaded: boolean;
  stakeholdersLoaded: boolean;
}

const EMPTY_AUGMENT: AugmentData = {
  adjust: null, evidences: [], quota: null, stakeholders: [],
  adjustLoaded: false, evidencesLoaded: false, quotaLoaded: false, stakeholdersLoaded: false,
};

/** 页面已掌握的 Tab 取数健康度；只报告真实观测到的状态，不猜测未取数的 Tab。 */
export type { CaseTabHealth } from '../cases/caseHealth';

export interface ClaimReviewOverviewProps {
  claimId: string;
  head?: ClaimWithItemsProjection;
  feeItems: ClaimWithItemsProjection[];
  /** 已有真实费用时被排除的签收占位行（仅用于折叠审计）。 */
  hiddenPlaceholders: ClaimWithItemsProjection[];
  /** 只有占位行、尚未补录真实费用。 */
  placeholderOnly: boolean;
  feeAmountSum: number;
  feeValidSum: number;
  feeValidKnown: boolean;
  amountMismatch: boolean;
  validMismatch: boolean;
  slaOverdue: boolean;
  legalOverdue: boolean;
  loading: boolean;
  error: string | null;
  notFound: boolean;
  historyHits: ClaimSearchHit[];
  historyLoading: boolean;
  historyError: string | null;
  onHistoryRetry: () => void;
  /** 案件详情失败时的重试（由案件页重载取数）。 */
  onCaseRetry?: () => void;
  /** 概览已取到的案件/理算/影像/额度状态上抛给 Tab 角标。 */
  onDataHealthChange?: (health: CaseTabHealth) => void;
  onNavigateTab: (tab: CaseTab) => void;
  onNavigateCase: (claimId: string) => void;
  onRevokeConsent: () => void;
}

interface ChecklistItem {
  id: string;
  label: string;
  detail: string;
  tab?: CaseTab;
  anchor?: string;
}

/** 审核核对清单：只帮助排列个人作业顺序，勾选不写后端、不构成审批结论。 */
const CHECKLIST: ChecklistItem[] = [
  { id: 'docs', label: '核心单证齐备', detail: '身份证件 / 发票 / 病历', tab: 'material' },
  { id: 'ocr', label: '影像清晰且解析完成', detail: 'OCR 与核验状态逐张确认', tab: 'material' },
  { id: 'amount', label: '费用与申请金额一致', detail: '核减与自付口径已核对', anchor: 'claim-fee-detail' },
  { id: 'adjust', label: '理算归因可解释', detail: '比例 / 免赔 / 限额四步核对', tab: 'adjust' },
  { id: 'fund', label: '资金预占与理算一致', detail: '结算单与冻结金额核对', tab: 'fund' },
  { id: 'related', label: '关联案件已排查', detail: '是否重复报案 / 同次出险', anchor: 'claim-related-cases' },
];

function checklistKey(claimId: string): string {
  return `claim-review-checklist:${claimId}`;
}

/** 「稍后处理」的本机跳过清单：只调度顺序，不改变风险事实，也不写后端。 */
function deferredKey(claimId: string): string {
  return `claim-review-deferred:${claimId}`;
}

function readDeferred(claimId: string): string[] {
  try {
    const raw = sessionStorage.getItem(deferredKey(claimId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** 服务端 gapKey（{claimId}:signal:{signalId}）取回信号 ID；清单项不参与「稍后」排序。 */
function gapKeyToSignalId(gapKey: string): string | null {
  const marker = ':signal:';
  const idx = gapKey.indexOf(marker);
  return idx >= 0 ? gapKey.slice(idx + marker.length) : null;
}

function readChecklist(claimId: string): string[] {
  try {
    const raw = sessionStorage.getItem(checklistKey(claimId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

function unpack<T>(result: PromiseSettledResult<{ code?: number; data?: T | null }>): T | null {
  if (result.status !== 'fulfilled') return null;
  return result.value?.code === 200 ? result.value.data ?? null : null;
}

/**
 * 复制到剪贴板：优先 async Clipboard API，不可用（非安全上下文 / 权限拒绝）时降级到
 * textarea + execCommand；两条路径都失败返回 false，由调用方如实提示，绝不谎称已复制。
 */
/** 金额流向节点：标签在上、金额在下，accent 用于强调「应付/冻结」终点。 */
/**
 * 金额链节点：标签 / 金额 / 口径注解三行。
 *
 * <p>合并前同一组金额既渲染 4 张卡片又渲染一条流向条，同一事实以两种编码各出现一次，
 * 首屏被重复信息占满。现在只保留这一处：金额用最大字号，注解解释口径，箭头解释变化。
 */
function FlowNode({ label, value, note, accent, hint }: {
  label: string; value: string; note?: string; accent?: boolean; hint?: string;
}): ReactElement {
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', lineHeight: 1.3, minWidth: 0 }}>
      <span style={{ color: 'var(--claim-text-secondary)', fontSize: 12 }}>
        {label}
        {/* 口径说明：核定/理算/冻结三个金额最容易被混读，点开即可看到各自定义 */}
        {hint ? (
          <Tooltip title={hint}>
            <span
              aria-label={`${label}口径说明`}
              style={{ marginLeft: 4, cursor: 'help', color: 'var(--claim-text-tertiary)', fontSize: 12 }}
            >
              ⓘ
            </span>
          </Tooltip>
        ) : null}
      </span>
      <span style={{ fontWeight: 600, color: accent ? 'var(--claim-accent)' : 'var(--claim-text)', fontSize: 20, whiteSpace: 'nowrap' }}>
        {value}
      </span>
      {note ? <span style={{ color: 'var(--claim-text-secondary)', fontSize: 11.5, whiteSpace: 'nowrap' }}>{note}</span> : null}
    </span>
  );
}

/** 金额流向箭头：上方为差值说明（核减/比例/预占），下方为箭头。 */
function FlowArrow({ note }: { note: string }): ReactElement {
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', color: 'var(--claim-text-secondary)', minWidth: 52 }}>
      <span style={{ fontSize: 10, whiteSpace: 'nowrap' }}>{note}</span>
      <span style={{ fontSize: 15, lineHeight: 1 }}>→</span>
    </span>
  );
}

/** 两个金额之间的差额说明：只在 from 有值且大于 to 时显示核减额，否则「无核减/—」。 */
function diffNote(from: number | null | undefined, to: number | null | undefined, word: string): string {
  if (from == null || to == null) return '—';
  const d = Number(from) - Number(to);
  return d > 0.01 ? `${word} ¥${d.toFixed(2)}` : '无核减';
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 继续降级
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function ClaimReviewOverview(props: ClaimReviewOverviewProps): ReactElement {
  const {
    claimId, head, feeItems, hiddenPlaceholders, placeholderOnly,
    feeAmountSum, feeValidSum, feeValidKnown,
    amountMismatch, validMismatch, slaOverdue, legalOverdue,
    loading, error, notFound,
    historyHits, historyLoading, historyError, onHistoryRetry, onCaseRetry, onDataHealthChange,
    onNavigateTab, onNavigateCase, onRevokeConsent,
  } = props;

  /** 理算 / 影像 / 额度是审核视角的增强事实；任一失败都降级为「不可判断」，不阻断案件事实展示。 */
  const [augment, setAugment] = useState<AugmentData>(EMPTY_AUGMENT);
  const [reloadKey, setReloadKey] = useState(0);
  /** AI 卡的读取失败上抛到此处，与案件/关联案件合并成一条页面级事故条。 */
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiRetrySignal, setAiRetrySignal] = useState(0);
  /** 缩略图 404 是对象本体缺失，不是文件服务故障；聚合计数后只提示一次。 */
  const [missingImageRefs, setMissingImageRefs] = useState<ReadonlySet<string>>(() => new Set());
  const handleImageFailure = useCallback((fileRef: string | undefined, kind: EvidenceImageFailure) => {
    if (kind !== 'missing' || !fileRef) return;
    setMissingImageRefs((prev) => prev.has(fileRef) ? prev : new Set(prev).add(fileRef));
  }, []);
  /** 增强事实的读取时刻：审核结论有时效性，交接时要能说清「这是几点的事实」。 */
  const [factsAt, setFactsAt] = useState<number | null>(null);
  /**
   * 事实年龄：页面常驻不刷新时，「读取于 15:38」会越来越像「当前状态」。
   * 每 30 秒重算一次并显式提示过期，避免拿旧事实做新决定。
   */
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let alive = true;
    setAugment(EMPTY_AUGMENT);
    setMissingImageRefs(new Set());
    setFactsAt(null);
    const latest = claimApi.adjustApi?.latest?.(claimId);
    const list = claimApi.evidenceApi?.list?.(claimId);
    const quota = claimApi.quotaApi?.get?.(claimId);
    const parties = claimApi.stakeholderApi?.list?.(claimId);
    Promise.allSettled([
      latest ?? Promise.reject(new Error('理算接口不可用')),
      list ?? Promise.reject(new Error('影像接口不可用')),
      quota ?? Promise.reject(new Error('额度接口不可用')),
      parties ?? Promise.reject(new Error('干系人接口不可用')),
    ]).then(([adjustRes, evidenceRes, quotaRes, partiesRes]) => {
      if (!alive) return;
      setAugment({
        adjust: unpack<AdjustmentResult>(adjustRes),
        evidences: unpack<EvidenceResp[]>(evidenceRes) ?? [],
        quota: unpack<QuotaSummary>(quotaRes),
        stakeholders: unpack<ClaimStakeholder[]>(partiesRes) ?? [],
        adjustLoaded: adjustRes.status === 'fulfilled' && adjustRes.value?.code === 200,
        evidencesLoaded: evidenceRes.status === 'fulfilled' && evidenceRes.value?.code === 200,
        quotaLoaded: quotaRes.status === 'fulfilled' && quotaRes.value?.code === 200,
        stakeholdersLoaded: partiesRes.status === 'fulfilled' && partiesRes.value?.code === 200,
      });
      setFactsAt(Date.now());
    });
    return () => { alive = false; };
  }, [claimId, reloadKey]);

  const [checked, setChecked] = useState<string[]>(() => readChecklist(claimId));
  useEffect(() => {
    try { sessionStorage.setItem(checklistKey(claimId), JSON.stringify(checked)); } catch { /* 隐私模式下不持久化 */ }
  }, [claimId, checked]);
  useEffect(() => { setChecked(readChecklist(claimId)); }, [claimId]);

  /** 案件头读取失败（非「读取中」）：风险结论的前提缺失，必须显式标为不可判断。 */
  const headLoadFailed = !loading && !head && Boolean(error);
  /** 首次加载中：事实尚未到达，同样不能用 0 冒充结论。 */
  const factsPending = loading && !head;
  const factsUnavailable = headLoadFailed || factsPending;
  /** 事实年龄：5 分钟视为过期，与「审核结论有时效性」的口径一致。 */
  const factsAgeMs = factsAt == null ? null : Math.max(0, clock - factsAt);
  const factsStale = factsAgeMs != null && factsAgeMs >= 5 * 60_000;
  const factsAgeText = factsAgeMs == null
    ? ''
    : factsAgeMs < 60_000 ? '刚刚' : `${Math.floor(factsAgeMs / 60_000)} 分钟前`;

  /**
   * 同一熔断会在案件头、AI 披露、关联案件各画一条红条：三条都在说「上游不可用」，
   * 却没有统一的因果与处置入口。合并为一条事故条，但保留每个区域各自的重试按钮。
   * `notFound` 是服务端明确答复，不属于事故，单独保留提示。
   */
  const incidents = [
    ...(error && !notFound ? [{
      key: 'case', label: '案件详情', message: error, retry: onCaseRetry,
    }] : []),
    ...(aiError ? [{
      key: 'ai', label: 'AI 参与事实', message: aiError,
      retry: () => setAiRetrySignal((n) => n + 1),
    }] : []),
    ...(historyError ? [{
      key: 'history', label: '关联案件', message: historyError, retry: onHistoryRetry,
    }] : []),
    // 干系人（出险人/领款人/受益人）取数失败：不能把「读不到」显示成「没有登记领款人」，
    // 那会让审核员以为案件缺件而发起补件。
    ...(factsAt != null && !augment.stakeholdersLoaded ? [{
      key: 'stakeholders', label: '出险人 / 领款人 / 受益人',
      message: '干系人清单读取失败，人员信息当前不可判断',
      retry: () => setReloadKey((k) => k + 1),
    }] : []),
  ];
  const hasIncident = incidents.length > 0;

  /**
   * Tab 角标只消费这里已经取到的四类状态；申诉/挂起/质检/trace 各自有独立取数，
   * 不在概览里重复发请求、也不伪造「健康」状态。
   */
  useEffect(() => {
    if (!onDataHealthChange) return;
    const stateOf = (loaded: boolean): 'loading' | 'error' | 'ok' =>
      factsAt == null ? 'loading' : loaded ? 'ok' : 'error';
    onDataHealthChange({
      overview: loading ? 'loading' : headLoadFailed ? 'error' : head ? 'ok' : undefined,
      material: stateOf(augment.evidencesLoaded),
      adjust: stateOf(augment.adjustLoaded),
      fund: stateOf(augment.quotaLoaded),
    });
  }, [onDataHealthChange, loading, headLoadFailed, head, factsAt,
    augment.evidencesLoaded, augment.adjustLoaded, augment.quotaLoaded]);
  const signals = useMemo(() => buildReviewSignals({
    head, headLoadFailed, feeItems, feeAmountSum, feeValidSum, feeValidKnown,
    amountMismatch, validMismatch, slaOverdue, legalOverdue,
    ...augment,
    relatedCount: historyHits.length,
  }), [head, headLoadFailed, feeItems, feeAmountSum, feeValidSum, feeValidKnown, amountMismatch,
    validMismatch, slaOverdue, legalOverdue, augment, historyHits.length]);

  const step = useMemo(
    () => nextReviewStep(head?.status, Boolean(augment.adjust)),
    [head?.status, augment.adjust],
  );
  /**
   * 阶段进度与结论句必须同源：以前阶段条读 `stageIndex(status)`、结论句另算一套，
   * 结果同一屏出现「已初审」徽标与「当前处于初审环节·已完成理算」两句互斥事实。
   */
  const stage = useMemo(
    () => stageProgress(head?.status, Boolean(augment.adjust)),
    [head?.status, augment.adjust],
  );
  const riskScore = useMemo(
    () => computeRiskScore(signals.counts, signals.signals),
    [signals],
  );
  const sla = useMemo(() => slaRemaining(head?.slaDueAt), [head?.slaDueAt]);
  /** 页内导航当前位置：长页面只给跳转、不给方位感，等于把「我在哪」丢给用户自己记。 */
  const [activeSection, setActiveSection] = useState('claim-decision');
  useEffect(() => {
    // jsdom 无 IntersectionObserver：测试环境跳过，页面行为不变
    if (!head || typeof IntersectionObserver === 'undefined') return;
    const elements = NAV_SECTIONS
      .map(([id]) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActiveSection(visible[0].target.id);
    }, { rootMargin: '-96px 0px -65% 0px', threshold: 0 });
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [head]);
  /** 已停留时长：TPA 按 SLA 计件，「这单还能放多久」必须和剩余工时同屏可见。 */
  const elapsed = useMemo(() => {
    if (!head?.createdAt) return null;
    const ms = Date.now() - new Date(head.createdAt).getTime();
    if (!Number.isFinite(ms) || ms < 0) return null;
    const hours = ms / 3_600_000;
    // 天数取整：「235.6 天」是伪精度，审核员只需要知道积压了多久
    return {
      text: hours >= 24 ? `${Math.floor(hours / 24)} 天` : `${hours.toFixed(1)} 小时`,
      // 超过 30 天仍停在原环节属作业积压，不能继续用灰色小字埋掉
      stale: hours >= 24 * 30,
    };
  }, [head?.createdAt]);
  /**
   * 一句话结论：交接、写工单、口述时直接可用。
   * 增强事实未读完时只说环节与「读取中」，绝不把「没取到」说成「没有」。
   */
  const storyline = useMemo(() => buildStoryline({
    head,
    adjust: augment.adjust,
    quota: augment.quota,
    counts: signals.counts,
    sla,
    factsLoaded: augment.adjustLoaded && augment.quotaLoaded,
  }), [head, augment.adjust, augment.quota, augment.adjustLoaded, augment.quotaLoaded, signals.counts, sla]);
  /** 核对清单里第一个未勾选项：给审核员一个「下一项」直达入口，减少来回找。 */
  const nextUnchecked = useMemo(
    () => CHECKLIST.find((i) => !checked.includes(i.id)) ?? null,
    [checked],
  );
  const snap = useMemo(() => parseFormulaSnapshot(augment.adjust?.snapshot), [augment.adjust?.snapshot]);
  /** 理算结论：复用核赔页的可读模型，口径只有一份；概览只取「一句话 + 例外项」，不复制四步与明细。 */
  const adjustModel = useMemo(
    () => (augment.adjust ? buildReadableAdjustment(augment.adjust) : null),
    [augment.adjust],
  );
  const { token } = theme.useToken();
  /**
   * 关联案件摘要：这一区对审核的唯一作用是回答「有没有重复报案」，一句话能答完。
   * 明细表格降级为按需展开，避免 9 行表格把首屏推走。只在有数据时生成，不猜测。
   */
  const historySummary = useMemo(() => {
    if (!historyHits.length) return '';
    const byStatus = new Map<string, number>();
    historyHits.forEach((h) => {
      const key = h.status ?? '';
      byStatus.set(key, (byStatus.get(key) ?? 0) + 1);
    });
    const statusText = [...byStatus]
      .map(([s, n]) => `${claimStatusMeta(s).label} ${n}`)
      .join(' / ');
    const latest = historyHits
      .map((h) => h.createdAt ?? '')
      .filter(Boolean)
      .sort()
      .pop();
    return `${historyHits.length} 件 · ${statusText}${latest ? ` · 最近 ${String(latest).slice(0, 10)}` : ''}`;
  }, [historyHits]);
  const invalidSum = useMemo(
    () => feeItems.reduce((sum, r) => sum + Number(r.itemInvalidAmount ?? 0), 0),
    [feeItems],
  );
  /** 未核定行：核定金额缺失的行，是「还没核」而不是「核定为 0」，必须单独计数。 */
  const unvalidatedCount = useMemo(
    () => feeItems.filter((r) => r.itemValidAmount == null).length,
    [feeItems],
  );
  /**
   * 首屏单证条：核心单证优先，**同类只取第一张**，最多 3 张。
   *
   * <p>9 张影像里 3 张发票在首屏排成一列，既不能一次看清内容，也把金额链和待办推走。
   * 集合口径仍报全部 9 张，逐张明细在材料页；首屏只负责回答「三类核心单证是否齐」。
   */
  const previewDocs = useMemo(() => {
    if (!augment.evidencesLoaded || augment.evidences.length === 0) return [];
    const seen = new Set<string>();
    const deduped = augment.evidences.filter((e) => {
      const key = e.docType || '__untyped__';
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const core = deduped.filter((e) => e.docType && CORE_DOC_LABEL[e.docType]);
    return (core.length > 0 ? core : deduped).slice(0, 3);
  }, [augment.evidences, augment.evidencesLoaded]);
  /** 影像集合口径（全部张数，不只是首屏 3 张）：给审核员「材料齐不齐、有几张要人看」。 */
  const evidenceDigest = useMemo(() => buildEvidenceDigest(augment.evidences), [augment.evidences]);
  /**
   * 首屏这几张是否**全部**处于待核验/未锁定。
   *
   * <p>全部异常时逐张标橙等于把整条缩略图刷成橙色，高亮失去意义（真正的异常件反而看不出来）。
   * 此时集合口径行已经说清「9 张待核验」，卡片只留类型名；存在正常件作对照时才逐张标出异常。
   */
  const allDocsDeviate = useMemo(
    () => previewDocs.every((d) => !(d.ocrStatus === 'DONE' && d.verifyValid === 'VALID') || !d.locked),
    [previewDocs],
  );
  /**
   * 首屏这几张**全部**引用了已不存在的对象：再排 3 个「对象缺失」灰框只是把故障占位放大，
   * 集合口径那行已经说清「N 张对象不存在」。留空比留三个空框更诚实、也更省首屏。
   */
  const previewAllMissing = previewDocs.length > 0 && previewDocs.every(
    (d) => isPreviewableImage(d.fileRef) && d.fileRef && missingImageRefs.has(d.fileRef),
  );
  /** 就诊上下文：从费用行取首批非空值（同一次就诊通常一致），不改写、不翻译编码。 */
  const visitContext = useMemo(() => {
    const row = feeItems.find((r) => r.invoiceDate || r.hospitalCode || r.diagnosisCode || r.itemDepartment);
    if (!row) return null;
    return {
      date: row.invoiceDate, hospital: row.hospitalCode,
      diagnosis: row.diagnosisCode, department: row.itemDepartment,
      /* 缺科室时只显示诊断，不拼出「J38.001 · —」这种半截值 */
      diagnosisLine: [row.diagnosisCode, row.itemDepartment]
        .map((v) => (v && String(v).trim() ? String(v).trim() : ''))
        .filter(Boolean)
        .join(' · ') || '—',
    };
  }, [feeItems]);

  /**
   * 干系人按角色分组。取数状态三态（读取中 / 读取失败 / 已加载）由 `factsAt` +
   * `stakeholdersLoaded` 共同判定：factsAt 为空表示这一轮还没回来，不能用「未登记」冒充。
   */
  const parties = useMemo(() => {
    const pick = (role: string) => augment.stakeholders.filter((s) => s.role === role);
    return { insured: pick('INSURED'), payees: pick('PAYEE'), beneficiaries: pick('BENEFICIARY') };
  }, [augment.stakeholders]);
  const partiesPending = factsAt == null;
  const partiesLoaded = augment.stakeholdersLoaded;

  /** 补录成功后用服务端清单替换缓存：版本与归一标签都来自后端，不在前端自行推算。 */
  const onStakeholderUpdated = useCallback((rows: ClaimStakeholder[]) => {
    setAugment((prev) => ({ ...prev, stakeholders: rows, stakeholdersLoaded: true }));
  }, []);

  const goTab = useCallback((tab?: CaseTab) => {
    if (tab) onNavigateTab(tab);
  }, [onNavigateTab]);

  /**
   * 结构化事实分组受控展开：风险项要跳到「合规」「时限」时必须先把对应分组展开，
   * 否则 rc-collapse 未挂载子节点，scrollIntoView 找不到目标（表现为「点了没反应」）。
   */
  /* 责任、时限、同意/挂起决定「能不能赔」，属于决策必读；默认全部展开。
     只有明细类（费用逐行、关联案逐条、完整归因）才折叠，避免审核员为核对一条规则反复展开。 */
  const [factGroups, setFactGroups] = useState<string[]>(['identity', 'policy', 'compliance']);
  /** 口径提示默认收起但**始终存在**：计数与可见内容必须一致，否则等同于丢数据。 */
  const [noticeOpen, setNoticeOpen] = useState<string[]>([]);
  /** 费用表过滤：「仅异常」= 有核减 + 未核定，直接回答「有没有被砍、还有多少没核」。 */
  const [feeFilter, setFeeFilter] = useState<'all' | 'abnormal'>('all');
  /** 审核密度：简洁=只看需要处理的信号与关键事实；完整=含口径提示、已通过项与全部事实分组。 */
  const [density, setDensity] = useState<'compact' | 'full'>(() => {
    try {
      return localStorage.getItem('claim-review-density') === 'full' ? 'full' : 'compact';
    } catch {
      return 'compact';
    }
  });
  const changeDensity = useCallback((next: 'compact' | 'full') => {
    setDensity(next);
    try {
      localStorage.setItem('claim-review-density', next);
    } catch {
      // 隐私模式 / 禁用存储：仅本会话生效，不阻断页面
    }
    setFactGroups(next === 'full' ? ['identity', 'policy', 'compliance'] : ['identity']);
    setNoticeOpen(next === 'full' ? ['notice'] : []);
  }, []);

  const abnormalRows = feeItems.filter(
    (r) => r.itemValidAmount == null || Number(r.itemInvalidAmount ?? 0) > 0.01,
  );
  const feeRows = feeFilter === 'abnormal' ? abnormalRows : feeItems;

  /** j/k 逐条切换风险项：高并发审核场景少一次鼠标移动，焦点始终落在可读文本上。 */
  const riskListRef = useRef<HTMLDivElement>(null);
  const onRiskKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter') {
      const active = document.activeElement as HTMLElement | null;
      if (active?.hasAttribute('data-review-risk')) {
        const action = active.querySelector('button');
        if (action) {
          event.preventDefault();
          action.click();
        }
      }
      return;
    }
    if (event.key !== 'j' && event.key !== 'k') return;
    const nodes = Array.from(
      riskListRef.current?.querySelectorAll<HTMLElement>('[data-review-risk]') ?? [],
    );
    if (nodes.length === 0) return;
    const current = nodes.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'j'
      ? (current < 0 ? 0 : Math.min(current + 1, nodes.length - 1))
      : (current < 0 ? nodes.length - 1 : Math.max(current - 1, 0));
    event.preventDefault();
    nodes[next]?.focus();
  }, []);

  /** 打印审核单前展开全部事实分组，否则 rc-collapse 未挂载内容，打印出来只剩三个标题。 */
  useEffect(() => {
    const expand = () => setFactGroups(['identity', 'policy', 'compliance']);
    const restore = () => setFactGroups(['identity']);
    window.addEventListener('beforeprint', expand);
    window.addEventListener('afterprint', restore);
    return () => {
      window.removeEventListener('beforeprint', expand);
      window.removeEventListener('afterprint', restore);
    };
  }, []);

  const goAnchor = useCallback((anchor?: string, options?: { onlyAbnormal?: boolean }) => {
    if (!anchor) return;
    // 只有「由风险信号发起」的费用定位才切仅异常；点页内导航不应改变用户当前筛选
    if (options?.onlyAbnormal && anchor === 'claim-fee-detail') setFeeFilter('abnormal');
    const group = FACT_GROUP_BY_ANCHOR[anchor];
    const scroll = () => {
      const el = document.getElementById(anchor);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      // 定位后短暂高亮：只滚动不标记，审核员仍要自己找「落在哪」
      el.classList.add('claim-flash');
      window.setTimeout(() => el.classList.remove('claim-flash'), 1800);
    };
    if (group) {
      setFactGroups((prev) => (prev.includes(group) ? prev : [...prev, group]));
      window.setTimeout(scroll, 0);
      return;
    }
    scroll();
  }, []);

  /** 一键复制审核摘要：成功后短暂回显「已复制」，失败如实提示，不静默假装成功。 */
  const [digestState, setDigestState] = useState<'idle' | 'ok' | 'fail'>('idle');
  useEffect(() => {
    if (digestState === 'idle') return undefined;
    const t = setTimeout(() => setDigestState('idle'), 2500);
    return () => clearTimeout(t);
  }, [digestState]);
  const onCopyDigest = useCallback(async () => {
    const text = buildReviewDigest({
      claimId, head, adjust: augment.adjust, quota: augment.quota, signals, riskScore, nextStep: step,
    });
    const ok = await copyText(text);
    setDigestState(ok ? 'ok' : 'fail');
  }, [claimId, head, augment.adjust, augment.quota, signals, riskScore, step]);

  /** 单条风险：等级标签 + 事实 + 来源 + 带上下文的跳转；视觉分级见 SIGNAL_ROW_STYLE。 */
  const renderSignal = useCallback((signal: ReviewSignal, order?: number) => {
    const hasTarget = Boolean(signal.anchor || signal.tab);
    return (
      <div
        key={signal.id}
        tabIndex={0}
        data-review-risk=""
        data-testid={`review-risk-${signal.id}`}
        style={{
          display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 10px',
          borderBottom: '1px solid var(--claim-border)',
          ...SIGNAL_ROW_STYLE[signal.tone],
        }}
      >
        {/*
          处理顺序号：三条同色「需核实」并排时，等级标签只说明「多严重」，不说明「先做哪条」。
          序号与列表下方的「下一个未核对」同源，审核员不必自己排优先级。
        */}
        {order != null ? (
          <span
            aria-label={`处理顺序 ${order}`}
            style={{
              flexShrink: 0, width: 18, height: 18, borderRadius: '50%', marginTop: 3,
              fontSize: 12, lineHeight: '18px', textAlign: 'center',
              background: signal.tone === 'block' ? 'var(--claim-error)' : 'var(--claim-warning)',
              color: '#fff', fontWeight: 600,
            }}
          >
            {order}
          </span>
        ) : null}
        <Tag color={TONE_META[signal.tone].color} style={{ marginTop: 2, flexShrink: 0 }}>
          {TONE_META[signal.tone].label}
        </Tag>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Typography.Text strong>{signal.title}</Typography.Text>
          <div style={{ color: 'var(--claim-text-secondary)', fontSize: 12, marginTop: 2 }}>{signal.fact}</div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>来源：{signal.source}</Typography.Text>
        </div>
        {hasTarget ? (
          <Button
            type="link"
            size="small"
            style={A11Y_CLICK_TARGET}
            onClick={() => (signal.anchor ? goAnchor(signal.anchor, { onlyAbnormal: true }) : goTab(signal.tab))}
          >
            {signal.action} <ArrowRightOutlined />
          </Button>
        ) : (
          // 没有可跳目标时不渲染按钮：能点但没反应比没有按钮更伤信任。
          <Typography.Text
            type="secondary"
            style={{ fontSize: 12, flexShrink: 0, maxWidth: 140, textAlign: 'right' }}
          >
            {signal.action}
          </Typography.Text>
        )}
      </div>
    );
  }, [goAnchor, goTab]);

  const notices = signals.signals.filter((s) => s.tone === 'notice');
  /**
   * 数据源缺口与口径提示分开：前者表示「相关风险无法判断」，后者只是口径解释。
   * 混在一起会让「无法判断」被当成可忽略的提示。
   */
  const sourceGaps = notices.filter((s) => s.id.startsWith('source-'));
  const noticeHints = notices.filter((s) => !s.id.startsWith('source-'));
  const primaryRisks = signals.signals.filter((s) => s.tone !== 'notice');

  /**
   * 下一最佳动作（NBA）：一次只推一条，回答「现在做什么」。
   *
   * <p>「稍后」优先写服务端，换设备或交接后仍然生效；服务端不可用时退回本机并显式标注未同步。
   * 跳过只改变推荐顺序，不改变风险事实——缺口表里该条仍然存在，他人进入仍看得到。
   */
  const [deferred, setDeferred] = useState<string[]>(() => readDeferred(claimId));
  /** 缺口处置状态：服务端为唯一真源，按 gapKey 索引。 */
  const [dispositions, setDispositions] = useState<Record<string, GapDisposition>>({});
  const [taskSummary, setTaskSummary] = useState<TaskSummary | null>(null);
  const [dispositionError, setDispositionError] = useState<string | null>(null);
  const [dispositionSyncing, setDispositionSyncing] = useState<string | null>(null);
  useEffect(() => { setDeferred(readDeferred(claimId)); }, [claimId]);
  useEffect(() => {
    try { sessionStorage.setItem(deferredKey(claimId), JSON.stringify(deferred)); } catch { /* 隐私模式不持久化 */ }
  }, [claimId, deferred]);

  /**
   * 读取服务端处置与任务归属。
   *
   * <p>处置状态以服务端为准：本地 DEFERRED 在服务端返回后合并（历史本机跳过不丢），
   * 成功后清掉本地键，避免「服务端已处理、本机还在跳过」的两套状态。
   * 任务摘要取不到只影响「已指派到人」提示，不阻断页面。
   */
  useEffect(() => {
    let alive = true;
    setDispositionError(null);
    const gaps = claimApi.gapDispositionApi?.list?.(claimId);
    const summary = claimApi.gapDispositionApi?.taskSummary?.(claimId);
    Promise.allSettled([
      gaps ?? Promise.reject(new Error('缺口处置接口不可用')),
      summary ?? Promise.reject(new Error('任务摘要接口不可用')),
    ]).then(([gapRes, sumRes]) => {
      if (!alive) return;
      if (gapRes.status === 'fulfilled' && gapRes.value?.code === 200) {
        const rows = gapRes.value.data ?? [];
        const map: Record<string, GapDisposition> = {};
        rows.forEach((row) => { map[row.gapKey] = row; });
        setDispositions(map);
        const remoteDeferred = rows
          .filter((row) => row.disposition === 'DEFERRED')
          .map((row) => gapKeyToSignalId(row.gapKey))
          .filter((id): id is string => Boolean(id));
        if (remoteDeferred.length > 0) {
          setDeferred((prev) => Array.from(new Set([...prev, ...remoteDeferred])));
        }
        try { sessionStorage.removeItem(deferredKey(claimId)); } catch { /* 隐私模式 */ }
      } else {
        setDispositionError('处置状态未同步：当前仅本机可见，换设备后需重新处理');
      }
      setTaskSummary(sumRes.status === 'fulfilled' ? sumRes.value?.data ?? null : null);
    });
    return () => { alive = false; };
  }, [claimId, reloadKey]);

  /**
   * 记录处置：先本地乐观更新，失败回滚并提示，绝不静默吞掉。
   * 处置只写作业状态，不触发理算、核赔、支付或额度。
   */
  const recordDisposition = useCallback(async (
    gapKey: string, gapSource: string, kind: GapDispositionKind,
  ) => {
    const previous = dispositions[gapKey];
    setDispositionError(null);
    setDispositionSyncing(gapKey);
    // 「稍后」先本机跳过：服务端不可用时作业不能停摆（随后由 dispositionError 显式标注未同步）
    const deferredSignalId = kind === 'DEFERRED' ? gapKeyToSignalId(gapKey) : null;
    if (deferredSignalId) {
      setDeferred((prev) => (prev.includes(deferredSignalId) ? prev : [...prev, deferredSignalId]));
    }
    setDispositions((map) => ({
      ...map,
      [gapKey]: {
        gapKey, gapSource, disposition: kind,
        handlerId: '本机（同步中）', handlerRole: null, note: null,
        handledAt: new Date().toISOString(), version: previous?.version ?? '',
      },
    }));
    try {
      const res = await claimApi.gapDispositionApi.record(claimId, {
        gapKey, gapSource, disposition: kind, expectedVersion: previous?.version || null,
      });
      if (res.code !== 200 || !res.data) throw new Error(res.message || '处置未保存');
      setDispositions((map) => ({ ...map, [gapKey]: res.data }));
    } catch (err) {
      setDispositions((map) => {
        const next = { ...map };
        if (previous) next[gapKey] = previous; else delete next[gapKey];
        return next;
      });
      setDispositionError(err instanceof Error ? err.message : '处置失败，请稍后重试');
    } finally {
      setDispositionSyncing((cur) => (cur === gapKey ? null : cur));
    }
  }, [claimId, dispositions]);

  const nextAction = useMemo(
    () => primaryRisks.find((s) => (
      !deferred.includes(s.id)
      && dispositions[`${claimId}:signal:${s.id}`]?.disposition !== 'DONE'
    )) ?? null,
    [primaryRisks, deferred, dispositions, claimId],
  );

  /**
   * 已处置计数只用于文案说明，不参与风险事实计数：
   * 审计要求「处置只调整推荐顺序、不改变风险事实」，故缺口表保留全部条目；
   * 标题若只写「N 项待处理」会与行内「已处理」标记自相矛盾，拆成「共 N 项 · 已处置 M 项」。
   */
  const disposedCount = primaryRisks.filter(
    (s) => dispositions[`${claimId}:signal:${s.id}`]?.disposition === 'DONE',
  ).length;
  const currentOwnerRole = head?.currentOwnerRole;

  const highestTone: ReviewSignal['tone'] = signals.counts.block > 0
    ? 'block' : signals.counts.review > 0 ? 'review' : 'notice';
  const bannerColor = highestTone === 'block' ? token.colorError : highestTone === 'review' ? token.colorWarning : token.colorSuccess;

  return (
    /*
      根容器不用 antd Space：Space 会给每个子节点套一层 .ant-space-item（高度=自身），
      而 position: sticky 只能在其包含块内滑动 —— 夹在 33px 高的 flex item 里，
      页内锚点条滚过一屏就消失，「常驻」形同虚设。换成普通 flex 列后包含块是整页。
    */
    <div
      className="claim-review-page"
      style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}
    >
      <style>{`
        /*
          WCAG 2.2 AA（1.4.3）：12–14px 正文需 ≥4.5:1。
          antd 默认 secondary(#8c8c8c)=3.54、link(#1677ff)=3.68、warning(#fa8c16)=2.38，
          在审核这种长时间读数字的场景里都偏浅；这里只在本页子树上加深，不改平台令牌。
        */
        /* 暗色实拍证实：内联硬编码亮色文字会在暗底上变成「深底深字」。
           这里把语义色收敛为令牌变量，亮/暗主题共用同一套代码。 */
        .claim-review-page {
          --claim-text: ${token.colorText};
          --claim-text-secondary: ${token.colorTextSecondary};
          --claim-text-tertiary: ${token.colorTextTertiary};
          --claim-bg: ${token.colorBgContainer};
          --claim-fill: ${token.colorFillQuaternary};
          --claim-border: ${token.colorBorderSecondary};
          --claim-error: ${readableTextColor(token.colorBgContainer, [token.colorErrorActive, '#cf1322', '#ff7875', '#ffa39e'])};
          --claim-warning: ${readableTextColor(token.colorBgContainer, [token.colorWarningActive, '#ad4e00', '#ffc069'])};
          --claim-success: ${readableTextColor(token.colorBgContainer, [token.colorSuccess, '#389e0d', '#95de64'])};
          --claim-primary: ${readableTextColor(token.colorBgContainer, [token.colorPrimary, '#0958d9', '#69b1ff'])};
          --claim-link: ${readableTextColor(token.colorBgContainer, [token.colorLinkActive, '#0958d9', '#69b1ff'])};
          /* Tag 自带浅色底（light 下 #fff1f0），对正文的阈值要留余量 */
          --claim-tag-error: ${readableTextColor(token.colorBgContainer, [token.colorErrorActive, '#cf1322', '#ff7875', '#ffa39e'], 5)};
          --claim-tag-warning: ${readableTextColor(token.colorBgContainer, [token.colorWarningActive, '#ad4e00', '#ffc069'], 5)};
          --claim-accent: ${readableTextColor(token.colorPrimaryBg, [token.colorPrimary, '#0958d9', '#69b1ff'])};
        }
        /* antd Tag 的语义文本色（蓝/橙）在 12px 下普遍只有 3.3–4.2:1，不达 AA */
        .claim-review-page .ant-tag-geekblue,
        .claim-review-page .ant-tag-blue { color: var(--claim-link) !important; }
        .claim-review-page .ant-tag-orange { color: var(--claim-tag-warning) !important; }
        .claim-review-page .ant-tag-red { color: var(--claim-tag-error) !important; }
        .claim-review-page .ant-typography-secondary { color: ${token.colorTextSecondary} !important; }
        /* 链接按 active 档取色：#1677ff 在 14px 下仅 3.7:1 */
        .claim-review-page .ant-btn.ant-btn-link:not(:disabled) { color: var(--claim-link); }
        .claim-review-risk-row > td { background: ${token.colorWarningBg} !important; }
        /* 键盘聚焦可见：j/k 切换时必须看得到当前落在哪条风险 */
        [data-review-risk]:focus-visible { outline: 2px solid ${token.colorPrimary}; outline-offset: -2px; }
        /* 风险定位后的短暂高亮：只滚动不标记，审核员仍要自己找 */
        .claim-flash { animation: claim-flash 1.6s ease-out; border-radius: 8px; }
        @keyframes claim-flash {
          0% { box-shadow: 0 0 0 3px ${token.colorWarning}; }
          100% { box-shadow: 0 0 0 0 transparent; }
        }
        /*
          事实区对齐参考实现的分区语言：每个小节左侧一条强调条 + 统一标题字重。
          原折叠头与正文混在一条灰底里，三组事实（登记/保单/合规）看起来像一段连续文字，
          审核员要读标题才知道换了话题。强调条把「换话题」变成看得见的分界。
        */
        .claim-facts .ant-collapse-item {
          border-inline-start: 3px solid var(--claim-primary);
          padding-inline-start: 10px;
        }
        .claim-facts .ant-collapse-header { padding-block: 6px !important; font-weight: 600; }
        .claim-facts .ant-collapse-content-box { padding-block: 4px 10px !important; }
        /* 字段表改横向三列：标签与值同排，比两列带框表格少一半边框噪声 */
        .claim-facts .ant-descriptions-item { padding-bottom: 6px !important; }
        /*
          去掉边框后 antd 的标签色退回 colorTextTertiary（#8c8c8c，14px 仅 3.36:1）；
          带框表格里它原本落在浅灰底上用的是 secondary。这里显式拉回 secondary。
        */
        .claim-facts .ant-descriptions-item-label { white-space: nowrap; color: var(--claim-text-secondary); }
        /* 页内锚点条：长页面里替代反复滚动 */
        .claim-anchor-nav {
          position: sticky; top: 0; z-index: 6;
          display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
          padding: 4px 0;
          background: var(--claim-bg);
          border-bottom: 1px solid var(--claim-border);
        }
        /* 单列四层：审核是线性作业，双栏会让两列高度不齐、窄栏字段被迫折行 */
        .claim-workbench { display: block; }
        /* 常驻上下文与锚点之间留一条分隔，避免读成「第 7 个导航项」 */
        .claim-anchor-context {
          padding-inline-start: 10px;
          border-inline-start: 1px solid var(--claim-border);
        }
        @media (max-width: 700px) { .claim-anchor-context { border-inline-start: none; padding-inline-start: 0; } }
        /* 锚点落位不被 sticky 导航遮住标题 */
        #claim-decision, #claim-ai-suggestion, #claim-risk, #claim-checklist,
        #claim-facts, #claim-fee-detail, #claim-related-cases { scroll-margin-top: 52px; }
        /*
          案件速览按「人 / 单 / 事」三组，每组一条左强调线：
          原来 9 个等权字段平铺，审核员第一眼分不出「赔给谁」和「哪张单」哪个更重要。
          分组不是加框——加框会变成三张小卡片，仍是与下方事实区竞争的视觉层级。
        */
        .claim-case-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 16px; }
        .claim-summary-group { display: flex; flex-direction: column; gap: 7px; min-width: 0; padding-inline-start: 10px; border-inline-start: 2px solid var(--claim-primary); }
        .claim-summary-group-label { font-size: 11px; font-weight: 500; color: var(--claim-primary); letter-spacing: 0.3px; }
        @media (max-width: 1100px) { .claim-case-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 600px) { .claim-case-summary { grid-template-columns: minmax(0, 1fr); } }
        /*
          核对清单两列等宽：flex 自动换行时每项宽度随内容伸缩，标签/说明/入口会各自断行，
          同一份清单看起来像一堆参差的碎片。固定两列让 6 项排成 3 行、每项一行读完。
        */
        .claim-checklist { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 24px; }
        .claim-checklist-item { min-width: 0; }
        @media (max-width: 900px) { .claim-checklist { grid-template-columns: minmax(0, 1fr); } }
        /*
          缺口表：风险信号与人工核对项合并成一张表，一行回答「缺口是什么/影响/谁负责/去哪处理」。
          原来两张卡各有自己的跳转按钮，同一件事（如影像未核验）出现两次入口，审核员要自己合并。
        */
        .claim-gap-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        .claim-gap-table th { text-align: left; font-size: 11.5px; font-weight: 500; color: var(--claim-text-secondary); padding: 6px 8px; border-bottom: 1px solid var(--claim-border); }
        .claim-gap-table td { font-size: 12.5px; padding: 8px; border-bottom: 1px solid var(--claim-border); vertical-align: top; word-break: break-word; }
        .claim-gap-table tr:last-child td { border-bottom: none; }
        .claim-gap-table .claim-gap-priority { width: 44px; text-align: center; }
        .claim-gap-table .claim-gap-owner { width: 84px; }
        /*
          动作列宽按最长的真实动作文案定：形如「去核对 / 溯源留痕后再处理」（12 字）在 12px 字号下约 150px。
          132px 时这段文字会溢出单元格并压到「责任」列上（实测重叠），故放宽到 190px 并单行省略，
          完整文案进 title，避免用换行把「标记已处理」挤成第二行。
        */
        .claim-gap-table .claim-gap-action { width: 190px; text-align: right; }
        .claim-gap-table .claim-gap-action .claim-gap-link { display: inline-block; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; }
        @media (max-width: 900px) {
          .claim-gap-table .claim-gap-owner, .claim-gap-table .claim-gap-action { width: auto; }
        }
        /* 打印审核单：隐藏导航与操作按钮，保留事实与单证缩略图；卡片避免跨页断裂 */
        @media print {
          .ant-tabs-nav, .ant-btn { display: none !important; }
          .ant-card { break-inside: avoid; box-shadow: none !important; }
        }
      `}</style>
      <div role="status" aria-live="polite">
        {loading ? <span>读取案件事实中…</span> : null}
        {notFound ? (
          <Alert
            type="warning"
            showIcon
            message="查无此案"
            description="请核对 ID、确认租户与数据权限，或从待办队列进入。"
          />
        ) : null}
        {hasIncident ? (
          <Alert
            type="error"
            showIcon
            message={`上游数据服务异常：${incidents.length} 个区域不可判断`}
            description={(
              <Space direction="vertical" size={2} style={{ width: '100%' }}>
                {incidents.map((item) => (
                  <span key={item.key}>{item.label}：{item.message}</span>
                ))}
                <span>相关结论按「不可判断」处理，不得解读为无风险或无 AI 参与。</span>
                <Space wrap size={12}>
                  {incidents.filter((item) => item.retry).map((item) => (
                    <Button
                      key={item.key}
                      type="link"
                      size="small"
                      style={{ padding: 0, height: 'auto' }}
                      onClick={item.retry}
                    >重试{item.label}</Button>
                  ))}
                </Space>
              </Space>
            )}
          />
        ) : null}
      </div>

      {/*
        常驻身份条：原「跳至 决策/风险/事实/费用/关联」锚点条与 8 个 Tab 构成两套导航，
        审核员要先判断用哪个。页内定位改由缺口表里的「去核对」动作承担（点哪跳哪），
        这里只保留滚离决策带后的案号/状态/时限/主操作——回答「我在看哪一单、还能放多久」。
      */}
      {head ? (
        <nav className="claim-anchor-nav" aria-label="案件常驻上下文">
          {/*
            参考实现（原 TPA 审核页）用「顶部信息栏 + 底部固定操作栏」保证滚到哪都看得见
            赔案号/状态/时效和主操作。本页把它收敛成一条常驻条，只在滚离决策带后出现，
            避免与决策卡里的同组信息上下重复；案号用于确认「我在看哪一单」，时效用于防止
            长页面里把超期件当成新件处理。
          */}
          {activeSection !== 'claim-decision' ? (
            <Space size={8} wrap align="center" className="claim-anchor-context">
              <Typography.Text
                strong
                style={{ fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}
                title={`赔案号：${head.claimNo}`}
              >
                {head.claimNo}
              </Typography.Text>
              <Tag color={claimStatusMeta(head.status).color} style={{ marginInlineEnd: 0 }}>
                {claimStatusMeta(head.status).label}
              </Tag>
              <Tag color={sla.overdue ? 'red' : 'default'} style={{ marginInlineEnd: 0 }}>
                {sla.known ? sla.text : '未设时限'}
              </Tag>
              {/*
                常驻条只保留「我在看哪一单、什么状态、是否超时」。
                原来这里还有一个「处理待办（N）」主按钮，与下方「下一步」卡表达同一件事；
                首屏主操作必须唯一，按钮统一由下一步卡承担。
              */}
            </Space>
          ) : null}
        </nav>
      ) : null}

      {/* ① 决策带：状态 / 进度 / 金额 / 下一步动作，一屏内回答「现在该做什么」 */}
      {head ? (
        <Card
          id="claim-decision"
          size="small"
          style={{ borderLeft: `4px solid ${bannerColor}` }}
        >
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Space wrap size="middle">
              {/* 案件号已在页头与 Tab 标题中；正文重复一遍只会稀释真正的状态信息 */}
              <Tooltip
                title={[
                  head.externalStatus ? `外部（TPA）状态：${head.externalStatus}` : '',
                  /* 状态机尚未推进、但理算结果已落库时，徽标与流程条会不同步：说清以谁为准 */
                  stage.done > stageDoneCount(head.status)
                    ? `后端状态仍是「${claimStatusMeta(head.status).label}」；理算结果已落库，流程条据实推进到「${stage.label}」`
                    : '',
                ].filter(Boolean).join('；') || `案件状态：${claimStatusMeta(head.status).label}`}
              >
                <Tag color={claimStatusMeta(head.status).color}>{claimStatusMeta(head.status).label}</Tag>
              </Tooltip>
              {/* 阶段只保留一个单标签：5 段流程条与状态标签重复，占高度但不增加判断信息 */}
              <Tooltip title="当前作业阶段（据案件状态与理算落库情况推进）">
                <Tag color="default" data-testid="claim-stage-chip">阶段 · {stage.label}</Tag>
              </Tooltip>
              {/* 风险只占一个标签：分数 + 等级；口径与主要驱动放 tooltip，不再单占一行 */}
              <Tooltip
                title={riskScore.drivers.length > 0
                  ? `${riskScore.formula}；主要驱动：${riskScore.drivers.join('；')}`
                  : riskScore.formula}
              >
                <Tag color={RISK_LEVEL_COLOR[riskScore.level]}>
                  风险指数 {riskScore.score} · {RISK_LEVEL_LABEL[riskScore.level]}
                </Tag>
              </Tooltip>
              {sla.known || head.slaDueAt ? (
                <>
                  <Tooltip title={sla.known ? '' : '后端尚未生成该案件的作业时限记录，因此不能判断是否超时。'}>
                    <Tag color={sla.overdue ? 'red' : 'default'}>{sla.text}</Tag>
                  </Tooltip>
                  {/*
                    内部作业时限原本藏在折叠的「② 保单、责任与时限」里，而它是审核排期第一约束。
                    提到首屏标签行：有具体日期显示日期与超期态，未生成则如实说未生成（不估算）。
                  */}
                  <Tooltip title="内部作业时限：平台承诺的处理时限；法定时限仍在事实区可查。">
                    <Tag
                      color={head.slaDueAt ? (slaOverdue ? 'red' : 'processing') : 'default'}
                      data-testid="claim-sla-inline"
                    >
                      {head.slaDueAt
                        ? `内部时限 ${formatDateTime(head.slaDueAt)}${head.remainingWorkHours != null ? ` · 剩 ${Number(head.remainingWorkHours).toFixed(1)}h` : ''}`
                        : '内部时限未生成'}
                    </Tag>
                  </Tooltip>
                </>
              ) : (
                /* 法定与内部时限同时缺失时只留一个标签：两条「未生成」并排只会互相稀释 */
                <Tooltip title="法定时效与内部作业时限均未生成，无法判断是否超时；补录时限后再排期。">
                  <Tag color="default" data-testid="claim-sla-inline">未设时限 · 无法判断超时</Tag>
                </Tooltip>
              )}
              {elapsed ? (
                <Tooltip title={`自建案起已停留 ${elapsed.text}${elapsed.stale ? '，超过 30 天，建议优先处理' : ''}${sla.known || head.slaDueAt ? '' : '；因未设作业时限，无法判断是否超时'}`}>
                  <Typography.Text
                    type={elapsed.stale ? 'warning' : 'secondary'}
                    strong={elapsed.stale}
                    /* antd warning(#fa8c16)=2.38:1，12px 下不可读；用本页按底色调深后的语义色 */
                    style={{ fontSize: 12, color: elapsed.stale ? 'var(--claim-warning)' : undefined }}
                  >
                    已停留 {elapsed.text}
                  </Typography.Text>
                </Tooltip>
              ) : null}
              {/* 读写边界：本页只做审核判断，字段修改与终审提交都在核赔工作台 */}
              <Typography.Text
                type="secondary"
                style={{ fontSize: 12 }}
                title="本页为审核视图（只读）；字段修改、保存与终审提交请前往核赔工作台"
              >
                审核视图（只读）
              </Typography.Text>
            </Space>
            {/* 一句话结论：交接/写工单/口述直接可用，不必自己从七个区块里拼 */}
            <Typography.Text
              data-testid="claim-storyline"
              style={{ fontSize: 14.5, lineHeight: 1.65, color: 'var(--claim-text)' }}
            >
              {storyline}
            </Typography.Text>
            {/* 金额链：申请 → 核定 → 应付 → 冻结。四个数字只在上屏一次，箭头说明「钱怎么变的」 */}
            <div
              data-testid="claim-money-flow"
              style={{
                display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 6px',
                padding: '10px 14px', background: token.colorPrimaryBg,
                border: `1px solid ${token.colorPrimaryBorder}`, borderRadius: 8,
              }}
            >
              <FlowNode
                label="申请金额"
                value={formatMoney(head.claimAmount)}
                note="客户申报"
                hint="客户或渠道申报的原始金额，未扣除不合理费用。"
              />
              <FlowArrow note={diffNote(head.claimAmount, head.approvedAmount, '核减')} />
              <FlowNode
                label="核定合理费用"
                value={formatMoney(head.approvedAmount)}
                note="初审核定"
                hint="初审按责任与费用规则核定，已剔除不合理费用，是理算的输入基数。"
              />
              <FlowArrow note={augment.adjust ? '按比例/免赔' : '待理算'} />
              <FlowNode
                label="理算应付"
                value={formatMoney(augment.adjust?.totalAmount)}
                note={augment.adjust ? adjustRatioNote(augment.adjust) : '尚无理算结果'}
                accent
                hint="按保单责任、免赔额与赔付比例计算后的应赔金额，不等于已支付。"
              />
              <FlowArrow note={augment.quota?.opened ? '软预占' : '未开户'} />
              <FlowNode
                label="资金已冻结"
                value={augment.quota?.opened ? formatMoney(augment.quota.frozen) : '未开户'}
                note={augment.quota?.opened
                  // 节点值是「冻结中」，副标是「账户可用」——同一行两个不同口径必须各自带名，
                  // 否则会读成「冻结 90 元，可用 90 元」这种自相矛盾的结论
                  ? `冻结中 · 账户可用 ${formatMoney(augment.quota.available)}`
                  : '理算不自动占额'}
                hint="已软预占的额度，仅用于防止超额赔付，不代表资金已支付。"
              />
            </div>
            {/*
              理算结论层，不是明细层：概览只回答「赔多少 / 一句话为什么 / 有没有异常」。
              四步拆解与 7 列归因明细由「理算归因」页签单一呈现——同一笔钱两套讲法（旧的
              四宫格 vs 结算单式算式）会让人以为两个数对不上。这里只保留例外项：快照缺失、
              明细合计≠总额、口径提示，因为它们属于「现在就该知道」，不能藏到下一页。
            */}
            {adjustModel ? (
              <div
                data-testid="overview-adjust-conclusion"
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px' }}
              >
                <Typography.Text style={{ fontSize: 13 }}>{adjustModel.reason}</Typography.Text>
                {!adjustModel.snapshotParsed ? (
                  <Tag color="warning">复算快照缺失，按明细行汇总</Tag>
                ) : null}
                {!adjustModel.reconciled && adjustModel.rows.length > 0 ? (
                  <Tag color="error">明细合计与总额不一致</Tag>
                ) : null}
                {adjustModel.warnings.length > 0 ? (
                  <Tooltip title={adjustModel.warnings.join('；')}>
                    <Tag color="warning" style={{ cursor: 'help', marginInlineEnd: 0 }}>
                      {adjustModel.warnings.length} 条口径提示
                    </Tag>
                  </Tooltip>
                ) : null}
                <Button
                  type="link"
                  size="small"
                  style={{ padding: 0, height: 'auto' }}
                  onClick={() => goTab('adjust')}
                >
                  核对计算过程与归因明细 <ArrowRightOutlined />
                </Button>
              </div>
            ) : null}
            {/* 集合口径已在右栏 claim-doc-digest 一次说完，这里不再重复「材料 N 份/已锁定」 */}
            <Space wrap size="middle">
              {/*
                一屏只留一个主按钮（下一步卡）；这里是「办完之后去哪」，保持次按钮层级。
              */}
              <Button
                disabled={step.readOnly}
                onClick={() => goTab(step.tab)}
              >
                {step.label} <ArrowRightOutlined />
              </Button>
              <Button
                data-testid="claim-copy-digest"
                onClick={() => void onCopyDigest()}
                aria-live="polite"
              >
                {digestState === 'ok' ? '✓ 已复制摘要' : digestState === 'fail' ? '复制失败，请重试' : '复制审核摘要'}
              </Button>
              {/* 此处不再重复 step.hint：结论首句已说明当前环节，下方边界提示已说终审归属 */}
            </Space>
            {/*
              边界声明是**常驻说明**而不是本案告警：占满一条 Alert 等于每屏交 80px 租金，
              而审核员第二次进来就不再读它。压成一行、全文进 tooltip，护栏还在但不抢首屏。
            */}
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              <Tooltip title="本页只做事实呈现与定位，不代做通过/拒赔/补件，避免绕过幂等键、拒赔五要素与双人复核状态机。">
                <span style={{ cursor: 'help' }}>
                  <InfoCircleOutlined style={{ marginRight: 4 }} />
                  终审在核赔工作台执行：本页不代做通过 / 拒赔 / 补件
                </span>
              </Tooltip>
            </Typography.Text>
          </Space>
        </Card>
      ) : null}

      {/*
        下一最佳动作（NBA）：一屏一个动作，来自业界 Claim Command Center 的
        「Next Action 必须是单个具体任务，不是清单」原则。事实仍在下方缺口表里完整保留，
        这里只把最高优先级的一条推到眼前，「稍后处理」把当前这条让位给下一条。
      */}
      {head && nextAction ? (
        <Card
          id="claim-next-action"
          size="small"
          data-testid="claim-next-action"
          style={{ borderLeft: `4px solid ${nextAction.tone === 'block' ? 'var(--claim-error)' : 'var(--claim-warning)'}` }}
          title={(
            <Space size={8} wrap>
              <Typography.Text strong style={{ fontSize: 14 }}>下一步 · 只做这一件</Typography.Text>
              <Tag color={TONE_META[nextAction.tone].color} style={{ marginInlineEnd: 0 }}>
                {TONE_META[nextAction.tone].label}
              </Tag>
              <Tag style={{ marginInlineEnd: 0 }}>责任：{signalOwner(nextAction, currentOwnerRole)}</Tag>
            </Space>
          )}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <div style={{ flex: '1 1 320px', minWidth: 0 }}>
              <Typography.Text strong style={{ fontSize: 15 }}>{nextAction.title}</Typography.Text>
              <div style={{ color: 'var(--claim-text-secondary)', fontSize: 12.5, marginTop: 4 }}>{nextAction.fact}</div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>来源：{nextAction.source}</Typography.Text>
            </div>
            <Space size={8} wrap>
              <Button
                type="primary"
                size="small"
                data-testid="claim-next-action-go"
                onClick={() => (nextAction.anchor ? goAnchor(nextAction.anchor, { onlyAbnormal: true }) : goTab(nextAction.tab))}
              >
                {nextAction.action} <ArrowRightOutlined />
              </Button>
              <Button
                size="small"
                data-testid="claim-next-action-done"
                loading={dispositionSyncing === `${claimId}:signal:${nextAction.id}`}
                onClick={() => void recordDisposition(
                  `${claimId}:signal:${nextAction.id}`, nextAction.id, 'DONE',
                )}
              >
                标记已处理
              </Button>
              <Button
                size="small"
                data-testid="claim-next-action-defer"
                loading={dispositionSyncing === `${claimId}:signal:${nextAction.id}`}
                onClick={() => void recordDisposition(
                  `${claimId}:signal:${nextAction.id}`, nextAction.id, 'DEFERRED',
                )}
              >
                稍后处理
              </Button>
            </Space>
          </div>
          {primaryRisks.length > 1 ? (
            <Tooltip title="风险事实共 N 项不因处置而减少（审计要求全量留痕）；「稍后」只调整推荐顺序，并写入服务端供换设备/交接后继续。">
              <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 8, cursor: 'help' }}>
                风险事实共 {primaryRisks.length} 项 · 下方另有 {primaryRisks.length - 1} 项（含已处置留痕）
              </Typography.Text>
            </Tooltip>
          ) : null}
        </Card>
      ) : null}

      {/*
        AI 披露从首屏第二块移入下方备查区：本案它只能给出「无法确认 AI 是否参与」的免责口径，
        占据黄金首屏却零作业价值。四态 fail-closed 逻辑原样保留，只是位置后移。
      */}

      {/* 单列主体：作业层（缺口表）在前，事实层在后，不再并排 */}
      <div className="claim-workbench">

        {/* ③ 风险雷达：分级 + 事实 + 动作；已通过项单列，避免只有红灯造成审核疲劳 */}
        <Card
          id="claim-risk"
          size="small"
          /*
          标题报「风险事实条数 + 已处置数」：风险事实不因作业处置而改变（审计要求全量留痕），
          但只写「3 项待处理」会与行内「已处理」标记矛盾。分级计数交给右侧 Tag，
          标题回答「共几项、其中几项已处置」，待办推荐交给下一步卡。
        */
          title={(
            <span>
            审核风险雷达 · {factsPending
                ? '读取中…'
                : headLoadFailed
                  ? '待处理不可判断'
                  : `共 ${primaryRisks.length} 项${disposedCount > 0 ? ` · 已处置 ${disposedCount} 项` : ''}`}
              {/* 数据源缺口不能被读成「0 项 = 无风险」：单独在标题上声明不可判断 */}
              {/* 不用浅橙字（12px 仅 2.4:1）：语义交给图标，正文保持可读对比度 */}
              {sourceGaps.length > 0 ? (
                <Typography.Text style={{ fontSize: 12, marginLeft: 8, fontWeight: 'normal' }}>
                  <WarningOutlined aria-hidden style={{ color: token.colorWarning, marginRight: 4 }} />
                另有 {sourceGaps.length} 个数据源缺口，相关风险不可判断
                </Typography.Text>
              ) : null}
            </span>
          )}
          extra={
            <Space size={4} wrap>
              <Segmented
                size="small"
                value={density}
                onChange={(value) => changeDensity(value as 'compact' | 'full')}
                options={[
                  { label: '简洁', value: 'compact' },
                  { label: '完整', value: 'full' },
                ]}
              />
              {/* 案件头没读到时「0」不是「没有」，而是「无法统计」：用破折号替代数字 */}
              <Tag color={factsUnavailable ? 'default' : 'red'}>
                {factsUnavailable ? '阻断 —' : `阻断 ${signals.counts.block}`}
              </Tag>
              <Tag color={factsUnavailable ? 'default' : 'orange'}>
                {factsUnavailable ? '需核实 —' : `需核实 ${signals.counts.review}`}
              </Tag>
              <Tag color={factsUnavailable ? 'default' : 'blue'}>
                {factsUnavailable ? '提示 —' : `提示 ${signals.counts.notice}`}
              </Tag>
              {/*
              数据新鲜度：不只报「几点读的」，还要报「多久以前」。
              超过 5 分钟转警示色，提醒审核员刷新后再做结论。
            */}
              <Tooltip title={factsAt ? `事实读取时刻：${new Date(factsAt).toLocaleString('zh-CN', { hour12: false })}` : '尚未读到事实'}>
                <Typography.Text type={factsStale ? 'warning' : 'secondary'} style={{ fontSize: 12 }}>
                  {factsAt
                    ? `${new Date(factsAt).toLocaleTimeString('zh-CN', { hour12: false })} · ${factsAgeText}${factsStale ? '，可能已过期' : ''}`
                    : '读取中…'}
                </Typography.Text>
              </Tooltip>
              <Button size="small" style={A11Y_CLICK_TARGET} onClick={() => setReloadKey((k) => k + 1)}>刷新事实</Button>
            </Space>
          }
        >
          <div
            ref={riskListRef}
            onKeyDown={onRiskKeyDown}
            role="group"
            aria-label="风险列表（j / k 切换，Enter 执行当前项动作）"
          >
            {/*
            绿色「未发现待关注信号」只能在**事实确实读到**时出现。
            案件头失败 / 存在数据源缺口 / 仍在读取时显示它，等于把「没读到」说成「没问题」。
          */}
            {primaryRisks.length === 0 && notices.length === 0 && sourceGaps.length === 0
            && !headLoadFailed && !error && !loading ? (
                <Alert type="success" showIcon message="已取得的数据源未发现待关注信号" description="这不等于无风险；风险判定以后端规则引擎为准。" />
              ) : factsPending ? (
              /* 首屏加载用骨架屏占位：空卡片会让审核员以为「没有风险项」 */
                <Skeleton active title={false} paragraph={{ rows: 2 }} />
              ) : (
                <Space direction="vertical" size="small" style={{ width: '100%' }}>
                  {primaryRisks.length > 0 ? (
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    按处理优先级排列
                    </Typography.Text>
                  ) : null}
                  {/* 任务归属：优先服务端任务，无任务时只显示环节岗位，不伪造处理人姓名 */}
                  {taskSummary ? (
                    <Typography.Text
                      type="secondary"
                      style={{ fontSize: 12 }}
                      title="处理人标识来自任务归属；中文姓名待接入组织架构后展示"
                    >
                      当前任务 {taskSummary.taskType} · {taskSummary.status}
                      {taskSummary.assigneeId
                        ? ` · 已指派 ${taskSummary.assigneeId}${taskSummary.assigneeType ? `（${taskSummary.assigneeType}）` : ''}`
                        : taskSummary.pooled ? ' · 池中待领取' : ' · 未指派到人'}
                    </Typography.Text>
                  ) : null}
                  {dispositionError ? (
                    <Typography.Text style={{ fontSize: 12, color: 'var(--claim-error)' }} role="alert">
                      {dispositionError}
                    </Typography.Text>
                  ) : null}
                  {/*
                  统一缺口表：风险信号逐条渲染（保留 data-review-risk 供键盘导航），
                  人工核对项在下方并入同一张表，不再给同一件事两个「去核对」入口。
                */}
                  {primaryRisks.length > 0 ? (
                    <table className="claim-gap-table" aria-label="审核缺口清单">
                      <thead>
                        <tr>
                          <th className="claim-gap-priority">序</th>
                          <th>缺口 / 事实</th>
                          <th className="claim-gap-owner">责任</th>
                          <th className="claim-gap-action">动作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {primaryRisks.map((s, i) => {
                          const gapKey = `${claimId}:signal:${s.id}`;
                          const disp = dispositions[gapKey];
                          const done = disp?.disposition === 'DONE';
                          return (
                            <tr
                              key={s.id}
                              tabIndex={0}
                              data-review-risk=""
                              data-testid={`review-risk-${s.id}`}
                              style={done
                                ? { background: 'transparent', borderLeft: '3px solid var(--claim-success)', opacity: 0.62 }
                                : SIGNAL_ROW_STYLE[s.tone]}
                            >
                              <td className="claim-gap-priority">
                                <span
                                  aria-label={`处理顺序 ${i + 1}`}
                                  style={{
                                    display: 'inline-block', width: 18, height: 18, borderRadius: '50%',
                                    fontSize: 12, lineHeight: '18px', textAlign: 'center',
                                    background: done ? 'var(--claim-success)' : s.tone === 'block' ? 'var(--claim-error)' : 'var(--claim-warning)',
                                    color: '#fff', fontWeight: 600,
                                  }}
                                >{i + 1}</span>
                              </td>
                              <td>
                                <Tag color={TONE_META[s.tone].color} style={{ marginInlineEnd: 6 }}>{TONE_META[s.tone].label}</Tag>
                                <Typography.Text strong style={done ? { textDecoration: 'line-through' } : undefined}>{s.title}</Typography.Text>
                                <div style={{ color: 'var(--claim-text-secondary)', fontSize: 12, marginTop: 2 }}>{s.fact}</div>
                                <Typography.Text type="secondary" style={{ fontSize: 12 }}>来源：{s.source}</Typography.Text>
                                {done && disp ? (
                                  <Tooltip title="处置人取自登录态身份（员工ID）；处置事实对同案所有人可见，可回放">
                                    <Typography.Text type="success" style={{ display: 'block', fontSize: 12 }}>
                                    已处理 · 处理人 {disp.handlerId}
                                      {disp.handlerRole ? `（${disp.handlerRole}）` : ''}
                                      {disp.handledAt ? ` · ${formatDateTime(disp.handledAt)}` : ''}
                                    </Typography.Text>
                                  </Tooltip>
                                ) : null}
                              </td>
                              <td className="claim-gap-owner">{signalOwner(s, currentOwnerRole)}</td>
                              <td className="claim-gap-action">
                                <Space size={2} direction="vertical" style={{ alignItems: 'flex-end', width: '100%' }}>
                                  {s.anchor || s.tab ? (
                                    <Tooltip title={s.action}>
                                      <Button
                                        type="link" size="small" className="claim-gap-link"
                                        style={A11Y_CLICK_TARGET}
                                        onClick={() => (s.anchor ? goAnchor(s.anchor, { onlyAbnormal: true }) : goTab(s.tab))}
                                      >{s.action} <ArrowRightOutlined /></Button>
                                    </Tooltip>
                                  ) : (
                                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{s.action}</Typography.Text>
                                  )}
                                  {done ? null : (
                                    <Button
                                      type="link" size="small"
                                      style={{ ...A11Y_CLICK_TARGET, padding: 0, fontSize: 11 }}
                                      loading={dispositionSyncing === gapKey}
                                      onClick={() => void recordDisposition(gapKey, s.id, 'DONE')}
                                    >标记已处理</Button>
                                  )}
                                </Space>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : null}
                  {/*
                提示级必须始终可展开：头部 Tag 写着「提示 3」，正文却一条都看不到时，
                审核员会怀疑页面漏数据。密度切换只控制默认展开与否，不控制存不存在。
              */}
                  {noticeHints.length > 0 ? (
                    <Collapse
                      size="small"
                      activeKey={noticeOpen}
                      onChange={(keys) => setNoticeOpen(Array.isArray(keys) ? keys : [keys])}
                      items={[{
                        key: 'notice',
                        label: `口径提示（${noticeHints.length}）· 解释口径，不构成待办`,
                        children: noticeHints.map((s) => renderSignal(s)),
                      }]}
                    />
                  ) : null}
                  {sourceGaps.length > 0 ? (
                    <Collapse
                      size="small"
                      items={[{
                        key: 'source-gap',
                        label: `数据源缺口（${sourceGaps.length}）· 相关风险不可判断`,
                        children: sourceGaps.map(renderSignal),
                      }]}
                    />
                  ) : null}
                </Space>
              )}
            {signals.passes.length > 0 ? (
              <Collapse
                size="small"
                style={{ marginTop: 10 }}
                items={[{
                  key: 'pass',
                  label: `服务端风险信号已通过（${signals.passes.length}）`,
                  children: (
                    <Space direction="vertical" size={4} style={{ width: '100%' }}>
                      {signals.passes.map((p) => (
                        <div key={p.id}>
                          <Typography.Text type="success">✓ {p.title}</Typography.Text>
                          <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 8 }}>{p.fact}</Typography.Text>
                        </div>
                      ))}
                    </Space>
                  ),
                }]}
              />
            ) : null}
          </div>

          {/*
          流程自查与真缺口分离：自查是流程兜底，不是第二套待办。
          默认折叠为一行摘要，展开后保留逐项勾选；同源项动作只在上方缺口表出现一次。
        */}
          <div id="claim-checklist">
            <Collapse
              size="small"
              style={{ marginTop: 12 }}
              data-testid="claim-checklist-collapse"
              items={[{
                key: 'checklist',
                label: (
                  <Space size={8} wrap>
                    <Typography.Text strong>审核核对清单</Typography.Text>
                    <Tag color={checked.length === CHECKLIST.length ? 'green' : 'default'} style={{ marginInlineEnd: 0 }}>
                      {checked.length}/{CHECKLIST.length}
                    </Tag>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>流程自查 · 不占缺口表</Typography.Text>
                  </Space>
                ),
                children: (
                  <>
                    <div style={{ marginBottom: 8 }}>
                      <Tooltip title="勾选仅保存在本机浏览器，不写入后端审计轨迹；审批结论仍以核赔工作台为准">
                        <Typography.Text type="secondary" style={{ fontSize: 12, cursor: 'help' }}>本地勾选</Typography.Text>
                      </Tooltip>
                    </div>
                    {nextUnchecked ? (
                      <div style={{ marginBottom: 10 }}>
                        <Button
                          size="small"
                          type="dashed"
                          data-testid="claim-next-check"
                          onClick={() => (nextUnchecked.tab ? goTab(nextUnchecked.tab) : goAnchor(nextUnchecked.anchor))}
                        >
                下一个未核对：{nextUnchecked.label} <ArrowRightOutlined />
                        </Button>
                      </div>
                    ) : (
                      <div style={{ marginBottom: 10 }}>
                        <Typography.Text type="success">6 项已全部勾选（本机记录，不构成审批结论）</Typography.Text>
                      </div>
                    )}
                    <table className="claim-gap-table" aria-label="审核核对清单">
                      <thead>
                        <tr>
                          <th className="claim-gap-priority">✓</th>
                          <th>核对项</th>
                          <th className="claim-gap-owner">责任</th>
                          <th className="claim-gap-action">动作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {CHECKLIST.map((item) => {
                          const sameAsRisk = primaryRisks.some(
                            (s) => (item.anchor && s.anchor === item.anchor) || (item.tab && s.tab === item.tab),
                          );
                          const itemOwner = signalOwner(
                            { id: `check-${item.id}`, tone: 'review', title: item.label, fact: item.detail, action: '去核对', source: '审核核对清单', tab: item.tab, anchor: item.anchor },
                            currentOwnerRole,
                          );
                          return (
                            <tr key={item.id} style={checked.includes(item.id) ? { opacity: 0.6 } : undefined}>
                              <td className="claim-gap-priority">
                                <Checkbox
                                  checked={checked.includes(item.id)}
                                  aria-label={`核对：${item.label}`}
                                  onChange={(e) => setChecked((prev) => (
                                    e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
                                  ))}
                                />
                              </td>
                              <td>
                                <span style={{ textDecoration: checked.includes(item.id) ? 'line-through' : undefined }}>
                                  {item.label}
                                </span>
                                <div style={{ color: 'var(--claim-text-secondary)', fontSize: 12 }} title={item.detail}>{item.detail}</div>
                                {sameAsRisk ? (
                                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>同上方风险项</Typography.Text>
                                ) : null}
                              </td>
                              <td className="claim-gap-owner">{itemOwner}</td>
                              <td className="claim-gap-action">
                                {!sameAsRisk && (item.tab || item.anchor) ? (
                                  <Button
                                    type="link" size="small"
                                    aria-label={`去核对：${item.label}`}
                                    style={{ ...A11Y_CLICK_TARGET, padding: '0 4px' }}
                                    onClick={() => (item.tab ? goTab(item.tab) : goAnchor(item.anchor))}
                                  >去核对</Button>
                                ) : (
                                  <Typography.Text
                                    type="secondary"
                                    style={{ fontSize: 11 }}
                                    title={sameAsRisk ? '与上方缺口同源，动作入口在上方对应行，避免重复入口' : '该核对项无需跳转'}
                                  >
                            —
                                  </Typography.Text>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </>
                ),
              }]}
            />
          </div>
        </Card>

        {/* ⑤ 结构化事实：按审核顺序分组，默认展开身份组，其余按需展开 */}
        {head ? (
          <div id="claim-facts" className="claim-facts">
            {/* 案件速览横向三组：让「赔给谁 / 哪张单 / 何时何地」在一行内读完，不再被窄栏拆散 */}
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>案件速览</div>
            <div
              className="claim-case-summary"
              data-testid="claim-case-summary"
              style={{
                padding: '8px 12px', background: 'var(--claim-fill)',
                border: '1px solid var(--claim-border)', borderRadius: 8,
              }}
            >
              {/* 人 · 赔给谁：审核第一问，姓名与关系比编号更该先看到 */}
              <div className="claim-summary-group" data-testid="summary-group-person">
                <div className="claim-summary-group-label">人 · 赔给谁</div>
                <SummaryField
                  label="出险人"
                  value={partyText(parties.insured, partiesLoaded, partiesPending)}
                  detail={partyDetail(parties.insured, '出险人')}
                />
                <SummaryField
                  label="出险人证件"
                  value={shortText(head.insuredIdHash)}
                  detail={`出险人证件号：${shortText(head.insuredIdHash)}；服务端已脱敏（保留前 6 后 4），本页不展示明文。`}
                />
                <SummaryField
                  label="领款人"
                  value={partyText(parties.payees, partiesLoaded, partiesPending)}
                  detail={partyDetail(parties.payees, '领款人')}
                />
                <SummaryField
                  label="受益人"
                  value={partyText(parties.beneficiaries, partiesLoaded, partiesPending)}
                  detail={partyDetail(parties.beneficiaries, '受益人')}
                />
              </div>
              {/* 单 · 哪张单：报案/保单/来源，核对单证时的定位键 */}
              <div className="claim-summary-group" data-testid="summary-group-policy">
                <div className="claim-summary-group-label">单 · 哪张单</div>
                <SummaryField
                  label="报案号"
                  value={shortText(head.reportNo)}
                  detail={`报案号：${shortText(head.reportNo)}`}
                />
                <SummaryField
                  label="保单号"
                  value={head.policyNo ? <PolicyNoLink policyNo={head.policyNo} /> : '—'}
                  detail={`保单号：${shortText(head.policyNo)}`}
                />
                <SummaryField
                  label="案件类型 / 来源"
                  value={`${claimTypeLabel(head.claimType)} · ${sourceSystemLabel(head.sourceSystem || head.sourceChannel)}`}
                  detail={`案件类型：${claimTypeLabel(head.claimType)}；来源渠道：${shortText(head.sourceChannel)}；来源系统：${shortText(head.sourceSystem)}`}
                />
              </div>
              {/* 事 · 何时何地：就诊与诊断上下文 */}
              <div className="claim-summary-group" data-testid="summary-group-incident">
                <div className="claim-summary-group-label">事 · 何时何地</div>
                <SummaryField
                  label="就诊 / 出险"
                  value={visitContext
                    ? `${visitContext.date || '—'} · 医院 ${shortText(visitContext.hospital)}`
                    : formatDateTime(head.outInsureTime).slice(0, 10)}
                  detail={visitContext
                    ? `就诊日期：${visitContext.date || '—'}；医院编码：${shortText(visitContext.hospital)}（本系统未回填医院名称）；诊断编码：${shortText(visitContext.diagnosis)}；科室：${shortText(visitContext.department)}`
                    : `出险时间：${formatDateTime(head.outInsureTime)}`}
                />
                <SummaryField
                  label="诊断 / 科室"
                  value={visitContext ? visitContext.diagnosisLine : '—'}
                  detail={visitContext
                    ? `诊断编码：${shortText(visitContext.diagnosis)}（本系统未回填诊断名称）；科室：${shortText(visitContext.department)}`
                    : '费用行未回填诊断与科室'}
                />
              </div>
            </div>
            {/* 人员扩展与影像属于事实层明细：仍在本层，但默认折叠，首屏只留案件速览与缺口 */}
            <Collapse
              size="small"
              style={{ marginTop: 8 }}
              data-testid="claim-evidence-collapse"
              items={[{
                key: 'evidence',
                label: `人员扩展与影像（${evidenceDigest.total} 张 · ${evidenceDigest.unverified} 张待核验）`,
                children: (
                  <>
                    {/* 干系人扩展信息补录：只在已加载到人员时显示，避免把「读取失败」误做成可编辑的空白表单。 */}
                    {partiesLoaded && augment.stakeholders.length > 0 ? (
                      <div
                        data-testid="stakeholder-profile-list"
                        style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}
                      >
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  人员扩展信息（关系 / 受益份额 / 对公主体）
                        </Typography.Text>
                        {augment.stakeholders.map((s) => (
                          <StakeholderProfileModal
                            key={s.stakeholderId}
                            claimId={claimId}
                            row={s}
                            buttonLabel={profileButtonLabel(augment.stakeholders, s)}
                            onUpdated={onStakeholderUpdated}
                          />
                        ))}
                      </div>
                    ) : null}
                    {/* 核心单证缩略图：TPA 审核最高频动作是看图核票，不能只藏在材料 Tab 里 */}
                    {previewDocs.length > 0 ? (
                      <div>
                        {/*
                  集合口径先行：9 张影像的「待核验·已锁定·置信度未提供」往往完全相同，
                  逐张重复三行微字信息量为零，还会把真正的异常淹掉。这里先给一行集合事实，
                  卡片内只在偏离集合常态时才标状态，异常自然跳出来。
                */}
                        <div
                          data-testid="claim-doc-digest"
                          style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}
                        >
                          <Typography.Text style={{ fontSize: 12 }}>
                    影像 {evidenceDigest.total} 张 · 已锁定 {evidenceDigest.locked}/{evidenceDigest.total}
                            {evidenceDigest.verified > 0 ? ` · 已核验 ${evidenceDigest.verified}` : ''}
                          </Typography.Text>
                          {/*
                    每个分句带「·」前缀：原来靠 10px 间隙分隔，窄屏读起来像「已锁定 9/9 9 张待核验」一串数字。
                    状态语义由文案承载，不用浅橙字（对比度不足）。
                  */}
                          {evidenceDigest.unverified > 0 ? (
                            <Typography.Text style={{ fontSize: 12, fontWeight: 600 }}>
                      · {evidenceDigest.unverified} 张待核验
                            </Typography.Text>
                          ) : null}
                          {evidenceDigest.lowConfidence > 0 ? (
                            <Typography.Text style={{ fontSize: 12, color: 'var(--claim-error)' }}>
                      · {evidenceDigest.lowConfidence} 张 OCR 低置信
                            </Typography.Text>
                          ) : null}
                          {evidenceDigest.clarityAbnormal > 0 ? (
                            <Typography.Text style={{ fontSize: 12, color: 'var(--claim-error)' }}>
                      · {evidenceDigest.clarityAbnormal} 张清晰度不足
                            </Typography.Text>
                          ) : null}
                          {/* 「未提供」必须显式说出来：静默缺失会被当成高置信 */}
                          {evidenceDigest.confidenceMissing > 0 ? (
                            <Tooltip title="后端未返回 OCR 置信度；未提供不等于高置信，模糊件仍须人看。">
                              <Typography.Text type="secondary" style={{ fontSize: 12, cursor: 'help' }}>
                        · {evidenceDigest.confidenceMissing} 张未提供置信度（≠高置信）
                              </Typography.Text>
                            </Tooltip>
                          ) : null}
                          {evidenceDigest.total > previewDocs.length ? (
                            <Button type="link" size="small" style={{ padding: 0, height: 'auto' }} onClick={() => goTab('material')}>
                      查看全部 {evidenceDigest.total} 张 <ArrowRightOutlined />
                            </Button>
                          ) : null}
                        </div>
                        {missingImageRefs.size > 0 ? (
                        /* 历史种子曾引用已被清理的 MinIO 对象：是数据缺失，不是文件服务不可用。 */
                          <Typography.Text
                            style={{ display: 'block', fontSize: 12, color: 'var(--claim-error)', marginBottom: 6 }}
                          >
                            {missingImageRefs.size} 张影像对象不存在（文件服务正常）；请到材料与 OCR 页核对来源。
                          </Typography.Text>
                        ) : null}
                        {previewAllMissing ? null : (
                          <div
                            data-testid="claim-doc-strip"
                            style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'stretch' }}
                          >
                            {previewDocs.map((doc) => {
                              const label = doc.docType ? CORE_DOC_LABEL[doc.docType] ?? doc.docType : '未分类';
                              const ocrOk = doc.ocrStatus === 'DONE' && doc.verifyValid === 'VALID';
                              const lockText = doc.locked ? '已锁定' : '未锁定';
                              const tier = ocrConfidenceTier(doc.ocrConfidence);
                              // 个体异常；但若整条缩略图全部异常，逐张标橙等于没标，交给上方聚合行说
                              const deviates = !ocrOk || !doc.locked;
                              const markAbnormal = deviates && !allDocsDeviate;
                              return (
                                <button
                                  key={doc.id}
                                  type="button"
                                  onClick={() => goTab('material')}
                                  title={`${label} · ${ocrOk ? '已解析' : '待核验'} · ${lockText}${tier ? ` · ${tier.label}` : ' · 置信度未提供'}`}
                                  aria-label={`查看${label}（${ocrOk ? '已解析' : '待核验'}，${lockText}${tier ? `，${tier.label}` : '，置信度未提供'}）`}
                                  style={{
                                    display: 'flex', flexDirection: 'column', gap: 3, padding: 4,
                                    background: 'var(--claim-bg)', border: markAbnormal ? '1px solid var(--claim-warning)' : '1px solid var(--claim-border)',
                                    borderRadius: 6, cursor: 'pointer', width: 80,
                                  }}
                                >
                                  {isPreviewableImage(doc.fileRef) && doc.fileRef && missingImageRefs.has(doc.fileRef) ? (
                                    <span                           style={{
                                      width: 76, height: 48, borderRadius: 4, background: 'var(--claim-fill)',
                                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                                      color: 'var(--claim-text-secondary)', fontSize: 12,
                                    }}>对象缺失</span>
                                  ) : isPreviewableImage(doc.fileRef) ? (
                                    <EvidenceImage
                                      fileRef={doc.fileRef}
                                      alt={label}
                                      onFailure={(kind) => handleImageFailure(doc.fileRef, kind)}
                                      style={{
                                        width: 76, height: 48, objectFit: 'cover', borderRadius: 4,
                                        display: 'block', background: 'var(--claim-fill)',
                                      }}
                                    />
                                  ) : (
                                    <span                           style={{
                                      width: 76, height: 48, borderRadius: 4, background: 'var(--claim-fill)',
                                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                                      color: 'var(--claim-text-secondary)', fontSize: 12,
                                    }}>{label.slice(0, 2)}</span>
                                  )}
                                  <span style={{
                                    fontSize: 12, color: 'var(--claim-text)', whiteSpace: 'nowrap',
                                    overflow: 'hidden', textOverflow: 'ellipsis',
                                  }}>{label}</span>
                                  {markAbnormal ? (
                                    <span style={{ fontSize: 10, color: ocrOk ? 'var(--claim-success)' : 'var(--claim-warning)' }}>
                                      {ocrOk ? '已解析' : '待核验'} · {lockText}
                                    </span>
                                  ) : null}
                                  {/* 置信度只在后端确实给出数值时成档；未提供改由上方聚合行统一说明，不再逐张挂灰标签 */}
                                  {tier ? (
                                    <Tag
                                      color={tier.color}
                                      style={{ marginInlineEnd: 0, padding: '0 4px', fontSize: 10, lineHeight: '16px' }}
                                    >
                                      {tier.label}
                                    </Tag>
                                  ) : null}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </>
                ),
              }]}
            />

            <Collapse
              size="small"
              activeKey={factGroups}
              onChange={(keys) => setFactGroups(Array.isArray(keys) ? keys : [keys])}
              items={[
                {
                  key: 'identity',
                  /*
                  只放「页头与四字段速览没有的」：案件号、报案号、案件类型、出险时间、就诊日期/医院
                  已在上面出现过，这里再列一遍会让审核员在两张表之间对同一组值。
                */
                  label: '① 受理登记与就诊补充',
                  children: (
                    <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }}>
                      <Descriptions.Item label="创建时间">{formatDateTime(head.createdAt)}</Descriptions.Item>
                      <Descriptions.Item label="发票号">
                        {head.invoiceCode ? `${head.invoiceCode} / ` : ''}{head.invoiceNo || '—'}
                      </Descriptions.Item>
                      <Descriptions.Item label="第一审核人">{head.firstReviewerId || '未登记'}</Descriptions.Item>
                      <Descriptions.Item label="第二审核人">{head.secondReviewerId || '未登记'}</Descriptions.Item>
                      <Descriptions.Item label="来源渠道 / 系统" span={2}>
                        {sourceSystemLabel(head.sourceChannel)} / {sourceSystemLabel(head.sourceSystem)}
                        {/* 已登记码翻译为业务名；未登记码保留原值，原值始终在 tooltip 可核对 */}
                        <Tooltip title={`来源原值：${shortText(head.sourceChannel)} / ${shortText(head.sourceSystem)}；未登记码不翻译。`}>
                          <InfoCircleOutlined style={{ marginLeft: 6, color: 'var(--claim-text-secondary)', fontSize: 12 }} />
                        </Tooltip>
                      </Descriptions.Item>
                      {visitContext ? (
                        <Descriptions.Item label="就诊补充" span={2}>
                          <Space size={12} wrap style={{ fontSize: 12 }}>
                            <span>科室 {visitContext.department || '—'}</span>
                            <span>诊断编码 {visitContext.diagnosis || '—'}</span>
                          </Space>
                        </Descriptions.Item>
                      ) : null}
                    </Descriptions>
                  ),
                },
                {
                  key: 'policy',
                  label: '② 保单、责任与时限',
                  children: (
                    <div id="claim-policy">
                      <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }}>
                        <Descriptions.Item label="保单号"><PolicyNoLink policyNo={head.policyNo} /></Descriptions.Item>
                        <Descriptions.Item label="计划 / 版本">
                          <Tooltip title={`planId：${head.planId || '—'} · 版本：${head.planVersion || '未登记'}`}>
                            <span>{head.planVersion ? `版本 ${head.planVersion}` : '版本未登记'}</span>
                          </Tooltip>
                        </Descriptions.Item>
                        {/* 后端 stage 是英文枚举，审核员不该背码表；用同一套阶段名，原值留在 tooltip 供核对 */}
                        <Descriptions.Item label="当前阶段">
                          <Tooltip title={`后端 status：${head.status || '—'} · stage：${head.stage || '—'}`}>
                            <span>{stage.label}</span>
                          </Tooltip>
                        </Descriptions.Item>
                        <Descriptions.Item label="上游状态（TPA）">
                          {/* 只翻译已确认的码表项；未登记的原值不猜中文名，保留原值并标明未维护码表。 */}
                          <Tooltip title={`上游系统回传原值：${head.externalStatus || '—'}；未登记项不做翻译。`}>
                            <span>{externalStatusLabel(head.externalStatus)}</span>
                          </Tooltip>
                        </Descriptions.Item>
                        <Descriptions.Item label="命中责任">
                          {augment.adjust?.liabilityUuid ? (
                            <Tooltip title={`责任 UUID：${augment.adjust.liabilityUuid}`}>
                              <Tag color="blue">已命中</Tag>
                            </Tooltip>
                          ) : '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="赔付比例">
                          {snap?.payPercent == null ? '多维比例（见理算明细）' : `${snap.payPercent}%`}
                        </Descriptions.Item>
                        <Descriptions.Item label="内部作业时限">
                          {head.slaDueAt ? (
                            <Space size={6} wrap>
                              {formatDateTime(head.slaDueAt)}
                              <Tag color={slaOverdue ? 'red' : 'green'}>{slaOverdue ? '已超期' : '在时限内'}</Tag>
                              {head.remainingWorkHours != null ? (
                                <Typography.Text type="secondary">剩余 {Number(head.remainingWorkHours).toFixed(1)} 工时</Typography.Text>
                              ) : null}
                            </Space>
                          ) : <Typography.Text type="secondary">未生成（不做估算）</Typography.Text>}
                        </Descriptions.Item>
                        <Descriptions.Item label="法定时限">
                          {head.legalDueAt ? (
                            <Space size={6} wrap>
                              {formatDateTime(head.legalDueAt)}
                              <Tag color={legalOverdue ? 'red' : 'green'}>{legalOverdue ? '已超期' : '在时限内'}</Tag>
                            </Space>
                          ) : <Typography.Text type="secondary">未生成</Typography.Text>}
                        </Descriptions.Item>
                      </Descriptions>
                    </div>
                  ),
                },
                {
                  key: 'compliance',
                  label: '③ 合规与挂起',
                  children: (
                    <div id="claim-compliance">
                      <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }}>
                        <Descriptions.Item label="同意状态">
                          <Space size={6} wrap>
                            <Tag color={head.consentWithdrawnFlag === 1 ? 'red' : head.consentRecordId ? 'green' : 'default'}>
                              {head.consentWithdrawnFlag === 1 ? '已撤回' : head.consentRecordId ? '已登记' : '未登记'}
                            </Tag>
                            <Typography.Text type="secondary">{head.consentRecordId || '无记录号'}</Typography.Text>
                            {head.consentWithdrawnFlag !== 1 && head.consentRecordId ? (
                              <AuthButton
                                code={PERMISSIONS.CLAIMS_WRITE}
                                size="small"
                                style={A11Y_CLICK_TARGET}
                                danger
                                onClick={onRevokeConsent}
                                data-testid="revoke-consent-btn"
                              >撤回同意</AuthButton>
                            ) : null}
                          </Space>
                        </Descriptions.Item>
                        <Descriptions.Item label="挂起状态">
                          <Tag color={head.hangUpStatus > 0 ? 'orange' : 'default'}>
                            {head.hangUpStatus > 0 ? '挂起中' : '正常'}
                          </Tag>
                        </Descriptions.Item>
                        {head.rejectType ? (
                          <Descriptions.Item label="拒赔原因码" span={2}>
                            {head.rejectType}{head.rejectComment ? ` · ${head.rejectComment}` : ''}
                          </Descriptions.Item>
                        ) : null}
                      </Descriptions>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        ) : null}
      </div>

      {/* ⑥ 费用明细：先给核对摘要，再保留后端全字段原表（不改动金额口径） */}
      <Card
        size="small"
        title={placeholderOnly
          ? '费用核对（仅导入占位，待补录真实费用）'
          : factsUnavailable ? '费用核对' : `费用核对（${feeItems.length} 行真实费用）`}
        id="claim-fee-detail"
      >
        {hiddenPlaceholders.length > 0 ? (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            message={`已排除 ${hiddenPlaceholders.length} 条签收导入占位费用（非医疗费用）`}
            description="占位行仅是签收金额桥梁，不计入明细行数、合计与理算输入；下方折叠区保留原行供审计追溯。"
          />
        ) : null}
        {placeholderOnly ? (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message="当前只有签收导入占位费用"
            description="金额来自签收回执，真实费用尚未补录；下表不代表医疗费用明细，请先完成费用补录再核赔。"
          />
        ) : null}
        {/*
          汇总从「4 张瓦片 + 表格合计行」收成「一行 + 表格合计行」：
          瓦片与合计行是同一组数字的两种排版，占掉 70px 却不多给一分信息。
          新增的是表格没有的两个口径——核减率与未核定行数，直接回答「有没有被砍、还有多少没核」。
        */}
        <div
          data-testid="claim-fee-summary"
          style={{
            display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 12px',
            padding: '7px 12px', marginBottom: 12, background: 'var(--claim-fill)', borderRadius: 6, fontSize: 12,
          }}
        >
          <span style={{ color: 'var(--claim-text-secondary)' }}>
            {placeholderOnly ? '占位行' : '真实费用行'}{' '}
            <b style={{ color: 'var(--claim-text)' }}>{factsUnavailable ? '—' : feeItems.length}</b>
          </span>
          {/* 案件头读不到时费用行也是空的：这里的 0 同样不是「无费用」，改用破折号 */}
          <span style={{ color: 'var(--claim-text-secondary)' }}>
            明细合计 <b style={{ color: 'var(--claim-text)' }}>{factsUnavailable ? '—' : formatMoney(feeAmountSum)}</b>
          </span>
          <span style={{ color: 'var(--claim-text-secondary)' }}>
            核定合计{' '}
            <b style={{ color: 'var(--claim-text)' }}>
              {factsUnavailable ? '—' : feeValidKnown ? formatMoney(feeValidSum) : '未核定'}
            </b>
          </span>
          <span style={{ color: 'var(--claim-text-secondary)' }}>
            核减合计{' '}
            <b style={{ color: invalidSum > 0.01 ? 'var(--claim-error)' : 'var(--claim-text)' }}>
              {factsUnavailable ? '—' : formatMoney(invalidSum)}
            </b>
            {!factsUnavailable && feeValidKnown && feeAmountSum > 0
              ? `（核减率 ${(invalidSum / feeAmountSum * 100).toFixed(1)}%）`
              : ''}
          </span>
          {unvalidatedCount > 0 ? (
            <span style={{ color: 'var(--claim-warning)' }}>{unvalidatedCount} 行未核定</span>
          ) : null}
        </div>
        {factsPending ? (
          <Skeleton active title={false} paragraph={{ rows: 2 }} />
        ) : feeItems.length === 0 ? (
          /*
            空态不该占一整块空白：审核员只需知道「没有明细行」及其后果，
            一行说明比插画 + 大留白更利于连续扫读。
            「该案暂无 itemId」只适用于事实已读到的情形；读不到时不能替后端下结论。
          */
          <Typography.Text type="secondary" style={{ display: 'block', padding: '4px 0 8px' }}>
            {headLoadFailed
              ? '案件事实未取得，无法判断是否存在费用明细；请先重试案件详情。'
              : '后端未返回费用明细行（该案暂无 itemId）；本区不参与金额核对，金额口径见上方摘要。'}
          </Typography.Text>
        ) : (
          <>
            {amountMismatch ? (
              <Alert
                type="warning" showIcon style={{ marginBottom: 12 }}
                message="明细金额合计与申请金额不一致"
                description={`明细合计 ${formatMoney(feeAmountSum)} vs 申请 ${formatMoney(head?.claimAmount)}，请核对录入或理算口径。`}
              />
            ) : null}
            {validMismatch ? (
              <Alert
                type="warning" showIcon style={{ marginBottom: 12 }}
                message="明细核定金额合计与核定金额不一致"
                description={`明细合计 ${formatMoney(feeValidSum)} vs 核定 ${formatMoney(head?.approvedAmount)}，请核对理算结果。`}
              />
            ) : null}
            {/* 只异常过滤：几十行里找核减/未核定，是审核员最高频的扫读动作 */}
            <Space size={10} wrap style={{ marginBottom: 8 }}>
              <Segmented
                size="small"
                value={feeFilter}
                onChange={(value) => setFeeFilter(value as 'all' | 'abnormal')}
                options={[
                  { label: `全部 ${feeItems.length}`, value: 'all' },
                  { label: `仅异常 ${abnormalRows.length}`, value: 'abnormal' },
                ]}
              />
              {feeFilter === 'abnormal' && abnormalRows.length === 0 ? (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  当前没有核减或未核定行
                </Typography.Text>
              ) : null}
              {feeFilter === 'abnormal' ? (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  上方合计仍按全部 {feeItems.length} 行统计
                </Typography.Text>
              ) : null}
            </Space>
            <Table<ClaimWithItemsProjection>
              aria-label="费用明细"
              size="small"
              rowKey={(r) => String(r.itemId)}
              rowClassName={(r) => (
                Number(r.itemInvalidAmount ?? 0) > 0 || r.itemValidAmount == null
                  ? 'claim-review-risk-row' : ''
              )}
              dataSource={feeRows}
              pagination={false}
              expandable={{
                expandedRowRender: (r) => (
                  <div style={{ padding: '2px 4px' }}>
                    <Typography.Text strong style={{ fontSize: 12 }}>医保结算（事实记录）</Typography.Text>
                    <Descriptions size="small" column={3} style={{ marginTop: 4 }}>
                      <Descriptions.Item label="社保 / 医保类型">
                        {[r.itemSocialFlag, r.itemMedicalType].filter(Boolean).join(' / ') || '—'}
                      </Descriptions.Item>
                      <Descriptions.Item label="统筹支付"><MoneyText value={r.itemPoolingAmount} /></Descriptions.Item>
                      <Descriptions.Item label="自付一"><MoneyText value={r.itemSelfPay1} /></Descriptions.Item>
                      <Descriptions.Item label="自付二"><MoneyText value={r.itemSelfPay2} /></Descriptions.Item>
                      <Descriptions.Item label="丙类自费"><MoneyText value={r.itemSelfPayC} /></Descriptions.Item>
                      <Descriptions.Item label="第三方已赔付"><MoneyText value={r.itemThirdPartyPaid} /></Descriptions.Item>
                    </Descriptions>
                    <Typography.Text strong style={{ fontSize: 12, display: 'block', marginTop: 8 }}>
                      就诊上下文
                    </Typography.Text>
                    <Descriptions size="small" column={3} style={{ marginTop: 4 }}>
                      <Descriptions.Item label="费用编码">{r.itemFeeCode || '—'}</Descriptions.Item>
                      <Descriptions.Item label="项目编码">{r.itemCode || '—'}</Descriptions.Item>
                      <Descriptions.Item label="数量">{r.itemQuantity == null ? '—' : r.itemQuantity}</Descriptions.Item>
                      <Descriptions.Item label="单价"><MoneyText value={r.itemUnitPrice} /></Descriptions.Item>
                      <Descriptions.Item label="开票日期">{r.invoiceDate || '—'}</Descriptions.Item>
                      <Descriptions.Item label="医院编码">{r.hospitalCode || '—'}</Descriptions.Item>
                      <Descriptions.Item label="诊断编码">{r.diagnosisCode || '—'}</Descriptions.Item>
                      <Descriptions.Item label="科室">{r.itemDepartment || '—'}</Descriptions.Item>
                    </Descriptions>
                  </div>
                ),
              }}
              columns={[
                {
                  title: '费用项目', dataIndex: 'itemName', width: 180,
                  render: (v: string | null, r: ClaimWithItemsProjection) => (
                    <Space size={4} wrap>
                      <span>{v || '—'}</span>
                      {r.itemCode === SIGN_IMPORT_PLACEHOLDER_CODE ? (
                        <Tag color="orange">导入占位 · 待补录</Tag>
                      ) : null}
                    </Space>
                  ),
                },
                {
                  title: '类别', dataIndex: 'itemCategory', width: 100,
                  render: (v: ItemCategory | null) => (v ? ITEM_CATEGORY_LABEL[v] ?? v : '—'),
                },
                { title: '金额', dataIndex: 'itemAmount', width: 130, align: 'right', render: (v: number | null) => <MoneyText value={v} /> },
                {
                  title: '核定金额', dataIndex: 'itemValidAmount', width: 130, align: 'right',
                  render: (v: number | null) => <MoneyText value={v} unknownText="未核定" />,
                },
                {
                  title: '不合理费用(核减)', dataIndex: 'itemInvalidAmount', width: 140, align: 'right',
                  render: (v: number | null) => <MoneyText value={v} />,
                },
                {
                  title: '风险', key: 'risk', width: 110,
                  // 风险不能只靠底色：色块对色觉障碍不可读，也给不了「是什么风险」的语义。
                  render: (_: unknown, r: ClaimWithItemsProjection) => {
                    if (r.itemValidAmount == null) return <Tag color="orange">未核定</Tag>;
                    if (Number(r.itemInvalidAmount ?? 0) > 0.01) return <Tag color="red">有核减</Tag>;
                    return <Typography.Text type="secondary">—</Typography.Text>;
                  },
                },
              ]}
              summary={() => (
                <Table.Summary.Row>
                  <Table.Summary.Cell index={0} colSpan={2}>合计</Table.Summary.Cell>
                  <Table.Summary.Cell index={1} align="right"><MoneyText value={feeAmountSum} /></Table.Summary.Cell>
                  <Table.Summary.Cell index={2} align="right">
                    <MoneyText value={feeValidKnown ? feeValidSum : null} unknownText="未核定" />
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={3} align="right"><MoneyText value={invalidSum} /></Table.Summary.Cell>
                  <Table.Summary.Cell index={4} />
                </Table.Summary.Row>
              )}
            />
            <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
              医保结算/就诊列为理算输入事实记录（自付、统筹、核减等），不参与此处合计，避免与赔付金额双扣；点行首箭头展开逐行明细。
            </Typography.Text>
          </>
        )}
        {hiddenPlaceholders.length > 0 ? (
          <Collapse
            size="small"
            style={{ marginTop: 10 }}
            items={[{
              key: 'placeholders',
              label: `查看被排除的导入占位行（${hiddenPlaceholders.length}）`,
              children: (
                <Table<ClaimWithItemsProjection>
                  aria-label="被排除的签收导入占位费用"
                  rowKey={(r) => String(r.itemId)}
                  size="small"
                  pagination={false}
                  dataSource={hiddenPlaceholders}
                  columns={[
                    { title: '项目', dataIndex: 'itemName', render: (v: string | null) => v || '—' },
                    { title: '编码', dataIndex: 'itemCode', render: (v: string | null) => v || '—' },
                    { title: '金额', dataIndex: 'itemAmount', align: 'right', render: (v: number | null) => <MoneyText value={v} /> },
                    { title: '核定', dataIndex: 'itemValidAmount', align: 'right', render: (v: number | null) => <MoneyText value={v} /> },
                    { title: '说明', render: () => <Typography.Text type="secondary">签收金额桥梁，非医疗费用；不参与合计与理算</Typography.Text> },
                  ]}
                />
              ),
            }]}
          />
        ) : null}
      </Card>

      {/* ⑦ 关联案件：先给一句结论（件数/状态分布/最近时间），明细按需展开 */}
      <Card size="small" title="关联历史案件（同被保人）" id="claim-related-cases">
        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
          仅列示服务端按同一被保人命中的案件，不展示证件/姓名原值；风险判定以后端规则引擎为准，未命中不等于无风险。
        </Typography.Text>
        <AsyncBoundary
          loading={historyLoading}
          error={historyError}
          empty={historyHits.length === 0}
          emptyText="未发现同被保人历史案件（不等于无风险）"
          onRetry={onHistoryRetry}
          suppressErrorAlert={hasIncident}
          errorPlaceholder="关联案件不可判断（详见页首事故条）"
        >
          <Collapse
            size="small"
            defaultActiveKey={historyHits.length <= 3 ? ['related'] : undefined}
            items={[{
              key: 'related',
              label: (
                <span>
                  <Typography.Text strong>{historySummary}</Typography.Text>
                  <Typography.Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                    展开逐案核对是否重复报案 / 同次出险
                  </Typography.Text>
                </span>
              ),
              children: (
                <Table<ClaimSearchHit>
                  aria-label="同被保人历史案件"
                  rowKey="claimId"
                  size="small"
                  pagination={false}
                  dataSource={historyHits}
                  columns={[
                    {
                      title: '案件号', dataIndex: 'claimNo',
                      render: (v: string, h) => (
                        <Button
                          type="link" size="small" style={A11Y_CLICK_TARGET}
                          data-testid={`history-case-${h.claimId}`}
                          onClick={() => {
                            const link = buildCaseDeepLink(String(h.claimId));
                            if (link) onNavigateCase(String(h.claimId));
                          }}
                        >{v || '—'}</Button>
                      ),
                    },
                    {
                      title: '状态', dataIndex: 'status',
                      render: (v: string) => <Tag color={claimStatusMeta(v).color}>{claimStatusMeta(v).label}</Tag>,
                    },
                    {
                      title: '阶段', dataIndex: 'stage',
                      /*
                        历史案件只用于「是否重复报案」的排查，阶段中文名与当前案无关；
                        这里按状态映射到同一套阶段名，映射不到时保留原值，不猜译。
                      */
                      render: (v: string, row: { status?: string | null }) => {
                        const label = stageProgress(row?.status ?? undefined, false).label;
                        return label && label !== '未知阶段' && v ? label : (v || '—');
                      },
                    },
                    { title: '命中键', dataIndex: 'matchedKey', render: (v: string) => <Tag>{v || '—'}</Tag> },
                    {
                      title: '创建时间', dataIndex: 'createdAt',
                      /*
                        后端时间契约为 UTC；直接截断字符串会把 UTC 当本地时间展示（差 8 小时）。
                        统一走 formatDateTime 转本地时区，并把原始值放进 title 供审计核对。
                      */
                      render: (v: string) => (
                        <span title={v || undefined}>{formatDateTime(v)}</span>
                      ),
                    },
                  ]}
                />
              ),
            }]}
          />
        </AsyncBoundary>
      </Card>

      {/* ⑧ 备查区：AI 披露与口径信息——需要时可展开，不再占据首屏 */}
      <Collapse
        size="small"
        className="claim-facts"
        items={[{
          key: 'ai-disclosure',
          label: 'AI 参与披露与口径说明',
          children: (
            <div id="claim-ai-suggestion">
              <AiSuggestionCard
                claimId={claimId}
                scene="case"
                defaultCollapsed
                onErrorChange={setAiError}
                retrySignal={aiRetrySignal}
                suppressErrorAlert={hasIncident}
              />
              <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 8 }}>
                本页只呈现事实与定位，审批在核赔工作台执行；所有金额以理算与资金台账为准。
              </Typography.Text>
            </div>
          ),
        }]}
      />
    </div>
  );
}
