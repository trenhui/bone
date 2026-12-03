import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AdjustmentResult } from '../services/claimApi';
import { AdjustmentReadableSummary, buildReadableAdjustment } from './AdjustmentReadableSummary';

const REAL_SNAPSHOT = JSON.stringify({
  liabilityUuid: 'd694bd23-9221-482f-8b35-cb7548200a46',
  liabilityVersion: 'v1',
  payPercent: 90,
  ruleVersion: '',
  deduct: 0,
  invoiceDeduct: 0,
  adjustDeduct: 0,
  deductibleKind: 'ABSOLUTE',
  deductibleTarget: 'CALCULATED_AMOUNT',
  deductibleGranularity: 'LIABILITY',
  deductibleBasis: 'ANNUAL',
  deductibleBefore: 0,
  deductibleUsedBefore: 0,
  limit: 100000,
  limitUsedBefore: 0,
  catalogCode: '',
  catalogExcludedCount: 0,
  catalogExcludedAmount: 0,
  accumulationAvailable: false,
  socialOnly: false,
  base: 100,
  selfPay1Total: 0,
  afterDeduct: 90,
  ratioPayout: 90,
  occupied: 90,
  feeRemain: 99910,
  total: 90,
  zeroReason: '',
  pools: { 合理金额: { inScope: 0, outOfScope: 100 } },
  ratioHits: ['REASONABLE=90%(统一比例)'],
  deductibleBranches: ['NOT_APPLIED'],
  quotaSteps: [],
  grouping: { basis: 'NONE', groups: 1, singleInvoiceProvable: true, dimensions: [], degraded: [] },
  diagnostics: [],
  lines: [{ bucket: 'REASONABLE', calc: 100, deduct: 0, ratio: 90, payout: 90 }],
  items: [{ item: '治疗费', valid: 100, inScope: false }],
});

const realResult: AdjustmentResult = {
  calculationId: '782602317894516736',
  totalAmount: 90,
  formulaHash: '66b4320b8342116eea52eae1e01470a70c5d7694ed1b57107b88f42b712d5c80',
  snapshot: REAL_SNAPSHOT,
  lines: [
    {
      id: '782602317915488256',
      lineType: 'OUTPUT',
      liabilityUuid: 'd694bd23-9221-482f-8b35-cb7548200a46',
      inputSnapshot: JSON.stringify({
        bucket: 'REASONABLE',
        bucketLabel: '合理金额',
        scope: 'OUT',
        ratioPercent: 90,
        itemName: '治疗费',
        cappedBy: '',
      }),
      feeCalculate: 100,
      feeDeduct: 0,
      ratioPayout: 90,
      feeOccupied: 90,
      feePayout: 90,
      feeRemain: 99910,
    },
  ],
  accumulationAvailable: false,
  liabilityUuid: 'd694bd23-9221-482f-8b35-cb7548200a46',
};

const withSnapshot = (patch: Record<string, unknown>): AdjustmentResult => ({
  ...realResult,
  snapshot: JSON.stringify({ ...JSON.parse(REAL_SNAPSHOT), ...patch }),
});

