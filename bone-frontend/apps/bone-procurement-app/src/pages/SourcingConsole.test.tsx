import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SourcingConsole from './SourcingConsole';
import { sourcingApi } from '../services/sourcingApi';

vi.mock('antd', () => {
  const box = ({ title, children }: { title?: string; children?: React.ReactNode }) => (
    <section>
      {title ? <h2>{title}</h2> : null}
      {children}
    </section>
  );
  const Table = ({ dataSource, columns }: { dataSource?: unknown[]; columns?: Array<{ title?: string; render?: (v: unknown, r: unknown) => React.ReactNode; dataIndex?: string }> }) => (
    <table>
      <tbody>
        {(dataSource ?? []).map((row, i) => (
          <tr key={i}>
            {(columns ?? []).map((col, j) => (
              <td key={j}>{col.render ? col.render((row as Record<string, unknown>)[col.dataIndex ?? ''], row) : String((row as Record<string, unknown>)[col.dataIndex ?? ''] ?? '')}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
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
    Table,
    Alert: ({ message, description }: { message?: React.ReactNode; description?: React.ReactNode }) => (
      <div>{message}{description}</div>
    ),
    Button: ({
      children,
      onClick,
      disabled,
    }: {
      children?: React.ReactNode;
      onClick?: () => void;
      disabled?: boolean;
    }) => (
      <button onClick={onClick} disabled={disabled}>
        {children}
      </button>
    ),
    Empty: ({ description }: { description?: React.ReactNode }) => <div>{description}</div>,
    Tag: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
    Space: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    Input: (props: Record<string, unknown>) => <input {...(props as object)} />,
    // 页面用 Form.useForm + Form.Item 采集 RFx 操作入参；替身只需提供受控骨架，
    // 缺了 useForm 会在首屏直接抛 "No Form export"，把降级逻辑的断言全挡掉。
    Form: Object.assign(
      ({ children }: { children?: React.ReactNode }) => <form>{children}</form>,
      {
        useForm: () => [{
          getFieldsValue: () => ({}),
          validateFields: () => Promise.resolve({}),
          setFieldsValue: () => undefined,
          resetFields: () => undefined,
        }],
        Item: ({ children, label }: { children?: React.ReactNode; label?: React.ReactNode }) => (
          <label>{label}{children}</label>
        ),
      },
    ),
    Typography: Object.assign(
      ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
      { Title: ({ children }: { children?: React.ReactNode }) => <h1>{children}</h1>, Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span> },
    ),
    message: { error: vi.fn(), success: vi.fn() },
  };
});

vi.mock('../services/sourcingApi', () => ({
  SOURCING_BASE: '/api/v1/procurement/business',
  sourcingApi: {
    getAward: vi.fn(),
    listQuotations: vi.fn(),
    submitBid: vi.fn(),
    recordQuotation: vi.fn(),
    award: vi.fn(),
  },
}));

describe('SourcingConsole 寻源工作台（fail-closed）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** 页面不再自动取数：必须由用户录入 RFx 编号并点「查询」才会发请求。 */
  async function queryRfx(rfxNo: string) {
    render(<SourcingConsole />);
    fireEvent.change(screen.getByPlaceholderText('RFx 编号'), { target: { value: rfxNo } });
    fireEvent.click(screen.getByRole('button', { name: /查询/ }));
    await waitFor(() => expect(sourcingApi.getAward).toHaveBeenCalledWith(rfxNo));
  }

  it('未查询时不发任何请求（不再用示例编号 RFX-DEMO 顶替）', async () => {
    render(<SourcingConsole />);
    // 授标记录与报价比较两张卡各有一个空态提示
    expect((await screen.findAllByText(/输入 RFx 编号后查询/)).length).toBe(2);
    await Promise.resolve();
    expect(sourcingApi.getAward).not.toHaveBeenCalled();
    expect(sourcingApi.listQuotations).not.toHaveBeenCalled();
  });

  it('404 → 显示能力未启用，不显示成功授标', async () => {
    vi.mocked(sourcingApi.getAward).mockResolvedValue({
      success: false,
      data: null,
      degradedReason: '能力未启用',
    });
    vi.mocked(sourcingApi.listQuotations).mockResolvedValue({
      success: false,
      data: null,
      degradedReason: '能力未启用',
    });
    await queryRfx('RFX-1');
    expect((await screen.findAllByText(/能力未启用/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/已授标/)).toBeNull();
  });

  it('授标确认人缺失不显示人工终决成功，AI 建议只作建议', async () => {
    vi.mocked(sourcingApi.getAward).mockResolvedValue({
      success: true,
      data: { rfxNo: 'RFX-1', supplierId: 'S-1' },
      degradedReason: null,
    });
    vi.mocked(sourcingApi.listQuotations).mockResolvedValue({
      success: true,
      data: [{ quoteId: 'Q1', amount: '100', currency: 'CNY', comparable: true, aiRecommendation: '建议授标' }],
      degradedReason: null,
    });
    await queryRfx('RFX-1');
    expect((await screen.findAllByText(/无法确认/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/建议授标/)).toBeTruthy();
    expect(screen.queryByText(/已终决/)).toBeNull();
  });
});
