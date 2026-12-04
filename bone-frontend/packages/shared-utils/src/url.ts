/**
 * URL 深链参数的安全校验（平台唯一真源）。
 *
 * <p><b>为什么单独一个模块</b>：案件 360、保单详情、工作台检索三条深链各自维护过一份
 * 「字母/数字/_/-、1..64」的正则。拷贝三份的必然结果是漂移——一处放宽就等于全站放宽，
 * 而这类校验正是防路径穿越 / 参数注入的那道闸。故正则只在这里写一次。
 *
 * <p><b>它只管「能不能安全拼进 URL」</b>，不判断业务形态。例如保单号 `POL-2026-0001`
 * 与雪花 ID `776102367333449728` 都合法；「像不像案件 ID」属于业务判定，由调用方另写
 * （见 claim 的 `isClaimIdLike`）。
 */

/** 允许出现在深链参数里的字符集与长度上限（与后端 varchar(64) 主键宽度对齐）。 */
export const SAFE_PATH_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** 校验单个深链参数值；空值/超长/含注入字符一律 false（fail-closed）。 */
export function isSafePathToken(value: string | null | undefined): boolean {
  if (!value) return false;
  return SAFE_PATH_TOKEN_PATTERN.test(value.trim());
}

/**
 * 从 query string 读一个安全参数：非法值返回 `null`，让调用方渲染空态而不是发请求。
 *
 * <p>不用 `URLSearchParams.get()` 直接返回原值——那会把 `?claimId=../../etc` 透传给路由或接口。
 */
export function readSafeParam(
  search: string | null | undefined,
  key: string,
): string | null {
  const raw = new URLSearchParams(search ?? '').get(key);
  return isSafePathToken(raw) ? raw!.trim() : null;
}
