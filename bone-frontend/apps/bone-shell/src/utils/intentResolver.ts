/**
 * C2 Intent 导航解析（P2）：bone.navigate({object, action, params}) → shell 路由目标。
 *
 * 业界依据：SAP Fiori Target Mapping（语义对象 + 动作解析到 URL，而不是硬编码链接）、
 * Workday「Tell us what you are trying to do」。意图是稳定的业务语义，路由是易变的载体，
 * 两者解耦后应用改路由不破坏跨应用跳转。
 *
 * 安全边界（fail-closed）：
 * 1. 目标叶子**只从 IAM 已下发的菜单树**里找（menuConfig 已按租户+权限码过滤）——不硬编码业务路径，
 *    只读账号不会被导航到点了就 403 的页面；
 * 2. params 必须命中 manifest 的正则白名单（如 claimId: /^[A-Za-z0-9_-]{1,64}$/），否则拒绝整个导航；
 * 3. 找不到映射 / 参数非法 → 返回 null，由调用方提示，绝不拼一个「看起来对」的 URL。
 */
import type { ShellMenuItem } from '../shellContext';
import type { AppManifestEntry, ManifestIntent } from '../services/appManifestApi';
import { menuTarget } from './menuItems';

export interface NavigateIntent {
  object: string;
  action: string;
  params?: Record<string, string>;
  /** 关联 ID（网关 X-Trace-Id），随深链写入 query，供全链回放。 */
  correlationId?: string;
}

export interface IntentResolution {
  target: string;
  /** 命中的菜单 key，供调用方点亮导航。 */
  menuKey: string;
}

interface LeafHit {
  key: string;
  path: string;
  hash?: string;
}

/** 从菜单树找 intentObject/action 命中的叶子（深度优先，第一个命中即止）。 */
function findIntentLeaf(
  items: readonly ShellMenuItem[] | null | undefined,
  object: string,
  action: string,
): LeafHit | null {
  for (const node of items ?? []) {
    const objectMatch = node.intentObject === object;
    const actionMatch = action === '*' || node.intentAction === action;
    if (objectMatch && actionMatch && node.path && !(node.children && node.children.length)) {
      return { key: node.key, path: node.path, hash: node.hash };
    }
    const nested = findIntentLeaf(node.children, object, action);
    if (nested) return nested;
  }
  return null;
}

/** 在 manifest 里找意图声明；返回参数正则白名单。未声明参数约束视为拒绝（fail-closed）。 */
function findIntentSpec(
  apps: readonly AppManifestEntry[],
  object: string,
  action: string,
): ManifestIntent | null {
  for (const app of apps) {
    for (const intent of app.intents ?? []) {
      if (intent.object === object && (intent.action === action || intent.action === '*')) {
        return intent;
      }
    }
  }
  return null;
}

function validateParams(
  params: Record<string, string> | undefined,
  spec: ManifestIntent,
): boolean {
  const rules = spec.params ?? {};
  const keys = Object.keys(params ?? {});
  // 声明了白名单就必须逐项匹配；未声明白名单的 intent 不接受任何参数（避免任意 query 注入）。
  if (keys.length === 0) return Object.keys(rules).length === 0;
  for (const key of keys) {
    const regex = rules[key];
    if (!regex) return false;
    try {
      if (!new RegExp(regex).test(String(params?.[key] ?? ''))) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * 解析意图。成功返回 target（pathname + hash + query），失败返回 null（fail-closed）。
 */
export function resolveIntent(
  menuConfig: readonly ShellMenuItem[] | null | undefined,
  manifestApps: readonly AppManifestEntry[],
  intent: NavigateIntent,
): IntentResolution | null {
  if (!intent?.object || !intent?.action) return null;
  const spec = findIntentSpec(manifestApps, intent.object, intent.action);
  if (!spec) return null;
  if (!validateParams(intent.params, spec)) return null;
  const leaf = findIntentLeaf(menuConfig, intent.object, intent.action);
  if (!leaf) return null;

  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(intent.params ?? {})) query.set(k, v);
  if (intent.correlationId) query.set('correlationId', intent.correlationId);
  const qs = query.toString();
  const base = menuTarget(leaf);
  return { target: qs ? `${base}?${qs}` : base, menuKey: leaf.key };
}
