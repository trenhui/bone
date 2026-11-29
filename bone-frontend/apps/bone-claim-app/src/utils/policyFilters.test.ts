import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import {
  POLICY_FILTER_KEYS,
  dateRangeFilters,
  filtersToDateRange,
  policyFilterParams,
} from './policyFilters';

describe('保单结构化筛选：URL ⇄ API 参数', () => {
  it('空白不发送，避免空串被后端当成精确匹配条件', () => {
    const params = policyFilterParams({
      policyNo: '  P-2026-0001  ',
      insurerPolicyNo: '   ',
      insuranceName: '',
      insureName: '  投保公司  ',
    });
    expect(params.policyNo).toBe('P-2026-0001');
    expect(params.insureName).toBe('投保公司');
    expect(params.insurerPolicyNo).toBeUndefined();
    expect(params.insuranceName).toBeUndefined();
    expect(Object.keys(params).sort()).toEqual([...POLICY_FILTER_KEYS].sort());
  });

  it('日期区间转成 ISO 瞬时，清空时两侧键都回到空串', () => {
    const range = dateRangeFilters('effectiveStart', [
      dayjs('2026-01-01T00:00:00+08:00'),
      dayjs('2026-01-31T23:59:59+08:00'),
    ] as const);
    expect(range[0][0]).toBe('effectiveStartFrom');
    expect(range[1][0]).toBe('effectiveStartTo');
    // 起始取本地 00:00，结束取本地 23:59:59.999，边界当天不漏单。
    expect(range[0][1]).toBe('2025-12-31T16:00:00.000Z');
    expect(range[1][1]).toBe('2026-01-31T15:59:59.999Z');
    expect(dateRangeFilters('effectiveEnd', null)).toEqual([
      ['effectiveEndFrom', ''],
      ['effectiveEndTo', ''],
    ]);
  });

  it('URL 键值可回显到 RangePicker，单侧区间不会被吞掉', () => {
    expect(filtersToDateRange({}, 'effectiveStart', dayjs)).toBeNull();
    const [from, to] = filtersToDateRange(
      { effectiveStartFrom: '2026-01-01T00:00:00.000Z' },
      'effectiveStart',
      dayjs,
    )!;
    expect(from?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(to).toBeNull();
  });
});