describe('理算结论「一页看懂」主视图', () => {
  it('首屏只给结论、白话解释、结算单与额度占用', () => {
    const model = buildReadableAdjustment(realResult);
    expect(model.snapshotParsed).toBe(true);
    expect(model.sentence).toBe('核定合理费用 ¥100.00，未触发免赔，按 90.00% 比例赔付，未触达责任限额。');
    // 概览页金额链已显示过核定合理费用，结论层只取「为什么」子句，避免同一个数字上屏两次。
    expect(model.reason).toBe('未触发免赔，按 90.00% 比例赔付，未触达责任限额。');
    expect(model.reason).not.toContain('核定合理费用');
    // 结算单只有两行：合理费用 → 本次实付（比例并入合计行），不再拆四个卡片。
    expect(model.receipt.map((r) => r.key)).toEqual(['base', 'total']);
    expect(model.receipt[0]).toMatchObject({ label: '合理费用', value: '¥100.00' });
    expect(model.receipt[1]).toMatchObject({
      label: '本次实付',
      value: '¥90.00',
      op: '× 90.00%',
    });
    expect(model.quota).toMatchObject({
      hasLimit: true,
      limit: '¥100,000.00',
      occupied: '¥90.00',
      remain: '¥99,910.00',
    });
    expect(model.reconciled).toBe(true);
    expect(model.warnings).toEqual([]);
  });

  it('免赔在比例之后扣（CALCULATED_AMOUNT）：行序与引擎一致，心算能对上', () => {
    const model = buildReadableAdjustment({
      ...withSnapshot({ payPercent: 90, deduct: 50, ratioPayout: 90 }),
      totalAmount: 40,
    });
    expect(model.receipt.map((r) => r.key)).toEqual(['base', 'ratio', 'annualDeduct', 'total']);
    expect(model.receipt.map((r) => r.value)).toEqual(['¥100.00', '¥90.00', '− ¥50.00', '¥40.00']);
    expect(model.sentence).toContain('扣减免赔 ¥50.00');
  });

  it('免赔在比例之前扣（INVOICE_AMOUNT）：先减免赔再乘比例', () => {
    const model = buildReadableAdjustment({
      ...withSnapshot({
        deductibleTarget: 'INVOICE_AMOUNT',
        deduct: 50,
        ratioPayout: 45,
      }),
      totalAmount: 45,
    });
    expect(model.receipt.map((r) => r.key)).toEqual(['base', 'annualDeduct', 'total']);
    expect(model.receipt.map((r) => r.value)).toEqual(['¥100.00', '− ¥50.00', '¥45.00']);
    expect(model.receipt[2].op).toBe('× 90.00%');
  });

  it('限额截断单独成行，且不把免赔误算成截断', () => {
    const model = buildReadableAdjustment({ ...realResult, totalAmount: 80 });
    expect(model.receipt.map((r) => r.key)).toEqual(['base', 'ratio', 'cap', 'total']);
    expect(model.receipt.find((r) => r.key === 'cap')?.value).toBe('− ¥10.00');
    expect(model.sentence).toContain('经责任限额截断');
  });

  it('四步拆解保留口径来源与业务中文，不出现英文码', () => {
    const model = buildReadableAdjustment(realResult);
    expect(model.steps).toHaveLength(4);
    expect(model.steps[2].detail).toContain('合理金额 按 90.00%（统一比例）');
    expect(model.steps[2].detail).not.toContain('REASONABLE=');
    expect(model.steps[0].source).toContain('复算快照');
    expect(model.formula).toContain('× 90.00%');
  });

  it('未启用的规则项合并成一句，不占 5 行「未启用」', () => {
    const model = buildReadableAdjustment(realResult);
    const labels = model.constraints.map((c) => c.label);
    expect(labels).toContain('命中责任');
    expect(labels).not.toContain('日限额');
    expect(labels).not.toContain('目录准入');
    expect(model.defaultedConstraints).toEqual(
      expect.arrayContaining(['日限额', '目录准入', '规则诊断']),
    );
  });

  it('归因明细只留业务需要的列，原始列仍在模型里', () => {
    const model = buildReadableAdjustment(realResult);
    expect(model.rows[0]).toMatchObject({
      bucket: '合理金额',
      item: '治疗费',
      scope: '医保外',
      ratio: '90.00%',
      feePayout: '¥90.00',
    });
    expect(model.rows[0].note).toContain('责任级汇总');
    expect(model.rows[0].feeOccupied).toBe('¥90.00');
    expect(model.rows[0].feeRemain).toBe('¥99,910.00');
  });

  it('明细实付合计与理算总额不一致时标记未对账', () => {
    const model = buildReadableAdjustment({ ...realResult, totalAmount: 91 });
    expect(model.totals.feePayout).toBe(90);
    expect(model.reconciled).toBe(false);
  });

  it('零值费用池不上屏，只保留驱动本次赔付的池', () => {
    const model = buildReadableAdjustment(
      withSnapshot({
        pools: {
          合理金额: { inScope: 0, outOfScope: 100 },
          自付二: { inScope: 0, outOfScope: 0 },
          总自费: { inScope: 0, outOfScope: 0 },
        },
      }),
    );
    expect(model.steps[0].detail).toContain('合理金额');
    expect(model.steps[0].detail).not.toContain('自付二');
    expect(model.sentence).not.toContain('自付二');
    render(<AdjustmentReadableSummary result={realResult} />);
    expect(screen.queryByText(/自付二/)).toBeNull();
  });

  it('快照损坏时不崩，降级为明细行口径并显式告警', () => {
    const model = buildReadableAdjustment({ ...realResult, snapshot: '{broken json' });
    expect(model.snapshotParsed).toBe(false);
    expect(model.warnings.some((w) => w.includes('复算快照解析失败'))).toBe(true);
    expect(model.receipt[0].value).toBe('¥100.00');
    expect(model.receipt[model.receipt.length - 1].value).toBe('¥90.00');
  });

  it('零赔付归因翻译为中文，不上屏原始码', () => {
    const model = buildReadableAdjustment({
      ...withSnapshot({ total: 0, zeroReason: 'ZERO_DEDUCT' }),
      totalAmount: 0,
    });
    expect(model.sentence).toContain('零赔付');
    expect(model.warnings.some((w) => w.includes('零赔付归因'))).toBe(true);
    expect(model.warnings.some((w) => w.includes('ZERO_DEDUCT'))).toBe(false);
  });

  it('多维比例不会被错误折叠成一个百分比', () => {
    const model = buildReadableAdjustment({
      ...withSnapshot({ payPercent: null }),
      lines: [
        ...realResult.lines,
        {
          lineType: 'OUTPUT',
          inputSnapshot: JSON.stringify({ bucketLabel: '自费二', scope: 'IN', ratioPercent: 80 }),
          feeCalculate: 10,
          feePayout: 8,
        },
      ],
    });
    expect(model.sentence).toContain('多维比例（见明细）');
    expect(model.rows[1].ratio).toBe('80.00%');
  });

  it('渲染：首屏一个结论卡 + 一处折叠，明细不占首屏', () => {
    render(<AdjustmentReadableSummary result={realResult} />);
    expect(screen.getByText('本案最终赔付')).toBeTruthy();
    expect(screen.getByTestId('adjust-receipt')).toBeTruthy();
    expect(screen.getByText('本次实付')).toBeTruthy();
    expect(screen.getByText(/计算依据与归因明细/)).toBeTruthy();
    expect(screen.getByTestId('adjust-quota')).toBeTruthy();
    expect(screen.getByText(/明细已核对/)).toBeTruthy();
    // 四宫格与规则表不再出现在首屏
    expect(screen.queryByText('怎么算出来的（四步核对）')).toBeNull();
    expect(screen.queryByText('规则与约束（为什么是这个数）')).toBeNull();
  });
});
