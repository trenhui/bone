/**
 * 案件审核态势模型（纯函数，无 React / 网络依赖）。
 *
 * <p>对标 Guidewire ClaimCenter 的「Risk Indicators + adjudication next steps」、Duck Creek
 * 的 single case view 与 SAP Fiori 1-1-3：审核人员第一屏要回答三个问题——
 * 「现在该做什么」「这单有什么坑」「哪些已核对通过」。本模块只把后端**已返回的事实**
 * 翻译成分级信号，不推断欺诈、不估算金额、不替代规则引擎结论。
 *
 * <p>时间口径：每条信号都标注来源（`source`），事实文案带时间限定（如「理算当时」），
 * 避免把历史快照当成当前状态。缺失的上游数据一律降级为「不可判断」，不显示成「无风险」。
 */

import type { CaseTab } from '../workbench/caseDeepLinks';
import type {
  AdjustmentResult, ClaimWithItemsProjection, EvidenceResp, QuotaSummary,
} from './types';
import { parseFormulaSnapshot, formatRatioPercent } from './adjustmentSnapshot';
import { formatMoney } from './money';

/** 风险等级：阻断 > 需核实 > 提示。 */
export type RiskTone = 'block' | 'review' | 'notice';

export interface ReviewSignal {
  id: string;
  tone: RiskTone;
  title: string;
  /** 事实陈述：只引用已进入前端的字段，不写推断结论。 */
  fact: string;
  /** 建议动作：可执行的下一步，不承诺处理结果。 */
  action: string;
  /** 数据出处，便于培训与审计追溯。 */
  source: string;
  /** 可跳转的作业 Tab；与 anchor 二选一，都没有表示只能阅读、不提供跳转。 */
  tab?: CaseTab;
  /**
   * 本页内的定位锚点（对应结构化事实分组 / 费用表 / 关联案件）。
   *
   * <p>为什么需要独立字段：仅靠 tab 时，凡是不属于其他作业页的信号（同意、时限、SLA）
   * 都会渲染出一个点了没反应的按钮。anchor 让「看到红灯 → 一步到字段」闭环，
   * 同时让渲染层可以按「有目标才渲染按钮」收敛，不制造假控件。
   */
  anchor?: string;
}

export interface ReviewPass {
  id: string;
  title: string;
  fact: string;
}

export interface ReviewSignals {
  signals: ReviewSignal[];
  passes: ReviewPass[];
  counts: Record<RiskTone, number>;
}

export interface ReviewSignalInput {
  head?: ClaimWithItemsProjection;
  /**
   * 案件头读取失败（区别于「仍在读取」）。
   *
   * <p>失败时必须产出数据源缺口信号；否则下游会把空信号集渲染成「无风险」，
   * 把「没读到」错当成「没有问题」——审核场景里这是 fail-open。
   */
  headLoadFailed?: boolean;
  feeItems: ClaimWithItemsProjection[];
  feeAmountSum: number;
  feeValidSum: number;
  feeValidKnown: boolean;
  amountMismatch: boolean;
  validMismatch: boolean;
  slaOverdue: boolean;
  legalOverdue: boolean;
  adjust: AdjustmentResult | null;
  adjustLoaded: boolean;
  evidences: EvidenceResp[];
  evidencesLoaded: boolean;
  quota: QuotaSummary | null;
  quotaLoaded: boolean;
  relatedCount: number;
}

/** 签收阶段创建的占位费用码：它是金额桥梁，不是医疗费用项目。 */
export const SIGN_IMPORT_PLACEHOLDER_CODE = 'SIGN-IMPORT';

export interface FeeItemView {
  /** 进入费用表与合计的行。 */
  items: ClaimWithItemsProjection[];
  /** 已有真实费用时被排除的占位行（仅供折叠审计）。 */
  hiddenPlaceholders: ClaimWithItemsProjection[];
  /** 只有占位行、真实费用尚未补录。 */
  placeholderOnly: boolean;
}

/**
 * 费用行分层：真实费用优先；占位行只在「尚无真实费用」时暂时承担金额展示。
 *
 * <p>后端签收管线为没有明细的案件创建 `SIGN-IMPORT` 占位行以承载回执金额，
 * 供任务分配与理算使用。真实费用导入后该行已冗余，若继续混在费用明细里，
 * 审核员会看到「费用明细 2 行」而实际只有 1 项医疗收费。这里按事实分层，
 * 不修改后端金额，也不把占位行伪装成医疗项目。
 */
export function selectFeeItemsForReview(all: ClaimWithItemsProjection[]): FeeItemView {
  const real = all.filter((r) => r.itemCode !== SIGN_IMPORT_PLACEHOLDER_CODE);
  const placeholders = all.filter((r) => r.itemCode === SIGN_IMPORT_PLACEHOLDER_CODE);
  if (real.length > 0) {
    return { items: real, hiddenPlaceholders: placeholders, placeholderOnly: false };
  }
  return { items: all, hiddenPlaceholders: [], placeholderOnly: all.length > 0 };
}

