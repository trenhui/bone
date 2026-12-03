import { describe, expect, it } from 'vitest';
import type { AdjustmentResult, ClaimWithItemsProjection, EvidenceResp, QuotaSummary } from './types';
import {
  adjustRatioNote, buildEvidenceDigest, buildReviewDigest, buildReviewSignals, buildStoryline,
  computeRiskScore,
  nextReviewStep, selectFeeItemsForReview, slaRemaining, stageDoneCount, stageProgress,
  type ReviewSignalInput,
} from './reviewSignals';

/** 后端扁平投影：案件头行同样带 item* 列（无明细时为 null），造数须与契约一致。 */
const emptyItem = {
  itemId: null, itemName: null, itemCode: null, itemCategory: null,
  itemQuantity: null, itemUnitPrice: null, itemAmount: null, itemValidAmount: null,
  itemFeeCode: null, itemSocialFlag: null, itemMedicalType: null,
  itemPoolingAmount: null, itemSelfPay1: null, itemSelfPay2: null,
  itemSelfPayC: null, itemThirdPartyPaid: null, itemInvalidAmount: null,
  invoiceDate: null, hospitalCode: null, diagnosisCode: null, itemDepartment: null,
};

const head = (overrides: Partial<ClaimWithItemsProjection> = {}): ClaimWithItemsProjection => ({
  ...emptyItem,
  claimId: '266400019001', claimNo: '266400019001', reportId: 'r', reportNo: 'RP-1',
  policyNo: '890000029275', planId: 'PLAN', insuredIdHash: 'masked',
  consentRecordId: null, consentWithdrawnFlag: 0,
  claimType: 'OUTPATIENT', status: 'PRE_EXAMINED', externalStatus: 'REVIEWING',
  stage: 'PRE_EXAM', hangUpStatus: 0, invoiceCode: '', invoiceNo: '102225Z',
  outInsureTime: '2026-04-10T07:58:12Z', sourceChannel: '1', sourceSystem: 'pk_tpa',
  claimAmount: 100, approvedAmount: 100,
  firstReviewerId: '', secondReviewerId: '', rejectComment: '', rejectType: '',
  planVersion: '', createdAt: '2026-04-10T07:58:12Z',
  ...overrides,
});

const adjust = (accumulationAvailable: boolean): AdjustmentResult => ({
  calculationId: 'calc', totalAmount: 90, formulaHash: 'hash',
  snapshot: JSON.stringify({
    payPercent: 90, base: 100, total: 90, accumulationAvailable,
    deductibleKind: 'ABSOLUTE', deductibleTarget: 'CALCULATED_AMOUNT',
  }),
  lines: [],
});

const evidence = (docType: string): EvidenceResp => ({
  id: `ev-${docType}`, claimId: '266400019001', docType,
  ocrStatus: 'PENDING', verifyValid: 'UNKNOWN', locked: true,
});

const quota: QuotaSummary = {
  quotaYear: 2026, quotaYearBasis: 'CALENDAR', opened: true,
  initial: 100000, claimed: 0, frozen: 90, deductibleUsed: 0,
  capUsed: 0, available: 99910, capReached: false, transactions: [],
};

const input = (overrides: Partial<ReviewSignalInput> = {}): ReviewSignalInput => ({
  head: head(),
  feeItems: [{
    ...head(), itemId: 'item-1', itemName: '治疗费', itemAmount: 100,
    itemValidAmount: 100, itemInvalidAmount: 0,
  }],
  feeAmountSum: 100, feeValidSum: 100, feeValidKnown: true,
  amountMismatch: false, validMismatch: false, slaOverdue: false, legalOverdue: false,
  adjust: adjust(false), adjustLoaded: true,
  evidences: ['ID_CARD', 'INVOICE', 'MEDICAL_RECORD', 'LIST', 'SIGNATURE'].map(evidence),
  evidencesLoaded: true,
  quota, quotaLoaded: true,
  relatedCount: 9,
  ...overrides,
});

