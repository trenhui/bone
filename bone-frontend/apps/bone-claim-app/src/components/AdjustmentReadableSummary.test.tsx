import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AdjustmentResult } from '../services/claimApi';
import {
  AdjustmentReadableSummary,
  buildReadableAdjustment,
} from './AdjustmentReadableSummary';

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

describe('理算结论可读主视图', () => {
  it('把原始字段改写为结论 + 四步计算 + 业务中文', () => {
    const model = buildReadableAdjustment(realResult);
    expect(model.snapshotParsed).toBe(true);
    expect(model.sentence).toContain('¥100.00');
    expect(model.sentence).toContain('90.00%');
    expect(model.sentence).toContain('¥90.00');
    expect(model.steps).toHaveLength(4);
    expect(model.steps[2].detail).toContain('REASONABLE=90%(统一比例)');
    expect(model.formula).toContain('× 90.00%');
    expect(model.rows[0]).toMatchObject({
      bucket: '合理金额',
      item: '治疗费',
      scope: '医保外',
      ratio: '90.00%',
      feePayout: '¥90.00',
    });
    const deductible = model.constraints.find((c) => c.key === 'deductible');
    expect(deductible?.value).toContain('先按比例、再扣免赔');
    expect(deductible?.value).toContain('绝对免赔');
    expect(model.warnings).toEqual([]);
  });

  it('快照损坏时不崩，降级为明细行口径并显式告警', () => {
    const model = buildReadableAdjustment({ ...realResult, snapshot: '{broken json' });
    expect(model.snapshotParsed).toBe(false);
    expect(model.warnings.some((w) => w.includes('复算快照解析失败'))).toBe(true);
    expect(model.steps[0].amount).toBe('¥100.00');
    expect(model.steps[3].amount).toBe('¥90.00');
  });

  it('零赔付归因翻译为中文，不上屏原始码', () => {
    const snapshot = JSON.parse(REAL_SNAPSHOT);
    snapshot.total = 0;
    snapshot.zeroReason = 'ZERO_DEDUCT';
    const model = buildReadableAdjustment({
      ...realResult,
      totalAmount: 0,
      snapshot: JSON.stringify(snapshot),
    });
    expect(model.warnings.some((w) => w.includes('零赔付归因'))).toBe(true);
    expect(model.warnings.some((w) => w.includes('ZERO_DEDUCT'))).toBe(false);
  });

  it('多维比例不会被错误折叠成一个百分比', () => {
    const snapshot = JSON.parse(REAL_SNAPSHOT);
    snapshot.payPercent = null;
    const model = buildReadableAdjustment({
      ...realResult,
      snapshot: JSON.stringify(snapshot),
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

  it('主视图渲染出结论区、计算链路与归因明细', () => {
    render(<AdjustmentReadableSummary result={realResult} />);
    expect(screen.getByText('本案最终赔付')).toBeTruthy();
    expect(screen.getByText('怎么算出来的（四步核对）')).toBeTruthy();
    expect(screen.getByText('归因明细（按费用池 / 费用项）')).toBeTruthy();
    expect(screen.getAllByText('¥90.00').length).toBeGreaterThan(0);
  });
});