/**
 * 影像集合摘要（供首屏单证条上方的聚合行使用）。
 *
 * <p>为什么需要聚合而不是逐张标注：真实案件里 9 张影像的「已核验 / 已锁定 / 置信度」往往
 * 完全一致，逐张重复三行微字等于零信息量，还让真正的异常（1 张未锁定、1 张低置信）
 * 淹没在同色文本里。聚合行先给集合口径，个体卡只在**偏离集合常态**时才标状态，
 * 异常自然跳出来。
 *
 * <p>口径：`verified` 只认 `ocrStatus=DONE && verifyValid=VALID`（与信号一致）；
 * `confidenceMissing` 统计后端未给出 OCR 置信度的张数——「未提供」不是「高置信」。
 */
export interface EvidenceDigest {
  total: number;
  verified: number;
  unverified: number;
  locked: number;
  unlocked: number;
  /** 清晰度被标为 UNCLEAR / INCOMPLETE 的张数（未标注不计入异常）。 */
  clarityAbnormal: number;
  confidenceKnown: number;
  confidenceMissing: number;
  lowConfidence: number;
}

export function buildEvidenceDigest(evidences: EvidenceResp[]): EvidenceDigest {
  const evidenceTotal = evidences.length;
  const verified = evidences.filter((e) => e.ocrStatus === 'DONE' && e.verifyValid === 'VALID').length;
  const locked = evidences.filter((e) => e.locked).length;
  let confidenceKnown = 0;
  let lowConfidence = 0;
  evidences.forEach((e) => {
    if (e.ocrConfidence == null || !Number.isFinite(e.ocrConfidence)) return;
    confidenceKnown += 1;
    const normalized = Number(e.ocrConfidence) > 1 ? Number(e.ocrConfidence) / 100 : Number(e.ocrConfidence);
    if (normalized < 0.7) lowConfidence += 1;
  });
  return {
    total: evidenceTotal,
    verified,
    unverified: evidenceTotal - verified,
    locked,
    unlocked: evidenceTotal - locked,
    clarityAbnormal: evidences.filter((e) => e.clearType === 'UNCLEAR' || e.clearType === 'INCOMPLETE').length,
    confidenceKnown,
    confidenceMissing: evidenceTotal - confidenceKnown,
    lowConfidence,
  };
}

/** 核心单证：只做「有没有」的事实核对，不对影像内容做判定。 */
const CORE_DOC_TYPES: Array<{ code: string; label: string }> = [
  { code: 'ID_CARD', label: '身份证件' },
  { code: 'INVOICE', label: '发票' },
  { code: 'MEDICAL_RECORD', label: '病历/就诊记录' },
];

/**
 * 同等级信号的处理顺序（数字小 = 先做）。
 *
 * <p>为什么需要它：等级只回答「多严重」，不回答「先做哪一条」。三条同色「需核实」并排时，
 * 审核员仍要自己判断先后，这恰恰是最耗时的部分。顺序按**不处理的后果**排：
 * 合规留痕（缺同意凭据会被审计追责且写操作可能 422）→ 金额口径（直接决定赔多少）→
 * 资金（影响额度与结算，错了要冲正）→ 材料（影响可解释性）→ 登记类（补齐即可）→
 * 关联排查（需要跨案比对，耗时最长，可并行）。
 *
 * <p>未登记的 id 一律排在同级最后（900），保持 push 顺序（Array.sort 稳定），
 * 新增信号忘记登记只会退化为原顺序，不会错序或丢项。
 */
const REVIEW_PRIORITY: Record<string, number> = {
  'consent-withdrawn': 10,
  'legal-overdue': 15,
  'hang-up': 20,
  'consent-missing': 30,
  'sla-overdue': 40,
  'amount-mismatch': 50,
  'valid-mismatch': 55,
  'approved-vs-payout': 60,
  'zero-reason': 65,
  'reserve-mismatch': 70,
  'cap-reached': 75,
  'quota-not-opened': 78,
  'accumulation-snapshot': 80,
  'core-doc-missing': 100,
  'ocr-pending': 110,
  'evidence-unlocked': 115,
  'evidence-empty': 120,
  'adjust-missing': 130,
  'second-reviewer': 140,
  'reject-reason': 145,
  'related-cases': 160,
  'multi-ratio': 170,
  'deadline-unmaterialized': 180,
};

function signalPriority(signal: ReviewSignal): number {
  return REVIEW_PRIORITY[signal.id] ?? 900;
}

/** 账单级数据不可得时不制造信号；返回 null 表示「上游不可判断」。 */
function unavailable(name: string): ReviewSignal {
  return {
    id: `source-${name}`,
    tone: 'notice',
    title: `${name}数据源暂不可用`,
    fact: '本次未读到该上游数据，相关风险项无法判断；不得据此认定无风险。',
    action: '稍后重试或到对应作业页核对',
    source: '本地读取状态',
  };
}

