import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ProcurementGuide from './ProcurementGuide';

vi.mock('antd', () => {
  const box = ({ title, children }: { title?: React.ReactNode; children?: React.ReactNode }) => (
    <section>
      {title ? <h2>{title}</h2> : null}
      {children}
    </section>
  );
  const Typography = Object.assign(
    ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    {
      Title: ({ children }: { children?: React.ReactNode }) => <h1>{children}</h1>,
      Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
      Paragraph: ({ children }: { children?: React.ReactNode }) => <p>{children}</p>,
    },
  );
  return {
    Card: box,
    Typography,
    Tag: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
    Space: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    Alert: ({ message, description }: { message?: React.ReactNode; description?: React.ReactNode }) => (
      <div>{message}{description}</div>
    ),
    Steps: ({
      items,
      onChange,
    }: {
      items?: Array<{ key?: React.Key; title?: React.ReactNode; description?: React.ReactNode }>;
      onChange?: (current: number) => void;
    }) => (
      <nav>
        {(items ?? []).map((item, index) => (
          <button key={item.key} onClick={() => onChange?.(index)}>
            {item.title}{item.description}
          </button>
        ))}
      </nav>
    ),
    Segmented: ({
      options,
      onChange,
    }: {
      options?: Array<{ label?: React.ReactNode; value?: string }>;
      onChange?: (value: string) => void;
    }) => (
      <div>
        {(options ?? []).map((opt) => (
          <button key={String(opt.value)} onClick={() => onChange?.(String(opt.value))}>
            {opt.label}
          </button>
        ))}
      </div>
    ),
    Collapse: ({
      items,
    }: {
      items?: Array<{ key?: React.Key; label?: React.ReactNode; children?: React.ReactNode }>;
    }) => (
      <div>
        {(items ?? []).map((item) => (
          <div key={item.key}>{item.label}{item.children}</div>
        ))}
      </div>
    ),
  };
});

function renderGuide() {
  return render(
    <MemoryRouter>
      <ProcurementGuide />
    </MemoryRouter>,
  );
}

describe('ProcurementGuide 流程指引', () => {
  it('展示端到端环节与真实能力标签', () => {
    renderGuide();
    expect(screen.getByText(/采购流程指引/)).toBeTruthy();
    for (const title of ['需求与请购', '寻源与定价', '合同审查', '采购订单', '发货与接收', '开票与付款', '供应商治理']) {
      expect(screen.getAllByText(title).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText('未接入').length).toBeGreaterThan(0);
  });

  it('切换环节后展示来自后端投影的状态规则', () => {
    renderGuide();
    fireEvent.click(screen.getByRole('button', { name: /^采购订单/ }));
    expect(screen.getByText(/DRAFT → 提交/)).toBeTruthy();
    expect(screen.getByText(/APPROVED → 下达/)).toBeTruthy();
    expect(screen.getByText(/非当前系统能力/)).toBeTruthy();
  });

  it('财务视角只看相关环节，未接入开票付款不提供假链接', () => {
    renderGuide();
    fireEvent.click(screen.getByRole('button', { name: '财务' }));
    expect(screen.getAllByText('开票与付款').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /寻源与定价/ })).toBeNull();
    expect(screen.getByText(/当前无可操作入口（未接入）/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: '前往开票与付款' })).toBeNull();
  });

  it('FAQ 覆盖任务式提问与降级解释', () => {
    renderGuide();
    expect(screen.getByText(/如何新建采购订单/)).toBeTruthy();
    expect(screen.getByText(/403 \/ 404 提示是什么意思/)).toBeTruthy();
  });
});
