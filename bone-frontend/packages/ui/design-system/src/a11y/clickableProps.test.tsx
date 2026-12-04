import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clickableProps } from './clickableProps';

describe('clickableProps', () => {
  it('把 div 提升为可聚焦按钮语义', () => {
    render(
      <div {...clickableProps({ onClick: () => {} })} data-testid="row">
        采购单 PO-1
      </div>,
    );
    const row = screen.getByTestId('row');
    expect(row).toHaveAttribute('role', 'button');
    expect(row).toHaveAttribute('tabindex', '0');
    expect(row).toHaveAttribute('data-bone-clickable');
    // 可访问名来自文本内容，无需额外 label
    expect(screen.getByRole('button', { name: '采购单 PO-1' })).toBe(row);
  });

  it('点击、Enter、空格都能触发一次', async () => {
    const onClick = vi.fn();
    render(<div {...clickableProps({ onClick })} data-testid="row">行</div>);
    const row = screen.getByTestId('row');

    await userEvent.click(row);
    expect(onClick).toHaveBeenCalledTimes(1);

    row.focus();
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(2);

    await userEvent.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it('禁用时不可聚焦、点击与键盘都不触发', async () => {
    const onClick = vi.fn();
    render(
      <div {...clickableProps({ onClick, disabled: true })} data-testid="row">
        行
      </div>,
    );
    const row = screen.getByTestId('row');
    expect(row).toHaveAttribute('tabindex', '-1');
    expect(row).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(row);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('label 覆盖可访问名（内容为纯图标等无语义文本时使用）', () => {
    render(
      <div {...clickableProps({ label: '打开案件 360' })} data-testid="row">
        ›
      </div>,
    );
    expect(screen.getByRole('button', { name: '打开案件 360' })).toBe(screen.getByTestId('row'));
  });

  it('行内嵌套按钮的点击不冒泡成整行操作', async () => {
    const onRow = vi.fn();
    const onEdit = vi.fn();
    render(
      <div {...clickableProps({ onClick: onRow })} data-testid="row">
        行内容
        <button type="button" onClick={onEdit}>编辑</button>
      </div>,
    );
    await userEvent.click(screen.getByRole('button', { name: '编辑' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onRow).not.toHaveBeenCalled();

    // 点行的空白处仍然触发整行
    await userEvent.click(screen.getByTestId('row'));
    expect(onRow).toHaveBeenCalledTimes(1);
  });
});