/**
 * 金额展示统一走 `services/money.ts`（项目唯一口径：千分位 + 两位小数）。
 *
 * <p>本模块原先自带 `¥${toFixed(2)}`，与全站不一致：`¥1234567.89` 这种六七位金额在审核、
 * 对账、口述时极易看错一位。信号事实、理算摘要、一句话结论都会把金额交给客服/核赔阅读，
 * 必须与页面其他位置同口径。
 */
function money(value: number | null | undefined): string {
  return formatMoney(value);
}

/**
 * 构建审核信号：先阻断、再需核实、最后提示；同等级内按处置优先级排序。
 */
export function buildReviewSignals(input: ReviewSignalInput): ReviewSignals {
  const {
    head, feeItems, feeAmountSum, feeValidSum, feeValidKnown,
    amountMismatch, validMismatch, slaOverdue, legalOverdue,
    adjust, adjustLoaded, evidences, evidencesLoaded, quota, quotaLoaded, relatedCount,
  } = input;
  const signals: ReviewSignal[] = [];
  const passes: ReviewPass[] = [];
  if (!head) {
    // 案件头是全部风险判定的前提：读不到时必须显式声明「不可判断」，不能返回空集。
    if (input.headLoadFailed) signals.push(unavailable('案件详情'));
    const counts = {
      block: 0,
      review: 0,
      notice: signals.filter((s) => s.tone === 'notice').length,
    };
    return { signals, passes, counts };
  }

  // ── 阻断：继续处理会被后端拒绝或属监管风险 ────────────────────────────────
  if (head.consentWithdrawnFlag === 1) {
    signals.push({
      id: 'consent-withdrawn', tone: 'block',
      title: '个人信息处理同意已撤回',
      fact: '后端对分配/初审/核赔/复核/自动通过等处理动作返回 422；本系统内不可撤销。',
      action: '先完成合规处置，勿继续核赔', source: '案件头 consentWithdrawnFlag', anchor: 'claim-compliance',
    });
  }
  if (head.hangUpStatus > 0) {
    signals.push({
      id: 'hang-up', tone: 'block',
      title: '案件处于挂起状态',
      fact: '恢复前不可继续常规作业；FRAUD 挂起仅风控岗可恢复。',
      action: '前往挂起/恢复页确认原因', source: '案件头 hangUpStatus', tab: 'suspend',
    });
  }
  if (legalOverdue) {
    signals.push({
      id: 'legal-overdue', tone: 'block',
      title: '已超过法定时限',
      fact: '属监管风险事项，需立即上报并留痕。',
      action: '按流程上报并记录超时原因', source: '案件头 legalDueAt', anchor: 'claim-policy',
    });
  }

  // ── 需核实：不影响继续作业，但Decision前必须人工确认 ───────────────────────
  if (head.consentRecordId == null && head.consentWithdrawnFlag !== 1) {
    signals.push({
      id: 'consent-missing', tone: 'review',
      title: '未登记 PIPL 单独同意记录号',
      fact: '不等于未取得同意，但敏感医疗信息处理缺少可追溯的同意凭据。',
      action: '核对渠道留痕后再处理', source: '案件头 consentRecordId', anchor: 'claim-compliance',
    });
  }
  if (head.status === 'REVIEWING' && !head.secondReviewerId) {
    signals.push({
      id: 'second-reviewer', tone: 'review',
      title: '复核中但未登记第二审核人',
      fact: '复核完成前不得结案；当前第二审核人为空。',
      action: '在核赔工作台补登第二审核人', source: '案件头 secondReviewerId', tab: 'trace',
    });
  }
  if (head.status === 'CLOSED_REJECTED' && !head.rejectType) {
    signals.push({
      id: 'reject-reason', tone: 'review',
      title: '已拒赔但缺少受控原因码',
      fact: '拒赔五要素与原因码缺失会导致审计追溯断链。',
      action: '补录受控拒赔原因码', source: '案件头 rejectType', tab: 'trace',
    });
  }
  if (slaOverdue) {
    signals.push({
      id: 'sla-overdue', tone: 'review',
      title: '已超过内部作业 SLA',
      fact: '案件应优先处理，或按流程说明超时原因。',
      action: '优先排期或登记超时说明', source: '案件头 slaDueAt', anchor: 'claim-policy',
    });
  }
  if (amountMismatch) {
    signals.push({
      id: 'amount-mismatch', tone: 'review',
      title: '费用明细合计与申请金额不一致',
      fact: `明细合计 ${money(feeAmountSum)}，申请金额 ${money(head.claimAmount)}。`,
      action: '核对录入/导入口径', source: '费用明细求和 vs 案件头', anchor: 'claim-fee-detail',
    });
  }
  if (validMismatch) {
    signals.push({
      id: 'valid-mismatch', tone: 'review',
      title: '核定明细合计与核定金额不一致',
      fact: `核定明细合计 ${money(feeValidSum)}，核定金额 ${money(head.approvedAmount)}。`,
      action: '核对理算结果落库', source: '核定明细求和 vs 案件头', tab: 'adjust',
    });
  }
  if (!evidencesLoaded) {
    signals.push(unavailable('影像清单'));
  } else {
    const missing = CORE_DOC_TYPES.filter(
      (d) => !evidences.some((e) => e.docType === d.code),
    );
    if (missing.length > 0) {
      signals.push({
        id: 'core-doc-missing', tone: 'review',
        title: `缺少核心单证：${missing.map((d) => d.label).join('、')}`,
        fact: '仅按 docType 是否存在判断，未对影像内容作认定。',
        action: '到材料页补件或确认分类', source: '影像清单 docType', tab: 'material',
      });
    }
    const unparsed = evidences.filter(
      (e) => e.ocrStatus !== 'DONE' || e.verifyValid !== 'VALID',
    );
    if (unparsed.length > 0) {
      signals.push({
        id: 'ocr-pending', tone: 'review',
        title: `${unparsed.length} 张影像尚未完成解析/核验`,
        fact: `共 ${evidences.length} 张，OCR 或核验结果未达完成态；本页不推断影像内容。`,
        action: '到材料与 OCR 页逐张复核', source: '影像清单 ocrStatus/verifyValid', tab: 'material',
      });
    }
    const unlocked = evidences.filter((e) => !e.locked);
    if (unlocked.length > 0) {
      signals.push({
        id: 'evidence-unlocked', tone: 'review',
        title: `${unlocked.length} 张影像未锁定`,
        fact: '证据集锁定是理算前置条件；未锁定意味着当时理算输入未固化。',
        action: '到材料页确认锁定状态', source: '影像清单 locked', tab: 'material',
      });
    }
    if (evidences.length === 0) {
      signals.push({
        id: 'evidence-empty', tone: 'review',
        title: '该案件无已登记影像',
        fact: '后端影像清单为空，无法凭本页判断材料齐备。',
        action: '到材料页补登影像', source: '影像清单', tab: 'material',
      });
    }
  }

  const snap = parseFormulaSnapshot(adjust?.snapshot);
  if (adjustLoaded && adjust && snap) {
    if (snap.accumulationAvailable === false) {
      const accountReady = quotaLoaded && quota?.opened === true;
      signals.push({
        id: 'accumulation-snapshot',
        tone: accountReady ? 'notice' : 'review',
        title: accountReady
          ? '理算当时的累计账快照不可用（当前账户已开立）'
          : '理算当时未解析到跨案累计账',
        fact: accountReady
          ? '这是理算时刻的历史值；当前额度账户已开户，如需反映最新累计口径须走受控重算。'
          : '资金阶段会在建单前 fail-closed 拒绝占额（SC_CLAIM_QUOTA_NOT_FOUND）。',
        action: accountReady ? '到理算归因查看快照口径' : '先开立额度账户再建结算单',
        source: '理算快照 accumulationAvailable + 当前额度账户 opened',
        tab: accountReady ? 'adjust' : 'fund',
      });
    }
    if (snap.zeroReason) {
      signals.push({
        id: 'zero-reason', tone: 'review',
        title: '理算产生零赔付归因',
        fact: `引擎记录 zeroReason=${snap.zeroReason}；禁止把零赔付解释成「无风险」。`,
        action: '到理算归因页查看零赔付原因', source: '理算快照 zeroReason', tab: 'adjust',
      });
    }
    if (head.approvedAmount != null && adjust.totalAmount != null
      && Math.abs(Number(head.approvedAmount) - Number(adjust.totalAmount)) > 0.01) {
      signals.push({
        id: 'approved-vs-payout', tone: 'notice',
        title: '核定合理费用与理算应付不同（口径差异）',
        fact: `核定 ${money(head.approvedAmount)} 是合理费用，理算 ${money(adjust.totalAmount)} 是扣减/比例后应付，两者不应直接相加。`,
        action: '看四步计算与比例口径', source: '案件头 approvedAmount vs 理算 totalAmount', tab: 'adjust',
      });
    }
    if (snap.payPercent == null) {
      signals.push({
        id: 'multi-ratio', tone: 'notice',
        title: '本案使用多维比例，未折叠为单一百分比',
        fact: '快照 payPercent 为空；展示与解释须回到明细行，不能假定统一比例。',
        action: '查看归因明细的比例行', source: '理算快照 payPercent', tab: 'adjust',
      });
    }
  } else if (adjustLoaded && !adjust) {
    signals.push({
      id: 'adjust-missing', tone: 'review',
      title: '尚无理算结果',
      fact: '后端未返回理算结论，不能据此判断赔付金额是否合理。',
      action: '完成材料锁定与责任配置后执行理算', source: '理算查询', tab: 'adjust',
    });
  } else if (!adjustLoaded) {
    signals.push(unavailable('理算结果'));
  }

  if (quotaLoaded && quota && quota.opened) {
    if (adjust && Math.abs(Number(quota.frozen) - Number(adjust.totalAmount)) > 0.01) {
      signals.push({
        id: 'reserve-mismatch', tone: 'review',
        title: '资金预占与理算应付不一致',
        fact: `已冻结 ${money(quota.frozen)}，理算应付 ${money(adjust.totalAmount)}。`,
        action: '到资金与结算页核对结算单', source: '额度账户 frozen vs 理算 totalAmount', tab: 'fund',
      });
    }
    if (quota.capReached) {
      signals.push({
        id: 'cap-reached', tone: 'review',
        title: '额度上限已触达',
        fact: `年度额度 ${money(quota.initial)}，已扣减 ${money(quota.claimed)}，已冻结 ${money(quota.frozen)}。`,
        action: '核对责任账与控额规则', source: '额度账户 capReached', tab: 'fund',
      });
    }
  } else if (quotaLoaded && (!quota || !quota.opened)) {
    signals.push({
      id: 'quota-not-opened', tone: 'review',
      title: '额度账户尚未开立',
      fact: '三值模型尚无账户数据；理算结论本身不自动占额，资金阶段须人工建单。',
      action: '到资金与结算页开户/建单', source: '额度账户 opened', tab: 'fund',
    });
  } else if (!quotaLoaded) {
    signals.push(unavailable('额度账户'));
  }

  if (relatedCount >= 3) {
    signals.push({
      id: 'related-cases', tone: 'review',
      title: `同被保人命中 ${relatedCount} 件历史案件`,
      fact: '服务端按证件关联命中的案件数；未命中不等于无风险，命中也不等于欺诈。',
      action: '见下方关联案件，确认是否重复报案', source: '关联案件检索', anchor: 'claim-related-cases',
    });
  }
  if (!head.slaDueAt && !head.legalDueAt) {
    signals.push({
      id: 'deadline-unmaterialized', tone: 'notice',
      // 「未物化」是数据层说法：审核员只需要知道「时限还没算出来，不能当成不限时」
      title: '作业时限与法定时限尚未生成',
      fact: '后端尚未产出时限数据；本页不估算截止时间，也不代表不受时限约束。',
      action: '按普通时效关注，勿当成已豁免', source: '案件头 slaDueAt/legalDueAt', anchor: 'claim-policy',
    });
  }

  // ── 已核对通过：避免只有红灯造成审核疲劳 ──────────────────────────────────
  if (feeItems.length > 0 && !amountMismatch) {
    passes.push({ id: 'amount-consistent', title: '明细合计与申请金额一致', fact: `${money(feeAmountSum)} = ${money(head.claimAmount)}` });
  }
  if (head.approvedAmount != null && feeValidKnown && !validMismatch) {
    passes.push({ id: 'valid-consistent', title: '核定明细合计与核定金额一致', fact: `${money(feeValidSum)} = ${money(head.approvedAmount)}` });
  }
  if (evidencesLoaded && evidences.length > 0) {
    const missing = CORE_DOC_TYPES.filter((d) => !evidences.some((e) => e.docType === d.code));
    if (missing.length === 0) {
      passes.push({ id: 'core-docs', title: '核心单证类型齐备', fact: '身份证件 / 发票 / 病历均已登记（内容仍需人工核验）' });
    }
    if (evidences.every((e) => e.locked)) {
      passes.push({ id: 'evidence-locked', title: '影像证据集已锁定', fact: `${evidences.length} 张影像均为已锁定状态` });
    }
  }
  if (quotaLoaded && quota?.opened) {
    const conserved = Math.abs(quota.available - (quota.initial - quota.claimed - quota.frozen)) <= 0.01;
    if (conserved) {
      passes.push({
        id: 'three-value', title: '额度三值守恒',
        fact: `${money(quota.available)} = ${money(quota.initial)} − ${money(quota.claimed)} − ${money(quota.frozen)}`,
      });
    }
    if (adjust && Math.abs(Number(quota.frozen) - Number(adjust.totalAmount)) <= 0.01) {
      passes.push({ id: 'reserve-ok', title: '预占金额与理算应付一致', fact: `已冻结 ${money(quota.frozen)}` });
    }
  }
  if (head.consentRecordId && head.consentWithdrawnFlag !== 1) {
    passes.push({ id: 'consent-ok', title: '同意记录已登记且未撤回', fact: `记录号 ${head.consentRecordId}` });
  }
  if (relatedCount === 0) {
    passes.push({ id: 'no-related', title: '未发现同被保人历史案件', fact: '不等于无风险（仍以规则引擎为准）' });
  }

  const rank: Record<RiskTone, number> = { block: 0, review: 1, notice: 2 };
  // 先按等级，再按「不处理的后果」排处理顺序；同级同权重保持构建顺序（sort 稳定）。
  signals.sort((a, b) => rank[a.tone] - rank[b.tone] || signalPriority(a) - signalPriority(b));
  const counts = {
    block: signals.filter((s) => s.tone === 'block').length,
    review: signals.filter((s) => s.tone === 'review').length,
    notice: signals.filter((s) => s.tone === 'notice').length,
  };
  return { signals, passes, counts };
}

