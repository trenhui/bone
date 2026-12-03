import { describe, expect, it } from 'vitest';
import { resolveVisibleActions, type ActionBarItem } from '@bone/ui-schema';
import { formatRatioPercent } from './AdjustmentAttributionPage';
import adjustSchema from '../schemas/adjust-attribution.ui-schema.json';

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

describe('理算动作状态门控', () => {
  const actions = (adjustSchema.actionBar ?? []) as unknown as ActionBarItem[];

  it('尚无结果只显示执行理算，已有结果只显示重新计算与核赔确认', () => {
    expect(resolveVisibleActions({ has_result: false }, actions).map((a) => a.actionCode)).toEqual([
      'execute',
    ]);
    expect(resolveVisibleActions({ has_result: true }, actions).map((a) => a.actionCode)).toEqual([
      'recalculate',
      'confirm',
    ]);
  });

  it('覆盖结果与核赔确认都声明了二次确认', () => {
    const byCode = Object.fromEntries(actions.map((a) => [a.actionCode, a]));
    expect(byCode.recalculate.confirm?.content).toContain('覆盖');
    expect(byCode.confirm.confirm?.content).toContain('锁定');
  });
});
