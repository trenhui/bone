import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** 审计时间线联调钉子：五路只读端点合成一条时间线，单路失败/404 不影响其余留痕。 */
const { mockDetail, mockExecution, mockTrace, mockDisclosure, mockPush } = vi.hoisted(() => ({
  mockDetail: vi.fn(),
  mockExecution: vi.fn(),
  mockTrace: vi.fn(),
  mockDisclosure: vi.fn(),
  mockPush: vi.fn(),
}));

const ok = <T,>(data: T) => ({ code: 200, message: 'ok', data });

vi.mock('../services/claimApi', () => ({ claimApi: { detail: mockDetail } }));
vi.mock('../services/reviewTask', () => ({
  reviewTaskApi: { execution: mockExecution, trace: mockTrace },
}));
vi.mock('../services/aiDisclosure', async () => {
  const actual = await vi.importActual<typeof import('../services/aiDisclosure')>('../services/aiDisclosure');
  return { ...actual, aiDisclosureApi: { disclosure: mockDisclosure } };
});
vi.mock('../services/settlement', () => ({ insurerPushApi: { status: mockPush } }));

import { AuditTimelinePage } from './AuditTimelinePage';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/audit?claimId=11']}>
      <AuditTimelinePage />
    </MemoryRouter>,
  );
}

describe('AuditTimelinePage · 只读聚合', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDetail.mockResolvedValue(
      ok([
        {
          claimId: '11',
          claimNo: 'CL2026112900001234',
          status: 'FINISHED',
          insuredIdHash: 'SENSITIVE-INSURED-HASH',
          firstReviewerId: 'reviewer-1',
          consentWithdrawnFlag: 0,
          createdAt: '2026-11-29T10:00:00Z',
        },
      ]),
    );
    mockExecution.mockResolvedValue(
      ok({
        traceId: 'job-1',
        status: 'SUCCESS',
        decisionResult: 'AUTO_APPROVE',
        decisionTier: 'AUTO',
        consumptionReason: 'APPLIED',
        aiConfidence: 0.93,
        confidenceSource: 'MODEL',
        triageReason: null,
        finishedAt: '2026-11-29T10:00:05Z',
      }),
    );
    mockTrace.mockResolvedValue(
      ok([
        {
          traceId: 'job-1',
          nodeSeq: 1,
          nodeName: 'AiAssess',
          actionResult: 'SUCCESS',
          inputSummary: '材料齐备',
          output: '{"evidenceLocators":[{"evidenceRef":"EV-001","pageNo":1,"bbox":[10,20,30,40]}]}',
        },
      ]),
    );
    mockDisclosure.mockResolvedValue(
      ok({
        claimId: '11',
        traceId: 'job-1',
        involvement: 'AI_ASSISTED',
        involvementReason: '模型真实参与',
        humanFinalDecision: '人工终审',
        evidence: { finishedAt: '2026-11-29T10:00:05Z' },
      }),
    );
    mockPush.mockResolvedValue(
      ok({ outboxId: 'ob-1', claimId: '11', claimNo: 'CL2026112900001234', status: 'SENT', createdAt: '2026-11-29T10:01:00Z' }),
    );
  });

  it('五路留痕同屏，案件号脱敏，且不展示内部决策档位与被保人标识', async () => {
    renderPage();

    expect(await screen.findByText(/案件受理 · CL20\*\*\*1234/)).toBeTruthy();
    expect(screen.getByText(/决策执行 · SUCCESS/)).toBeTruthy();
    expect(screen.getByText(/#1 AiAssess/)).toBeTruthy();
    expect(screen.getByText(/AI 参与/)).toBeTruthy();
    expect(screen.getByText(/保司推送 · SENT/)).toBeTruthy();
    expect(screen.queryByText(/SENSITIVE-INSURED-HASH/)).toBeNull();
    expect(screen.queryByText(/档位/)).toBeNull();
  });

  it('单路 404 只留一行来源错误，其他端点结果照常上屏', async () => {
    mockDisclosure.mockRejectedValue(
      Object.assign(new Error('无记录'), { errorCode: 'SC_CLAIM_DECISION_NOT_FOUND' }),
    );
    renderPage();

    expect(await screen.findByText(/决策执行 · SUCCESS/)).toBeTruthy();
    expect(screen.getByText(/AI 告知读取失败/)).toBeTruthy();
    expect(screen.getByText(/SC_CLAIM_DECISION_NOT_FOUND/)).toBeTruthy();
  });

  it('关键字筛选只保留命中事项', async () => {
    renderPage();
    await screen.findByText(/决策执行 · SUCCESS/);

    fireEvent.change(screen.getByLabelText('时间线关键字'), { target: { value: 'AiAssess' } });

    await waitFor(() => expect(screen.queryByText(/决策执行 · SUCCESS/)).toBeNull());
    expect(screen.getByText(/#1 AiAssess/)).toBeTruthy();
  });
});