/** 审核作业阶段（5 步）：展示「现在到哪了」，不改写后端状态机。 */
export const REVIEW_STAGES = ['签收建案', '初审', '理算', '核赔复核', '资金结算'] as const;

/**
 * 已完成阶段数（不是「当前阶段下标」）。
 *
 * <p>带「已…」语义的状态必须把该阶段算作完成：`PRE_EXAMINED` 是「已初审」，
 * 若仍把它当第 1 步「初审进行中」，页面会同时出现「已初审」徽标和「当前处于初审环节」，
 * 审核员无法判断到底做没做完。`ACCEPTED`（已受理）同理，签收建案已完成。
 */
export function stageDoneCount(status?: string): number {
  switch (status) {
  case 'DRAFT':
    return 0;
  case 'ACCEPTED':
  case 'PENDING_PRE_EXAM':
  case 'PRE_EXAMINING':
  case 'AUTO_PRE_EXAMINING':
  case 'EVIDENCE_SUBMITTING':
    return 1;
  case 'PRE_EXAMINED':
  case 'PENDING_ADJUST':
  case 'ADJUSTING':
    return 2;
  case 'ADJUSTED':
  case 'REVIEWING':
  case 'CLOSED_REJECTED':
  case 'APPEALING':
    return 3;
  case 'FINISHED':
    return REVIEW_STAGES.length;
  default:
    return 0;
  }
}