describe('审核风险信号：只翻译后端事实，不推断风险', () => {
  it('真实案件形态：9 张影像未解析、9 件关联案、金额口径差异与历史累计账快照分级正确', () => {
    const result = buildReviewSignals(input());
    const ids = result.signals.map((s) => s.id);
    expect(ids).toContain('consent-missing');
    expect(ids).toContain('ocr-pending');
    expect(ids).toContain('related-cases');
    expect(ids).toContain('approved-vs-payout');
    // 当前账户已开户 ⇒ 历史快照只作口径提示，不误报为资金阻断
    const snap = result.signals.find((s) => s.id === 'accumulation-snapshot');
    expect(snap?.tone).toBe('notice');
    expect(snap?.fact).toContain('历史值');
    // 已核对通过项必须存在，避免只有红灯造成审核疲劳
    const passed = result.passes.map((p) => p.id);
    expect(passed).toContain('three-value');
    expect(passed).toContain('reserve-ok');
    expect(passed).toContain('amount-consistent');
    expect(result.counts.block).toBe(0);
  });

  it('同意撤回/挂起/法定超时优先列为阻断，且排在其他信号之前', () => {
    const result = buildReviewSignals(input({
      head: head({ consentWithdrawnFlag: 1, hangUpStatus: 1 }), legalOverdue: true,
    }));
    expect(result.counts.block).toBe(3);
    expect(result.signals.slice(0, 3).map((s) => s.id)).toEqual(
      expect.arrayContaining(['consent-withdrawn', 'hang-up', 'legal-overdue']),
    );
  });

  it('上游数据不可得时显示不可判断，绝不显示无风险', () => {
    const result = buildReviewSignals(input({
      adjustLoaded: false, evidencesLoaded: false, quotaLoaded: false,
      adjust: null, evidences: [], quota: null, relatedCount: 0,
    }));
    const ids = result.signals.map((s) => s.id);
    expect(ids).toContain('source-理算结果');
    expect(ids).toContain('source-影像清单');
    expect(ids).toContain('source-额度账户');
    expect(result.signals.some((s) => s.fact.includes('不得据此认定无风险'))).toBe(true);
  });

  it('案件头读取失败时必须产出数据源缺口，不能返回空信号集让下游误判为无风险', () => {
    const failed = buildReviewSignals(input({ head: undefined, headLoadFailed: true }));
    expect(failed.signals.map((s) => s.id)).toContain('source-案件详情');
    expect(failed.counts.notice).toBe(1);
    expect(failed.counts.block).toBe(0);
    expect(failed.counts.review).toBe(0);

    // 仍在读取（未失败）不制造缺口，避免把「加载中」说成「读取失败」
    const loading = buildReviewSignals(input({ head: undefined, headLoadFailed: false }));
    expect(loading.signals).toEqual([]);
    expect(loading.counts.notice).toBe(0);
  });

  it('未开户时累计账缺失升级为需核实，预占不等于理算时给出不一致信号', () => {
    const result = buildReviewSignals(input({
      quota: { ...quota, opened: false, frozen: 0, available: 0 },
    }));
    expect(result.signals.find((s) => s.id === 'accumulation-snapshot')?.tone).toBe('review');
    expect(result.signals.find((s) => s.id === 'quota-not-opened')?.tone).toBe('review');
  });
});

