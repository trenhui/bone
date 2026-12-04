import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { RouteAnnouncer } from './RouteAnnouncer';

function mountTarget(id = 'shell-main') {
  const el = document.createElement('main');
  el.id = id;
  document.body.appendChild(el);
  return el;
}

describe('RouteAnnouncer', () => {
  it('以 aria-live 状态区渲染当前页面名', () => {
    const { getByTestId } = render(<RouteAnnouncer message="工作台" />);
    const region = getByTestId('bone-route-announcer');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('工作台');
  });

  it('首次挂载不抢焦点', () => {
    const target = mountTarget();
    const other = document.createElement('button');
    document.body.appendChild(other);
    other.focus();

    render(<RouteAnnouncer message="工作台" focusTargetId="shell-main" />);
    expect(document.activeElement).toBe(other);

    other.remove();
    target.remove();
  });

  it('消息变化时聚焦主内容，并补 tabindex=-1', () => {
    const target = mountTarget();
    const { rerender } = render(
      <RouteAnnouncer message="工作台" focusTargetId="shell-main" focusOnMount />,
    );
    expect(document.activeElement).toBe(target);

    const other = document.createElement('button');
    document.body.appendChild(other);
    other.focus();
    expect(document.activeElement).toBe(other);

    rerender(<RouteAnnouncer message="采购订单" focusTargetId="shell-main" />);
    expect(document.activeElement).toBe(target);
    expect(target).toHaveAttribute('tabindex', '-1');

    other.remove();
    target.remove();
  });
});
