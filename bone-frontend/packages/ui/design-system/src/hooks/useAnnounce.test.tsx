import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { announce, useAnnounce } from './useAnnounce';

function Harness() {
  const say = useAnnounce();
  return <button onClick={() => say('批量通过完成，成功 8 项')}>播报</button>;
}

describe('useAnnounce', () => {
  it('创建 polite 播报区并写入文案', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '播报' }));
    await waitFor(() => {
      const region = document.querySelector('[data-bone-announcer="polite"]');
      expect(region?.textContent).toBe('批量通过完成，成功 8 项');
    });
    expect(document.querySelector('[data-bone-announcer="polite"]')).toHaveAttribute(
      'aria-live',
      'polite'
    );
  });

  it('assertive 走独立区域，供失败类消息打断朗读', async () => {
    render(<Harness />);
    announce('批量失败：网络异常', 'assertive');
    await waitFor(() => {
      const region = document.querySelector('[data-bone-announcer="assertive"]');
      expect(region?.textContent).toBe('批量失败：网络异常');
    });
    expect(document.querySelector('[data-bone-announcer="assertive"]')).toHaveAttribute('role', 'alert');
  });

  it('重复播报同一句也会触发变化（先清空再写入）', async () => {
    vi.useFakeTimers();
    announce('已保存');
    vi.advanceTimersByTime(50);
    const region = document.querySelector('[data-bone-announcer="polite"]')!;
    expect(region.textContent).toBe('已保存');

    announce('已保存');
    expect(region.textContent).toBe('');
    vi.advanceTimersByTime(50);
    expect(region.textContent).toBe('已保存');
    vi.useRealTimers();
  });
});
