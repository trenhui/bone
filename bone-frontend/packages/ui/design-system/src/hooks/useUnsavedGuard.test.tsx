import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from 'antd';
import { useState } from 'react';
import { useUnsavedGuard } from './useUnsavedGuard';

function Harness({ dirty }: { dirty: boolean }) {
  const { confirmLeave } = useUnsavedGuard(dirty);
  const [answer, setAnswer] = useState('idle');
  return (
    <div>
      <button
        onClick={async () => {
          setAnswer((await confirmLeave()) ? 'left' : 'stayed');
        }}
      >
        离开
      </button>
      <span data-testid="answer">{answer}</span>
    </div>
  );
}

describe('useUnsavedGuard', () => {
  it('未修改时不弹确认，直接放行', async () => {
    render(
      <App>
        <Harness dirty={false} />
      </App>
    );
    await userEvent.click(screen.getByRole('button', { name: '离开' }));
    expect(screen.getByTestId('answer')).toHaveTextContent('left');
  });

  it('有修改时弹确认：选「放弃修改」才放行', async () => {
    render(
      <App>
        <Harness dirty />
      </App>
    );
    await userEvent.click(screen.getByRole('button', { name: '离开' }));
    expect((await screen.findAllByText('有未保存的修改')).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: '放弃修改' }));
    expect(screen.getByTestId('answer')).toHaveTextContent('left');
  });

  it('选「继续编辑」则留在原处', async () => {
    render(
      <App>
        <Harness dirty />
      </App>
    );
    await userEvent.click(screen.getByRole('button', { name: '离开' }));
    await userEvent.click(await screen.findByRole('button', { name: /继\s*续\s*编\s*辑/ }));
    expect(screen.getByTestId('answer')).toHaveTextContent('stayed');
  });

  it('dirty 时挂上 beforeunload，刷新/关标签页会被拦', () => {
    const { unmount } = render(
      <App>
        <Harness dirty />
      </App>
    );
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    unmount();
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});
