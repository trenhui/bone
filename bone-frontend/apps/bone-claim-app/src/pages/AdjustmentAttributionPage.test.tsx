import { describe, expect, it } from 'vitest';
import { formatRatioPercent } from './AdjustmentAttributionPage';

describe('理算归因页赔付比例展示', () => {
  // 后端 AdjustmentEngine 落库的是百分数（90 = 90%），不是 0~1 小数；
  // 旧展示层再乘 100 会把 90% 显示为 9000%。
  it('引擎落库的百分数按原值展示，不再乘 100', () => {
    expect(formatRatioPercent(90)).toBe('90.00%');
    expect(formatRatioPercent(100)).toBe('100.00%');
    expect(formatRatioPercent(0)).toBe('0.00%');
  });

  it('小数与空值按降级口径处理', () => {
    expect(formatRatioPercent(90.5)).toBe('90.50%');
    expect(formatRatioPercent(null)).toBe('-');
    expect(formatRatioPercent(undefined)).toBe('-');
  });
});
