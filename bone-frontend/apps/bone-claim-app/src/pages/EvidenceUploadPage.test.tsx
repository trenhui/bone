import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// 只替换网络服务与 URL 参数 hook，保留页面真实的 Tag / 表格渲染
const { evidenceApiMock } = vi.hoisted(() => ({
  evidenceApiMock: {
    list: vi.fn(),
    register: vi.fn(),
    lock: vi.fn(),
    updateClearType: vi.fn(),
    saveDiff: vi.fn(),
    bindInvoice: vi.fn(),
    batchDelete: vi.fn(),
    batchPush: vi.fn(),
    batchOcr: vi.fn(),
    markParsed: vi.fn(),
    parse: vi.fn(),
    parseImage: vi.fn(),
    verify: vi.fn(),
    reclassify: vi.fn(),
  },
}));

vi.mock('../services/evidence', () => ({ evidenceApi: evidenceApiMock }));
vi.mock('../services/claimApi', () => ({
  evidenceApi: evidenceApiMock,
  attachmentApi: {
    upload: vi.fn(),
    downloadUrl: vi.fn(() => ''),
  },
}));
vi.mock('../hooks/useClaimIdParam', () => ({
  useClaimIdParam: () => ({
    claimId: 'c-1',
    input: 'c-1',
    setInput: vi.fn(),
    submit: vi.fn(),
    clear: vi.fn(),
  }),
}));

import { EvidenceUploadPage } from './EvidenceUploadPage';
import { evidenceApi } from '../services/claimApi';

const ok = <T,>(data: T) => ({ code: 200, message: 'ok', data });

/**
 * 清晰度三态的判别力护栏：三态必须是三种可区分的 Tag。
 *
 * 只断言「UNCLEAR 红 / CLEAR 绿」不足以覆盖回归边界——若有人把三态压成一个默认色，
 * 或把 UNCLEAR 误映射为绿，这里都会红。查询限定在 table 内，避开操作区 Select 的
 * 已选值文案（Select 同样显示「清晰」）。
 */
describe('EvidenceUploadPage · 影像清晰度三态', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (evidenceApi.list as ReturnType<typeof vi.fn>).mockResolvedValue(
      ok([
        { id: 'e1', claimId: 'c-1', docType: 'INVOICE', clearType: 'UNCLEAR' },
        { id: 'e2', claimId: 'c-1', docType: 'LIST', clearType: 'CLEAR' },
        { id: 'e3', claimId: 'c-1', docType: 'MEDICAL_RECORD', clearType: 'INCOMPLETE' },
      ]),
    );
  });

  it('UNCLEAR 渲染为红 Tag「不清晰」，CLEAR 渲染为绿 Tag「清晰」', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);

    const table = await screen.findByRole('table');
    const unclear = await within(table).findByText('不清晰');
    expect(unclear.className).toContain('ant-tag-red');

    const clear = within(table).getByText('清晰');
    expect(clear.className).toContain('ant-tag-green');

    // 第三态同样可区分，不能被吞成默认色
    const incomplete = within(table).getByText('不完整');
    expect(incomplete.className).toContain('ant-tag-orange');
  });
});

describe('EvidenceUploadPage · 材料类型扩展与自动分类入口', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (evidenceApi.list as ReturnType<typeof vi.fn>).mockResolvedValue(ok([]));
  });

  it('分类树包含身份证/银行卡等新类型，上传下拉默认自动识别', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);

    expect(screen.getByTestId('evidence-cat-ID_CARD').textContent).toContain('身份证');
    expect(screen.getByTestId('evidence-cat-BANK_CARD').textContent).toContain('银行卡');
    expect(screen.getByTestId('evidence-cat-POLICY').textContent).toContain('保单');
    expect(screen.getByTestId('evidence-cat-OTHER').textContent).toContain('其他');
    expect(screen.getByText('自动识别（按影像内容）')).toBeTruthy();
  });
});

describe('EvidenceUploadPage · 影像作业台写操作', () => {
  const workbenchRows = [
    {
      id: 'e1',
      claimId: 'c-1',
      docType: 'INVOICE',
      fileRef: 'oss://evidence/e1',
      clearType: 'CLEAR',
      locked: false,
      version: '3',
      extractedJson:
        '{"fields":[{"code":"invoice_no","value":"12345678","evidenceRef":"text@1:1"}]}',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    (evidenceApi.list as ReturnType<typeof vi.fn>).mockResolvedValue(ok(workbenchRows));
    (evidenceApi.saveDiff as ReturnType<typeof vi.fn>).mockResolvedValue(ok(workbenchRows[0]));
    (evidenceApi.batchDelete as ReturnType<typeof vi.fn>).mockResolvedValue(
      ok({ batchId: 'batch-1', count: 1, evidenceIds: ['e1'] }),
    );
  });

  it('增量 diff 只提交变化字段并携带服务端版本', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);

    fireEvent.click(await screen.findByTestId('evidence-diff-open'));
    const input = await screen.findByTestId('evidence-diff-field-invoice_no');
    fireEvent.change(input, { target: { value: '87654321' } });
    fireEvent.click(screen.getByRole('button', { name: '保存变化' }));

    await waitFor(() =>
      expect(evidenceApi.saveDiff).toHaveBeenCalledWith('c-1', 'e1', {
        expectedVersion: '3',
        reasonCode: 'EVIDENCE_DIFF_CORRECTION',
        changes: { invoice_no: '87654321' },
      }),
    );
  });

  it('批量删除先逐项列出材料，确认后才调用后端', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);

    const table = await screen.findByRole('table');
    const checkboxes = within(table).getAllByRole('checkbox');
    fireEvent.click(checkboxes[1]);
    fireEvent.click(screen.getByTestId('evidence-batch-delete'));

    expect(screen.getByTestId('evidence-batch-item-e1').textContent).toContain('oss://evidence/e1');
    expect(evidenceApi.batchDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() =>
      expect(evidenceApi.batchDelete).toHaveBeenCalledWith('c-1', {
        evidenceIds: ['e1'],
        reasonCode: 'EVIDENCE_DELETE_MISREGISTERED',
      }),
    );
  });
});