describe('签收占位费用分层：真实费用优先，占位行不伪装成医疗项目', () => {
  it('已有真实费用时排除 SIGN-IMPORT 占位行', () => {
    const real = { ...head(), itemId: 'real', itemName: '治疗费', itemCode: 'Z554', itemAmount: 100 };
    const placeholder = { ...head(), itemId: 'ph', itemName: '签收导入占位费用', itemCode: 'SIGN-IMPORT', itemAmount: 0 };
    const view = selectFeeItemsForReview([real, placeholder]);
    expect(view.items.map((r) => r.itemId)).toEqual(['real']);
    expect(view.hiddenPlaceholders.map((r) => r.itemId)).toEqual(['ph']);
    expect(view.placeholderOnly).toBe(false);
  });

  it('只有占位行时保留展示并标记待补录，不把金额丢掉', () => {
    const placeholder = { ...head(), itemId: 'ph', itemCode: 'SIGN-IMPORT', itemAmount: 100 };
    const view = selectFeeItemsForReview([placeholder]);
    expect(view.items).toHaveLength(1);
    expect(view.hiddenPlaceholders).toHaveLength(0);
    expect(view.placeholderOnly).toBe(true);
  });
});

describe('同级信号按「不处理的后果」排处理顺序', () => {
  it('需核实内部：合规留痕 → 金额口径 → 材料 → 关联排查', () => {
    const result = buildReviewSignals(input({ amountMismatch: true }));
    const reviewIds = result.signals.filter((s) => s.tone === 'review').map((s) => s.id);
    expect(reviewIds.indexOf('consent-missing')).toBeLessThan(reviewIds.indexOf('amount-mismatch'));
    expect(reviewIds.indexOf('amount-mismatch')).toBeLessThan(reviewIds.indexOf('ocr-pending'));
    expect(reviewIds.indexOf('ocr-pending')).toBeLessThan(reviewIds.indexOf('related-cases'));
  });

  it('等级优先于顺序：阻断永远排在需核实/提示之前', () => {
    const result = buildReviewSignals(input({
      head: head({ hangUpStatus: 1 }), amountMismatch: true,
    }));
    const tones = result.signals.map((s) => s.tone);
    const firstNonBlock = tones.findIndex((t) => t !== 'block');
    // 阻断之后不得再出现阻断
    expect(tones.slice(firstNonBlock).every((t) => t !== 'block')).toBe(true);
  });
});

describe('影像集合摘要：先给集合口径，异常才逐张标注', () => {
  it('全部待核验时如实计数，未提供置信度单独统计', () => {
    const digest = buildEvidenceDigest(['ID_CARD', 'INVOICE', 'MEDICAL_RECORD', 'LIST', 'SIGNATURE'].map(evidence));
    expect(digest.total).toBe(5);
    expect(digest.verified).toBe(0);
    expect(digest.unverified).toBe(5);
    expect(digest.locked).toBe(5);
    expect(digest.unlocked).toBe(0);
    // 「未提供」不是「高置信」：必须单独计数，不能并进 confidenceKnown
    expect(digest.confidenceKnown).toBe(0);
    expect(digest.confidenceMissing).toBe(5);
  });

  it('已核验要求 OCR 完成「且」核验通过；低置信与清晰度异常分别计数', () => {
    const digest = buildEvidenceDigest([
      { id: 'a', claimId: 'c', docType: 'INVOICE', ocrStatus: 'DONE', verifyValid: 'VALID', locked: true, ocrConfidence: 0.95 },
      // OCR 完成但核验未通过：不算已核验
      { id: 'b', claimId: 'c', docType: 'INVOICE', ocrStatus: 'DONE', verifyValid: 'INVALID', locked: false, ocrConfidence: 0.5 },
      { id: 'c', claimId: 'c', docType: 'INVOICE', ocrStatus: 'PENDING', verifyValid: 'UNKNOWN', locked: true, ocrConfidence: 55 },
      { id: 'd', claimId: 'c', docType: 'INVOICE', ocrStatus: 'PENDING', verifyValid: 'UNKNOWN', locked: true, clearType: 'UNCLEAR' },
    ]);
    expect(digest.verified).toBe(1);
    expect(digest.unverified).toBe(3);
    expect(digest.unlocked).toBe(1);
    expect(digest.lowConfidence).toBe(2); // 0.5 直接是低置信；55 按百分数归一为 0.55 同为低置信
    expect(digest.clarityAbnormal).toBe(1);
    expect(digest.confidenceMissing).toBe(1); // 只有 d 未提供
  });
});

