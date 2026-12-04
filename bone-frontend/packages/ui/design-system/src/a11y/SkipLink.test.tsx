import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SkipLink } from './SkipLink';

describe('SkipLink', () => {
  it('渲染为指向主内容锚点的链接', () => {
    render(<SkipLink targetId="shell-main" />);
    const link = screen.getByRole('link', { name: '跳到主内容' });
    expect(link).toHaveAttribute('href', '#shell-main');
  });

  it('点击后把焦点移到目标容器，并补 tabindex=-1', async () => {
    const target = document.createElement('main');
    target.id = 'shell-main';
    document.body.appendChild(target);

    render(<SkipLink targetId="shell-main" label="跳到主内容区" />);
    await userEvent.click(screen.getByRole('link', { name: '跳到主内容区' }));

    expect(document.activeElement).toBe(target);
    expect(target).toHaveAttribute('tabindex', '-1');

    target.remove();
  });

  it('目标不存在时不抛错，也不阻止默认锚点行为', async () => {
    render(<SkipLink targetId="not-exist" />);
    const link = screen.getByRole('link', { name: '跳到主内容' });
    await userEvent.click(link);
    expect(link).toHaveAttribute('href', '#not-exist');
  });
});
