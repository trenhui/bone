/**
 * 导航个性化（置顶 / 最近）的共享真源。
 *
 * 背景：侧栏 SideNav 与角色化工作台首页 DashboardPage 都要展示「置顶 / 最近」。
 * 若各自读写 localStorage，用户在首页取消置顶后侧栏仍显示、或两处 key 漂移，
 * 都会出现「同一份偏好两处不一致」。故把存取、对齐、变更广播收敛到本模块。
 *
 * 设计约束：
 * - key 与旧实现完全一致（bone-shell:nav:pins / :recent），升级不丢用户已有偏好；
 * - 持久化快照存最小字段（key/path/hash/label），渲染时 reconcile 到当前菜单树——
 *   角色调整 / 租户切换后① 幽灵条目（点进去 404）被丢弃，② personalizable=false 的平台内核页失效；
 * - 跨组件同步用 storage 事件 + 同源自定义事件：storage 事件跨标签页，自定义事件覆盖同页两组件。
 */
import { useCallback, useEffect, useState } from 'react';
import type { NavLeaf } from './menuItems';

export const PINS_KEY = 'bone-shell:nav:pins';
export const RECENT_KEY = 'bone-shell:nav:recent';
export const RECENT_LIMIT = 5;
/** 同源同页广播（storage 事件只跨标签页，不覆盖同页 SideNav ↔ Dashboard）。 */
export const NAV_PREFS_CHANGED = 'bone:nav:prefs:changed';

/** 持久化的最小快照：key 是后端主键（跨环境会变），path+hash 是跨环境稳定的兜底。 */
export interface NavRef {
  key: string;
  path: string;
  hash?: string;
  label: string;
}

export function readRefs(storageKey: string): NavRef[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is NavRef =>
        !!x &&
        typeof x === 'object' &&
        typeof (x as NavRef).key === 'string' &&
        typeof (x as NavRef).path === 'string',
    );
  } catch {
    // 隐私模式 / 配额满 / 脏数据：降级为「没有置顶」，不影响导航可用性
    return [];
  }
}

function broadcast(): void {
  try {
    window.dispatchEvent(new CustomEvent(NAV_PREFS_CHANGED));
  } catch {
    /* 老浏览器无 CustomEvent 构造器：另一组件会在其下次交互时自然刷新 */
  }
}

export function writeRefs(storageKey: string, refs: NavRef[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(refs));
  } catch {
    /* 写不进去就只在本次会话生效 */
  }
  broadcast();
}

/**
 * 把持久化快照对齐到当前菜单树。
 *
 * 先按 key 命中，再按 path+hash 兜底，都不中则丢弃——**绝不渲染点进去 404 的幽灵条目**。
 * 同时丢弃 personalizable === false 的平台内核页：层级调整后历史记录必须一起失效，
 * 否则「不可个性化」会被旧数据绕开。
 */
export function reconcile(refs: NavRef[], leaves: NavLeaf[]): NavLeaf[] {
  const byKey = new Map(leaves.map((leaf) => [leaf.key, leaf]));
  const byPath = new Map(leaves.map((leaf) => [`${leaf.path}#${leaf.hash ?? ''}`, leaf]));
  const out: NavLeaf[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    const hit = byKey.get(ref.key) ?? byPath.get(`${ref.path}#${ref.hash ?? ''}`);
    if (!hit || seen.has(hit.key) || !hit.personalizable) continue;
    seen.add(hit.key);
    out.push(hit);
  }
  return out;
}

export function toRef(leaf: NavLeaf): NavRef {
  return { key: leaf.key, path: leaf.path, hash: leaf.hash, label: leaf.label };
}

/**
 * 计算「切换置顶后」的快照（纯函数，不写存储）。
 * 先对齐再判断，避免陈旧 key 把「本次置顶」变成「删除一条幽灵记录」。
 * 持久化统一由 usePersistedRefs 的 setter 负责——一处写入，不会双份广播。
 */
export function togglePin(refs: NavRef[], leaf: NavLeaf, leaves: NavLeaf[]): NavRef[] {
  const current = reconcile(refs, leaves);
  const exists = current.some((item) => item.key === leaf.key);
  const next = exists ? current.filter((item) => item.key !== leaf.key) : [...current, leaf];
  return next.map(toRef);
}

/** 计算「记录一次访问后」的快照（去重、置顶、限长；纯函数，不写存储）。 */
export function pushRecent(refs: NavRef[], leaf: NavLeaf): NavRef[] {
  const head = refs.filter((item) => item.key !== leaf.key);
  return [toRef(leaf), ...head].slice(0, RECENT_LIMIT);
}

type SetRefs = (next: NavRef[] | ((prev: NavRef[]) => NavRef[])) => void;

/** 包装 setState：无论直接赋值还是 updater，都同步持久化并广播给同页另一组件。 */
function usePersistedRefs(storageKey: string): [NavRef[], SetRefs] {
  const [refs, setRefs] = useState<NavRef[]>(() => readRefs(storageKey));

  const setter = useCallback<SetRefs>(
    (next) => {
      setRefs((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        writeRefs(storageKey, resolved);
        return resolved;
      });
    },
    [storageKey],
  );

  useEffect(() => {
    const refresh = () => setRefs(readRefs(storageKey));
    window.addEventListener(NAV_PREFS_CHANGED, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(NAV_PREFS_CHANGED, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [storageKey]);

  return [refs, setter];
}

/**
 * 置顶 / 最近两份偏好，带持久化与跨组件同步。
 *
 * SideNav 与 DashboardPage 都调它：任一方写（togglePin / pushRecent），
 * 另一方经 NAV_PREFS_CHANGED 立即读到同一份数据，不会各自持有一份陈旧副本。
 */
export interface NavRefsState {
  rawPins: NavRef[];
  setRawPins: SetRefs;
  rawRecent: NavRef[];
  setRawRecent: SetRefs;
}

export function useNavRefs(): NavRefsState {
  const [rawPins, setRawPins] = usePersistedRefs(PINS_KEY);
  const [rawRecent, setRawRecent] = usePersistedRefs(RECENT_KEY);
  return { rawPins, setRawPins, rawRecent, setRawRecent };
}