describe('审核下一步动作：只导航，不在概览页代替核赔决策', () => {
  it('未到理算阶段去材料，ADJUSTED 去核赔工作台，FINISHED 只读', () => {
    expect(nextReviewStep('PRE_EXAMINED').tab).toBe('material');
    // 已初审 + 已有理算结果：下一步是核赔复核，不是回材料页
    expect(nextReviewStep('PRE_EXAMINED', true).tab).toBe('trace');
    expect(nextReviewStep('ADJUSTED').tab).toBe('trace');
    expect(nextReviewStep('FINISHED').readOnly).toBe(true);
  });

  it('阶段进度按「已完成」语义映射，未知状态不猜测', () => {
    // 已受理 = 签收建案完成；已初审 = 初审完成。若把「已…」当成「进行中」，页面会自相矛盾。
    expect(stageDoneCount('ACCEPTED')).toBe(1);
    expect(stageDoneCount('PRE_EXAMINED')).toBe(2);
    expect(stageDoneCount('ADJUSTING')).toBe(2);
    expect(stageDoneCount('REVIEWING')).toBe(3);
    expect(stageDoneCount('FINISHED')).toBe(5);
    expect(stageDoneCount('UNKNOWN_STATUS')).toBe(0);
  });

  it('已落库的理算结果把「理算」判为完成，不把审核员指回重做', () => {
    expect(stageProgress('PRE_EXAMINED', true)).toEqual({ done: 3, active: 3, label: '核赔复核' });
    expect(stageProgress('PRE_EXAMINED', false).label).toBe('理算');
    expect(stageProgress('FINISHED', true).active).toBeNull();
  });
});

describe('综合风险指数 / SLA 时效 / 一键审核摘要', () => {
  const sig = (id: string, tone: 'block' | 'review' | 'notice', title: string) => (
    { id, tone, title, fact: '', action: '', source: '' }
  );

  it('风险指数按固定权重求和，等级与主要驱动可解释', () => {
    const signals = [sig('b', 'block', '阻断A'), sig('r1', 'review', '需核实B'), sig('r2', 'review', '需核实C')];
    const s = computeRiskScore({ block: 1, review: 2, notice: 3 }, signals);
    expect(s.score).toBe(73); // 40 + 12×2 + 3×3
    expect(s.level).toBe('high');
    expect(s.drivers).toEqual(['阻断A', '需核实B', '需核实C']);
    expect(s.formula).toContain('非模型评分');
  });

  it('风险指数封顶 100；无信号时为低风险', () => {
    const five = Array.from({ length: 5 }, (_, i) => sig(`b${i}`, 'block', `阻断${i}`));
    expect(computeRiskScore({ block: 5, review: 0, notice: 0 }, five).score).toBe(100);
    expect(computeRiskScore({ block: 0, review: 0, notice: 0 }, []).level).toBe('low');
  });

  it('时效：未起算明说，未到期与超期分别计算，不估算默认时限', () => {
    expect(slaRemaining(null)).toEqual({ text: '时效未起算', overdue: false, known: false });
    const now = Date.parse('2026-12-01T10:00:00Z');
    expect(slaRemaining('2026-12-01T12:30:00Z', now).text).toBe('时效剩余 2h30m');
    expect(slaRemaining('2026-12-01T08:00:00Z', now)).toEqual({ text: '时效已超 2h0m', overdue: true, known: true });
  });

  it('审核摘要含金额流向、风险指数与「不构成审批结论」', () => {
    const built = buildReviewDigest({
      claimId: '266400019001',
      head: head({ claimAmount: 100, approvedAmount: 100, status: 'PRE_EXAMINED' }),
      adjust: adjust(true),
      quota,
      signals: { signals: [], passes: [], counts: { block: 0, review: 1, notice: 0 } },
      riskScore: { score: 12, level: 'low', drivers: [], formula: 'x' },
      nextStep: nextReviewStep('PRE_EXAMINED'),
    });
    expect(built).toContain('申请 ¥100.00');
    expect(built).toContain('应付 ¥90.00');
    expect(built).toContain('已冻结 ¥90.00');
    expect(built).toContain('不构成审批结论');
  });

  it('审核摘要：额度未开户时明确写未开户，不补 0', () => {
    const built = buildReviewDigest({
      claimId: '266400019001',
      head: head(),
      adjust: adjust(true),
      quota: { ...quota, opened: false },
      signals: { signals: [], passes: [], counts: { block: 0, review: 0, notice: 0 } },
      riskScore: { score: 0, level: 'low', drivers: [], formula: 'x' },
      nextStep: nextReviewStep('PRE_EXAMINED'),
    });
    expect(built).toContain('未开户');
    expect(built).not.toContain('已冻结');
  });
});