export interface StageProgress {
  /** 已完成阶段数。 */
  done: number;
  /** 当前应处理的阶段下标；`null` 表示五步已全部完成。 */
  active: number | null;
  /** 当前阶段名，全流程走完时为「已结案」。 */
  label: string;
}

/**
 * 阶段进度：状态给出下限，已落库的理算结果可把「理算」判为完成。
 *
 * <p>自动理算会在状态推进前就写入结果；如果只看状态，页面会一边显示应付金额、
 * 一边把审核员指回「理算」，等于让他重做已完成的工作。
 */
export function stageProgress(status: string | undefined, hasAdjust: boolean): StageProgress {
  const fromStatus = stageDoneCount(status);
  const done = hasAdjust ? Math.max(fromStatus, 3) : fromStatus;
  if (done >= REVIEW_STAGES.length) return { done, active: null, label: '已结案' };
  return { done, active: done, label: REVIEW_STAGES[done] ?? '未知阶段' };
}

export interface NextReviewStep {
  label: string;
  hint: string;
  tab?: CaseTab;
  /** 终态只读：不提供作业入口。 */
  readOnly?: boolean;
}

/**
 * 下一步动作：按后端状态给出**导航**，不在概览页直接调用决策 API。
 *
 * <p>终审必须走核赔工作台（幂等键、拒赔五要素、双人复核与 token 主体校验都在那里），
 * 在概览页另造一个决策入口会绕过状态机，因此这里只做「带案件上下文前往」。
 */
