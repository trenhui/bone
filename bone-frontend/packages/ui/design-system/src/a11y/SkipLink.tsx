import type { AnchorHTMLAttributes, MouseEvent, ReactElement } from 'react';
import './a11y.css';

export interface SkipLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  /** 主内容容器的 id；点击后聚焦该容器 */
  targetId: string;
  /** 链接文案，默认中文 */
  label?: string;
}

/**
 * 跳过导航链接。
 *
 * WCAG 2.4.1（Bypass Blocks）：键盘/读屏用户不必逐条穿过导航才能到达主内容。
 * 组件只负责锚点与焦点，不接管滚动容器，因此可被任意微应用外壳复用。
 */
export function SkipLink({ targetId, label = '跳到主内容', className, onClick, ...rest }: SkipLinkProps): ReactElement {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    const target = document.getElementById(targetId);
    if (!target) return;
    event.preventDefault();
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' });
  };

  return (
    <a
      href={`#${targetId}`}
      className={['bone-skip-link', className].filter(Boolean).join(' ')}
      onClick={handleClick}
      {...rest}
    >
      {label}
    </a>
  );
}
