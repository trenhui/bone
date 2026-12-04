import { useEffect, useRef, type ReactElement } from 'react';
import './a11y.css';

export interface RouteAnnouncerProps {
  /** 当前页面名称，变化即播报 */
  message: string;
  /** 路由变化后要聚焦的容器 id（通常是主内容区） */
  focusTargetId?: string;
  /** 首次挂载是否也聚焦；默认 false，避免刷新页面就抢走焦点 */
  focusOnMount?: boolean;
}

/**
 * SPA 路由播报器。
 *
 * 单页应用切路由不会触发浏览器朗读，读屏用户得不到任何反馈
 * （WCAG 4.1.3 Status Messages）。这里用一个 `aria-live="polite"` 的视觉隐藏区
 * 播报页面名，并把焦点移动到主内容，键盘用户的下一次 Tab 从新页面开始。
 */
export function RouteAnnouncer({ message, focusTargetId, focusOnMount = false }: RouteAnnouncerProps): ReactElement {
  const mounted = useRef(false);

  useEffect(() => {
    const isFirstRender = !mounted.current;
    mounted.current = true;
    if (!focusTargetId) return;
    if (isFirstRender && !focusOnMount) return;
    const target = document.getElementById(focusTargetId);
    if (!target) return;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }, [message, focusTargetId, focusOnMount]);

  return (
    <div
      className="bone-sr-only"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="bone-route-announcer"
    >
      {message}
    </div>
  );
}