export function nextReviewStep(status?: string, hasAdjust = false): NextReviewStep {
  switch (status) {
  case 'DRAFT':
  case 'ACCEPTED':
  case 'PENDING_PRE_EXAM':
  case 'PRE_EXAMINING':
  case 'AUTO_PRE_EXAMINING':
  case 'EVIDENCE_SUBMITTING':
    return { label: '前往材料与 OCR 核验', hint: '当前处于初审环节；终审入口在核赔工作台，尚未开放。', tab: 'material' };
  case 'PRE_EXAMINED':
    /*
      自动理算会在状态推进前就落库结果。此时再让审核员「回材料核验」，
      等于把已完成的两步重做一遍；下一步应是核赔复核（与阶段条同源）。
    */
    return hasAdjust
      ? { label: '前往决策与追溯', hint: '初审与理算已完成；终审在核赔工作台执行，本页只做带上下文跳转。', tab: 'trace' }
      : { label: '前往材料与 OCR 核验', hint: '当前处于初审环节；终审入口在核赔工作台，尚未开放。', tab: 'material' };
  case 'PENDING_ADJUST':
  case 'ADJUSTING':
    return { label: '前往理算归因', hint: '理算完成后才能进入核赔终审。', tab: 'adjust' };
  case 'ADJUSTED':
    return { label: '打开核赔工作台终审', hint: '已达 ADJUSTED；大额案件须发起双人复核，本页不代做决策。', tab: 'trace' };
  case 'REVIEWING':
    return { label: '前往复核结论', hint: '复核中；禁止自我复核，仍需第二审核人登记。', tab: 'trace' };
  case 'APPEALING':
    return { label: '前往申诉复议', hint: '案件处于申诉复议阶段。', tab: 'appeal' };
  case 'FINISHED':
    return { label: '案件已结案（只读）', hint: '已结案，不再提供作业入口。', readOnly: true };
  case 'CLOSED_REJECTED':
    return { label: '已拒赔结案（只读）', hint: '拒赔已结案，如需变更请走申诉复议。', readOnly: true };
  default:
    return { label: '当前状态未登记下一步', hint: '未知状态不猜测作业入口，请到工作台确认。', readOnly: true };
  }
}

