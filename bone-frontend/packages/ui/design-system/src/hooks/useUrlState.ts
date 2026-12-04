import { useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

export type UrlValuePatch<K extends string> = Partial<Record<K, string | null | undefined>>;

export interface UseUrlStateResult<K extends string> {
  /** 当前 URL 上的值；没有该参数时不出现在对象里（不是空串）。 */
  values: Partial<Record<K, string>>;
  /** 写入 URL。`null`/`undefined`/`''` 表示删除该参数。 */
  setValues: (patch: UrlValuePatch<K>, opts?: { replace?: boolean }) => void;
}

/**
 * URL 状态 Hook：把「可分享的列表条件 / 对象页页签」收敛到 query string。
 *
 * 为什么必须走 react-router 的 `navigate`，而不是 `window.history.pushState`
 * ------------------------------------------------------------------
 * 1. 微应用跑在 qiankun 下，路由是 `HashRouter`；直接 `pushState` 改 path 会绕过 router 的
 *    basename 处理，刷新即 404，且后退时 router 状态与 URL 不一致。
 * 2. `navigate({ search })` 只改 query，不动 path，也不触发 qiankun 的容器重建。
 * 3. 深链是「刷新可复现、链接可分享」的唯一手段；页面内 state 做不到这两点。
 *
 * 约定：**不重命名既有参数**（`claimId`、`policyNo`、`tab` 等），新增参数一律可选，
 * 迁移期允许页面先读 URL、没有再回落到本地 state。
 */
export function useUrlState<K extends string>(keys: readonly K[]): UseUrlStateResult<K> {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const search = params.toString();
  // keys 是数组字面量，每次渲染都会换引用；用签名做依赖，避免 useMemo 失效。
  const keySig = keys.join('|');

  const values = useMemo(() => {
    const bag = new URLSearchParams(search);
    const out: Partial<Record<K, string>> = {};
    const list = keySig ? (keySig.split('|') as K[]) : [];
    for (const key of list) {
      const value = bag.get(key);
      if (value !== null) out[key] = value;
    }
    return out;
  }, [search, keySig]);

  const setValues = useCallback(
    (patch: UrlValuePatch<K>, opts?: { replace?: boolean }) => {
      const next = new URLSearchParams(search);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === undefined || value === '') next.delete(key);
        else next.set(key, String(value));
      }
      const qs = next.toString();
      navigate({ search: qs ? `?${qs}` : '' }, { replace: opts?.replace ?? false });
    },
    [navigate, search]
  );

  return { values, setValues };
}
