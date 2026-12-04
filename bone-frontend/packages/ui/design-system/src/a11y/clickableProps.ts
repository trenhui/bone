import type { KeyboardEvent, MouseEvent } from 'react';

/**
 * 把「可点击的 div/span」提升为键盘可达控件。
 *
 * 为什么需要它
 * ------------
 * 后台里大量列表行、结果项、标签页写成 `<div onClick={...}>`：鼠标能点，
 * 键盘 Tab 不到、读屏只念文字不念「按钮」，直接违反 WCAG 2.1.1（键盘）。
 * 逐个改写成 `<button>` 会破坏既有 flex 布局与行内嵌套控件，
 * 所以统一用「补语义」的方式：`role="button"` + `tabIndex=0` + Enter/Space 触发。
 *
 * 用法（可安全用在 `.map()` 里——它是纯函数，不是 hook）：
 *
 * ```tsx
 * <div {...clickableProps({ onClick: () => open(row) })}>...</div>
 *
 * // 行内含编辑/删除按钮时不要包成 button（会形成按钮套按钮的非法结构），
 * // 只让「行的主操作」可聚焦：把主操作做成真按钮，行本身保留鼠标便捷点击。
 * ```
 *
 * 行为细节：
 * - `Space` 会阻止默认滚动，并在 `keyup` 时触发（与原生 button 一致，避免长按重复触发）。
 * - 目标自身是 `button/a/input/...` 时不抢事件，避免嵌套控件双触发。
 * - 禁用时 `aria-disabled` + `tabIndex=-1`，并且吞掉点击与键盘。
 */
export interface ClickableOptions {
  onClick?: (event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => void;
  disabled?: boolean;
  /** 可访问名；元素本身有可读文本时可省略（读屏取文本内容）。 */
  label?: string;
  /** 额外提示（如「按回车打开」）。 */
  description?: string;
  /**
   * 可选中状态（筛选标签、模板卡片这类「按下/未按下」控件）。
   * 会写入 `aria-pressed`，读屏播报「已按下 / 未按下」；
   * 单选组场景优先用原生 radio，本项用于视觉已是标签/卡片形态的既有结构。
   */
  pressed?: boolean;
}

const NESTED_INTERACTIVE = 'button, a[href], input, select, textarea, [role="button"], [role="link"]';

export interface ClickableProps {
  role: 'button';
  tabIndex: number;
  onClick: (event: MouseEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  'aria-disabled': boolean | undefined;
  'aria-label': string | undefined;
  'aria-description': string | undefined;
  'aria-pressed': boolean | undefined;
  'data-bone-clickable': string;
}

export function clickableProps({
  onClick,
  disabled = false,
  label,
  description,
  pressed,
}: ClickableOptions = {}): ClickableProps {
  const activate = (event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
    if (disabled) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
  };

  return {
    role: 'button',
    tabIndex: disabled ? -1 : 0,
    'aria-disabled': disabled || undefined,
    'aria-label': label,
    'aria-description': description,
    'aria-pressed': pressed,
    'data-bone-clickable': '',
    onClick: (event) => {
      // 行内嵌套控件（编辑/删除按钮、链接）自己处理，不再冒泡成「打开整行」。
      const target = event.target as HTMLElement | null;
      if (target && target !== (event.currentTarget as HTMLElement) && target.closest(NESTED_INTERACTIVE)) {
        return;
      }
      activate(event);
    },
    onKeyDown: (event) => {
      if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
      // 长按自动重复会连续触发打开/提交，原生 button 只在首次按下与抬起各触发一次。
      if (event.repeat) return;
      // 焦点在嵌套控件上时把按键留给它自己。
      const target = event.target as HTMLElement | null;
      if (target && target !== (event.currentTarget as HTMLElement) && target.closest(NESTED_INTERACTIVE)) {
        return;
      }
      event.preventDefault(); // Space 不滚屏、Enter 不提交外层表单
      activate(event);
    },
  };
}