/** 理算摘要（供决策带使用）：金额与比例只引用快照，缺失不补 0。 */
export function adjustBrief(adjust: AdjustmentResult | null): string {
  if (!adjust) return '尚无理算结果';
  const snap = parseFormulaSnapshot(adjust.snapshot);
  const pct = snap?.payPercent == null ? '多维比例（见明细）' : formatRatioPercent(snap.payPercent);
  return `应付 ${money(adjust.totalAmount)} · 比例 ${pct}`;
}

/**
 * 金额链「理算应付」节点的副标：只说驱动因素（比例），不重复节点本身已显示的金额。
 *
 * <p>节点标题是「理算应付」、值是「¥90.00」，副标再写「应付 ¥90.00 · 比例 90%」等于同一行说三遍，
 * 审核员要在重复信息里找那个真正有用的比例。
 */
export function adjustRatioNote(adjust: AdjustmentResult | null): string {
  if (!adjust) return '尚无理算结果';
  const snap = parseFormulaSnapshot(adjust.snapshot);
  const pct = snap?.payPercent == null ? '多维比例（见明细）' : formatRatioPercent(snap.payPercent);
  return `按 ${pct} 比例计算`;
}

/**
 * 一句话结论（个案 storyline）：把「处于什么环节、赔多少、钱冻了没、几项要核实」压成一句。
 *
 * <p>对标 Guidewire 的 claim summary：审核员交接、写工单、口述给同事时需要的是一句话，
 * 而不是自己从七个区块里拼。这里只做**已有事实的串联**：
 * 金额取后端字段、比例取理算快照、风险只报计数、SLA 只报是否超时，不推断、不估算。
 *
 * <p>增强事实仍在读取时明确写「读取中」，避免把「尚未取到」说成「没有」。
 */
export interface StorylineInput {
  head?: ClaimWithItemsProjection | null;
  adjust?: AdjustmentResult | null;
  quota?: QuotaSummary | null;
  counts?: Record<RiskTone, number>;
  sla?: SlaRemaining;
  /** 理算与额度两类增强事实是否已读取完成；未完成时不输出金额结论。 */
  factsLoaded?: boolean;
}

export function buildStoryline({
  head, adjust, quota, counts, sla, factsLoaded = true,
}: StorylineInput): string {
  if (!head) return '尚未取得案件事实。';
  const progress = stageProgress(head.status, Boolean(adjust));
  const parts: string[] = [
    progress.active == null ? '五个环节已全部完成' : `当前处于${progress.label}环节`,
  ];

  if (!factsLoaded) {
    parts.push('理算与资金事实读取中');
    return `${parts.join('，')}。`;
  }

  // 金额只留在金额链与费用表：结论句只回答「发生了什么、下一步做什么」，避免同屏重复阅读
  if (adjust) {
    parts.push('已完成理算');
  } else {
    parts.push('尚无理算结果');
  }
  if (!quota?.opened) {
    parts.push('额度账户未开户（理算不自动占额）');
  }

  if (counts) {
    if (counts.block > 0) {
      parts.push(`${counts.block} 项阻断、${counts.review} 项需核实，建议先处理阻断项`);
    } else if (counts.review > 0) {
      parts.push(`${counts.review} 项需核实、0 项阻断，建议逐项核实`);
    } else {
      parts.push('未发现阻断或需核实信号（不等于无风险），可按常规核赔推进');
    }
  }
  if (sla?.overdue) parts.push('已超内部作业 SLA');

  return `${parts.join('，')}。`;
}

// ── 综合风险指数 / SLA 时效 / 审核摘要（纯函数，供决策带与提效按钮复用） ────────────

/** 风险等级（三级）。 */
export type RiskLevel = 'low' | 'medium' | 'high';

export interface RiskScore {
  /** 0-100，规则加权后封顶。 */
  score: number;
  level: RiskLevel;
  /** 主要驱动项标题（阻断优先，其次需核实，最多 3 条）。 */
  drivers: string[];
  /** 口径说明：明确这是规则加权而非模型评分。 */
  formula: string;
}

const RISK_WEIGHT: Record<RiskTone, number> = { block: 40, review: 12, notice: 3 };

