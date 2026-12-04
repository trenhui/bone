import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

const ok = <T,>(data: T) => Promise.resolve({ code: 200, message: 'ok', data });

vi.mock('../services/claimApi', () => ({
  settlementApi: {
    latest: vi.fn(() => ok(null)),
    create: vi.fn(),
    auditPass: vi.fn(),
    confirmReview: vi.fn(),
    pay: vi.fn(),
    cancel: vi.fn(),
    refund: vi.fn(),
  },
  quotaApi: { get: vi.fn() },
  insurerPushApi: {
    status: vi.fn(() => ok(null)),
    failures: vi.fn(() => ok([])),
    retry: vi.fn(),
    returnToReview: vi.fn(),
  },
  stableCreateSettlementKey: vi.fn(() => 'create-key'),
  stableSettlementKey: vi.fn(() => 'action-key'),
}));

// 仅替 AuthButton，其余导出（useUrlState 等）保留真实实现——整模块替身会让 hook 变 undefined。
vi.mock('@bone/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@bone/ui')>();
  return {
    ...actual,
    AuthButton: ({
      children,
      onClick,
      disabled,
    }: {
      children?: ReactNode;
      onClick?: () => void;
      disabled?: boolean;
    }) => (
      <button type="button" onClick={onClick} disabled={disabled}>
        {children}
      </button>
    ),
  };
});

import { quotaApi } from '../services/claimApi';
import { FundWorkbenchPage } from './FundWorkbenchPage';

const notOpened = {
  quotaYear: 2026,
  quotaYearBasis: 'CALENDAR',
  opened: false,
  initial: 0,
  claimed: 0,
  frozen: 0,
  deductibleUsed: 0,
  capUsed: 0,
  available: 0,
  capReached: false,
  transactions: [],
};

describe('资金页未开户语义', () => {
  beforeEach(() => vi.mocked(quotaApi.get).mockReset());

  it('opened=false 时显示未开户，不把 0 渲染成正常额度三值', async () => {
    vi.mocked(quotaApi.get).mockImplementation(() => ok(notOpened));
    render(
      <MemoryRouter>
        <FundWorkbenchPage embeddedClaimId="266400019001" />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText('个人额度账户尚未开立（不等于额度为 0）')).toBeTruthy();
    });
    expect(screen.getByText(/当前未查询到个人额度账户/)).toBeTruthy();
    expect(screen.queryByText('可用额度')).toBeNull();
    expect(screen.queryByText('¥0.00')).toBeNull();
  });

  it('opened=true 时展示三值与守恒公式', async () => {
    vi.mocked(quotaApi.get).mockImplementation(() =>
      ok({ ...notOpened, opened: true, initial: 100000, frozen: 90, available: 99910 }),
    );
    render(
      <MemoryRouter>
        <FundWorkbenchPage embeddedClaimId="266400019001" />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('可用额度')).toBeTruthy());
    expect(screen.getByText('¥99,910.00')).toBeTruthy();
    expect(screen.getByText(/可用 = 初始 − 已扣减 − 已冻结/)).toBeTruthy();
  });
});
