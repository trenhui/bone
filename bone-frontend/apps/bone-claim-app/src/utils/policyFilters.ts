import type { Dayjs } from 'dayjs';

/** URL 中的保单结构化筛选键（与 useClaimQuery 的 f_ 前缀配套）。 */
export const POLICY_FILTER_KEYS = [
  'policyNo',
  'insurerPolicyNo',
  'insuranceName',
  'insureName',
  'effectiveStartFrom',
  'effectiveStartTo',
  'effectiveEndFrom',
  'effectiveEndTo',
] as const;

export type PolicyFilterKey = (typeof POLICY_FILTER_KEYS)[number];

/** 把 URL filters 收敛成 API 参数，空串一律不发送（避免后端把空串当精确匹配）。 */
export function policyFilterParams(filters: Record<string, string>): Record<PolicyFilterKey, string | undefined> {
  const out = {} as Record<PolicyFilterKey, string | undefined>;
  for (const key of POLICY_FILTER_KEYS) {
    const value = filters[key];
    out[key] = value && value.trim() ? value.trim() : undefined;
  }
  return out;
}

/** 日期区间 → URL 键值；起始取当天 00:00，结束取当天 23:59:59.999，边界不漏单。 */
export function dateRangeFilters(
  prefix: 'effectiveStart' | 'effectiveEnd',
  range: readonly [Dayjs | null, Dayjs | null] | null,
): Array<[PolicyFilterKey, string]> {
  if (!range || !range[0] || !range[1]) {
    return [
      [`${prefix}From`, ''],
      [`${prefix}To`, ''],
    ];
  }
  return [
    [`${prefix}From`, range[0].startOf('day').toISOString()],
    [`${prefix}To`, range[1].endOf('day').toISOString()],
  ];
}

/** URL 键值 → 日期区间（供 RangePicker 受控回显）。 */
export function filtersToDateRange(
  filters: Record<string, string>,
  prefix: 'effectiveStart' | 'effectiveEnd',
  dayjs: (value?: string) => Dayjs,
): [Dayjs | null, Dayjs | null] | null {
  const from = filters[`${prefix}From`];
  const to = filters[`${prefix}To`];
  if (!from && !to) return null;
  return [from ? dayjs(from) : null, to ? dayjs(to) : null];
}
