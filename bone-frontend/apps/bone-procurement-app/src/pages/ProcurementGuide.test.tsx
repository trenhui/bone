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
    // 页面骨架用 antd 的 theme.useToken 取副标题配色；整模块替身缺 theme 会让
    // 任何包了 PageScaffold 的页面在渲染期抛 "No theme export"（不是断言失败）。
    theme: {
      useToken: () => ({
        token: {
          colorTextSecondary: '#595959',
          colorPrimary: '#1677ff',
          colorError: '#cf1322',
          colorSuccess: '#389e0d',
          colorWarning: '#d46b08',
          colorBgContainer: '#ffffff',
          colorBorder: '#d9d9d9',
        },
      }),
    },
    Card: box,
    // 页面经 ../App 的 useMessage 取 antd App 上下文；整模块替身若不给 App，
    // 首屏就抛 "No App export"，所有内容断言都变成「找不到元素」。
    App: {
      useApp: () => ({
        message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), open: vi.fn() },
        modal: { confirm: vi.fn(), warning: vi.fn(), info: vi.fn(), error: vi.fn() },
        notification: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
      }),
    },
    // 状态规则表：只渲染每行单元格，够断言文案即可（真实 antd Table 会拖慢单测 10 倍）。
    Table: ({ dataSource, columns }: {
      dataSource?: Array<Record<string, unknown>>;
      columns?: Array<{ dataIndex?: string; render?: (v: unknown, r: unknown) => React.ReactNode }>;
    }) => (
      <table>
        <tbody>
          {(dataSource ?? []).map((row, i) => (
            <tr key={i}>
              {(columns ?? []).map((col, j) => (
                <td key={j}>
                  {col.render
                    ? col.render(row[col.dataIndex ?? ''], row)
                    : String(row[col.dataIndex ?? ''] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    ),
    Button: ({ children, onClick }: { children?: React.ReactNode; onClick?: () => void }) => (
      <button type="button" onClick={onClick}>{children}</button>
    ),
    Empty: ({ description }: { description?: React.ReactNode }) => <div>{description}</div>,
    Divider: () => <hr />,
    Tooltip: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
    Tabs: ({ items }: { items?: Array<{ key?: string; label?: React.ReactNode; children?: React.ReactNode }> }) => (
      <div>
        {(items ?? []).map((item) => (
          <div key={item.key}>{item.label}{item.children}</div>
        ))}
      </div>
    ),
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
    // 页面标题收敛到 PageScaffold（与 IAM 菜单名「流程指引」逐字一致）；
    // 原先页内还挂了一个 level=3 的重复标题，视觉上出现两个一级标题。
    expect(screen.getByText(/^流程指引$/)).toBeTruthy();
    for (const title of ['需求与请购', '寻源与定价', '合同审查与履行', '采购订单', '发货与接收', '开票与付款', '供应商治理']) {
      expect(screen.getAllByText(title).length).toBeGreaterThan(0);
    }
    // 8 个环节当前全部 capability='ready'（履约段已接入），所以不再有「未接入」标签；
    // 断言改为「能力标签按词表渲染」，避免把内容演进误判成回归。
    expect(screen.getAllByText('已接入').length).toBeGreaterThan(0);
  });

  it('切换环节后展示来自后端投影的状态规则', () => {
    renderGuide();
    fireEvent.click(screen.getByRole('button', { name: /^采购订单/ }));
    expect(screen.getByText(/DRAFT → 提交/)).toBeTruthy();
    expect(screen.getByText(/APPROVED → 下达/)).toBeTruthy();
    expect(screen.getByText(/非当前系统能力/)).toBeTruthy();
  });

  it('财务视角只看相关环节，开票与付款提供真实入口', () => {
    renderGuide();
    fireEvent.click(screen.getByRole('button', { name: '财务' }));
    expect(screen.getAllByText('开票与付款').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /寻源与定价/ })).toBeNull();
    // 开票与付款已接入：入口必须指向真实页面；若哪天退回未接入，这里会因为
    // 找不到链接而判红，而不是留一个点了 404 的「假入口」。
    const link = screen.getByRole('link', { name: '前往开票与付款' }) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/receiving-payments');
    expect(screen.queryByText(/当前无可操作入口/)).toBeNull();
  });

  it('FAQ 覆盖任务式提问与降级解释', () => {
    renderGuide();
    expect(screen.getByText(/如何新建采购订单/)).toBeTruthy();
    expect(screen.getByText(/403 \/ 404 提示是什么意思/)).toBeTruthy();
  });
});
