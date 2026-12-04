import { useCallback } from 'react';

type Priority = 'polite' | 'assertive';

const regions: Partial<Record<Priority, HTMLElement>> = {};

function ensureRegion(priority: Priority): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const cached = regions[priority];
  if (cached && document.body.contains(cached)) return cached;
  const el = document.createElement('div');
  el.className = 'bone-sr-only';
  el.setAttribute('role', priority === 'assertive' ? 'alert' : 'status');
  el.setAttribute('aria-live', priority);
  el.setAttribute('aria-atomic', 'true');
  el.setAttribute('data-bone-announcer', priority);
  document.body.appendChild(el);
  regions[priority] = el;
  return el;
}

/**
 * 命令式播报：批量结果、保存成功、撤销提示这类「操作后才有」的反馈。
 *
 * 为什么不用 toast 代替：antd 的 `message` 是视觉提示，读屏不朗读；
 * 而批量操作的结果（成功 8 条、失败 2 条）属于 WCAG 4.1.3 的状态消息，必须播报。
 *
 * 实现要点：先清空再写入，否则连续两次相同文案不会触发变化，读屏静默。
 */
export function announce(message: string, priority: Priority = 'polite'): void {
  const region = ensureRegion(priority);
  if (!region) return;
  region.textContent = '';
  window.setTimeout(() => {
    region.textContent = message;
  }, 30);
}

export function useAnnounce(): (message: string, priority?: Priority) => void {
  return useCallback((message: string, priority: Priority = 'polite') => {
    announce(message, priority);
  }, []);
}