describe('一句话结论（storyline）：只串联已有事实，缺数据不说成没有', () => {
  it('只讲环节与下一步，金额不重复（交给金额链）', () => {
    const text = buildStoryline({
      head: head(), adjust: adjust(true), quota,
      counts: { block: 0, review: 3, notice: 3 },
      sla: { text: 'SLA 未物化', overdue: false, known: false },
    });
    // 状态「已初审」+ 理算已出结果 ⇒ 当前应处理核赔复核，不能再写「处于初审环节」
    expect(text).toContain('当前处于核赔复核环节');
    expect(text).not.toContain('当前处于初审环节');
    expect(text).toContain('已完成理算');
    expect(text).toContain('3 项需核实、0 项阻断');
    expect(text).toContain('建议逐项核实');
    // 金额在金额链与费用表各有一处，结论句不再重复
    expect(text).not.toContain('¥');
    // 未起算的时效不得写成超时
    expect(text).not.toContain('超');
  });

  it('尚未开户时明说「未开户」，不把 0 说成已占额', () => {
    const text = buildStoryline({
      head: head(), adjust: adjust(true), quota: { ...quota, opened: false, frozen: 0, available: 0 },
      counts: { block: 0, review: 0, notice: 2 },
      sla: { text: 'SLA 未物化', overdue: false, known: false },
    });
    expect(text).toContain('未开户');
    expect(text).not.toContain('已软占');
    // 零风险必须带免责限定，不能只说「无风险」
    expect(text).toContain('不等于无风险');
  });

  it('增强事实仍在读取时只说「读取中」，不提前给出金额结论', () => {
    const text = buildStoryline({
      head: head(), adjust: null, quota: null,
      counts: { block: 0, review: 0, notice: 0 },
      factsLoaded: false,
    });
    expect(text).toContain('读取中');
    expect(text).not.toContain('尚无理算结果');
    expect(text).not.toContain('未开户');
  });

  it('尚未取得案件头时不编造结论', () => {
    expect(buildStoryline({ head: null })).toBe('尚未取得案件事实。');
  });
});

describe('金额链副标：理算节点只说驱动因素', () => {
  const adjust = (snapshot: string): AdjustmentResult => ({
    calculationId: 'calc', totalAmount: 90, formulaHash: 'h', snapshot, lines: [],
  });

  it('比例已知时只写比例，不重复节点已显示的金额', () => {
    const note = adjustRatioNote(adjust(JSON.stringify({ payPercent: 90, base: 100, total: 90 })));
    expect(note).toBe('按 90.00% 比例计算');
    expect(note).not.toContain('¥90');
  });

  it('比例缺失时不补 0，指向明细', () => {
    expect(adjustRatioNote(adjust(JSON.stringify({ base: 100, total: 90 })))).toContain('多维比例');
  });

  it('我定理算结果时明说尚无，而不是空串', () => {
    expect(adjustRatioNote(null)).toBe('尚无理算结果');
  });
});