/**
 * 综合风险指数：把分级计数压成一个可扫读的分数与等级。
 *
 * <p>这不是模型评分，也不预测欺诈；只是把「阻断 / 需核实 / 提示」按固定权重求和，
 * 帮助审核员在同一屏内判断「这单整体需要多小心」。口径固定、可复算、可解释，
 * 权重写在 formula 里随界面展示，避免被误当成黑盒评分。
 */
export function computeRiskScore(
  counts: Record<RiskTone, number>,
  signals: ReviewSignal[],
): RiskScore {
  const raw = counts.block * RISK_WEIGHT.block
    + counts.review * RISK_WEIGHT.review
    + counts.notice * RISK_WEIGHT.notice;
  const score = Math.min(100, raw);
  const level: RiskLevel = score >= 60 ? 'high' : score >= 25 ? 'medium' : 'low';
  const drivers = [
    ...signals.filter((s) => s.tone === 'block'),
    ...signals.filter((s) => s.tone === 'review'),
  ].slice(0, 3).map((s) => s.title);
  return {
    score,
    level,
    drivers,
    formula: `阻断×${RISK_WEIGHT.block} + 需核实×${RISK_WEIGHT.review} + 提示×${RISK_WEIGHT.notice}，封顶 100（规则加权，非模型评分）`,
  };
}

export const RISK_LEVEL_LABEL: Record<RiskLevel, string> = {
  low: '低风险', medium: '中风险', high: '高风险',
};
export const RISK_LEVEL_COLOR: Record<RiskLevel, string> = {
  low: 'green', medium: 'orange', high: 'red',
};

export interface SlaRemaining {
  text: string;
  overdue: boolean;
  known: boolean;
}

/** SLA 倒计时：只按后端物化的截止时间计算，未物化时明说，不估算、不补默认时限。 */
export function slaRemaining(dueAt: string | null | undefined, now: number = Date.now()): SlaRemaining {
  // 「未物化」是内部数据层说法；审核员看不懂，也不知道该不该等。说「未起算」并解释才有用。
  if (!dueAt) return { text: '时效未起算', overdue: false, known: false };
  const t = new Date(dueAt).getTime();
  if (Number.isNaN(t)) return { text: '时效未起算', overdue: false, known: false };
  const diff = t - now;
  const abs = Math.abs(diff);
  const h = Math.floor(abs / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  return diff >= 0
    ? { text: `时效剩余 ${h}h${m}m`, overdue: false, known: true }
    : { text: `时效已超 ${h}h${m}m`, overdue: true, known: true };
}

export interface DigestInput {
  claimId: string;
  head?: ClaimWithItemsProjection;
  adjust: AdjustmentResult | null;
  quota: QuotaSummary | null;
  signals: ReviewSignals;
  riskScore: RiskScore;
  nextStep: NextReviewStep;
}

/**
 * 生成可粘贴的审核摘要：只复述已取得的事实，末尾声明不构成审批结论。
 *
 * <p>审核员常要把结论粘到工单 / IM / 邮件里；手抄容易漏金额与风险项，这里按固定模板
 * 输出，金额一律走 formatMoney 口径，缺失字段显式写「— / 未开户」，绝不补 0。
 */
export function buildReviewDigest(input: DigestInput): string {
  const { claimId, head, adjust, quota, signals, riskScore, nextStep } = input;
  const lines: string[] = [];
  lines.push(`【理赔审核摘要】案件 ${head?.claimNo || claimId}`);
  if (head) {
    const stage = stageProgress(head.status, Boolean(adjust)).label;
    lines.push(`状态：${head.status}${head.externalStatus ? `（TPA ${head.externalStatus}）` : ''}｜阶段：${stage}`);
  }
  const amount = [
    `申请 ${money(head?.claimAmount)}`,
    `核定 ${money(head?.approvedAmount)}`,
    `应付 ${money(adjust?.totalAmount)}`,
  ].join(' → ');
  lines.push(`金额：${amount}${adjust ? `｜${adjustBrief(adjust)}` : ''}`);
  if (quota?.opened) {
    lines.push(`资金：已冻结 ${money(quota.frozen)}，可用 ${money(quota.available)}`);
  } else {
    lines.push('资金：额度账户未开户（理算不自动占额）');
  }
  lines.push(
    `风险：${signals.counts.block} 阻断 / ${signals.counts.review} 需核实 / ${signals.counts.notice} 提示`
    + `（指数 ${riskScore.score} · ${RISK_LEVEL_LABEL[riskScore.level]}）`,
  );
  const pending = [
    ...signals.signals.filter((s) => s.tone === 'block'),
    ...signals.signals.filter((s) => s.tone === 'review'),
  ];
  if (pending.length > 0) {
    lines.push(`待核实：${pending.map((s) => s.title).join('；')}`);
  }
  lines.push(`下一步：${nextStep.label}${nextStep.hint ? `（${nextStep.hint}）` : ''}`);
  lines.push('—— 以上由系统按已取得事实生成，不构成审批结论；终审在核赔工作台执行。');
  return lines.join('\n');
}
