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
  // 案件信息条走独立轻量 GET，取数失败也必须降级而非阻断影像作业。
  claimApi: {
    detail: vi.fn().mockResolvedValue({
      code: 200,
      message: 'ok',
      data: [{
        claimId: 'c-1', claimNo: 'CLM-c-1', policyNo: 'POL-c-1',
        reportNo: 'RP-c-1', sourceChannel: '线下', status: 'REVIEWING',
      }],
    }),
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

/**
 * OCR 置信度/验真列不能把"未提供"画成 0 或 UNKNOWN：语义错误的空值会被误读成
 * "机器给了 0 分"或"验真不通过"，在理赔审核里是实质性误导。
 */
describe('EvidenceUploadPage · OCR 置信度与验真状态口径', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (evidenceApi.list as ReturnType<typeof vi.fn>).mockResolvedValue(
      ok([
        {
          id: 'e1', claimId: 'c-1', docType: 'LIST', clearType: 'CLEAR',
          fileRef: 'ref-list', contentHash: 'hash-1',
          ocrStatus: 'PENDING', verifyValid: 'UNKNOWN', locked: true,
        },
        {
          id: 'e2', claimId: 'c-1', docType: 'INVOICE', clearType: 'CLEAR',
          fileRef: 'ref-invoice', contentHash: 'hash-2',
          ocrStatus: 'PENDING', verifyValid: 'UNKNOWN', locked: true,
        },
        {
          id: 'e3', claimId: 'c-1', docType: 'INVOICE', clearType: 'CLEAR',
          fileRef: 'ref-low', contentHash: 'hash-3',
          ocrStatus: 'DONE', ocrConfidence: 0.62, verifyValid: 'FAIL',
        },
        {
          id: 'e4', claimId: 'c-1', docType: 'INVOICE', clearType: 'CLEAR',
          fileRef: 'ref-high', contentHash: 'hash-4',
          ocrStatus: 'DONE', ocrConfidence: 0.95, verifyValid: 'PASS',
        },
      ]),
    );
  });

  it('空值显示业务语义，非发票 UNKNOWN 显示不适用，不再外泄裸值', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);

    const table = await screen.findByRole('table');
    expect(within(table).getAllByText('未产生').length).toBe(2);
    expect(within(table).getByText('未核验')).toBeTruthy();
    expect(within(table).getByText('不适用')).toBeTruthy();
    expect(within(table).queryByText('UNKNOWN')).toBeNull();
    expect(within(table).queryByText('-')).toBeNull();
  });

  it('置信度按 70%/90% 分色，验真 PASS/FAIL 使用对态标签', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);

    const table = await screen.findByRole('table');
    const low = within(table).getByText('62.0%');
    const high = within(table).getByText('95.0%');
    expect(low.className).toContain('ant-tag-red');
    expect(high.className).toContain('ant-tag-green');
    expect(within(table).getByText('验真不通过').className).toContain('ant-tag-red');
    expect(within(table).getByText('验真通过').className).toContain('ant-tag-green');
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

/**
 * 影像作业台「缩略图优先」改造的判别力护栏：
 * 分组/缩略图/翻页/重置是新信息架构的核心，缺一个都应视为回退到旧的纯文字分类树。
 */
describe('EvidenceUploadPage · 影像作业台缩略图优先', () => {
  const mixRows = [
    { id: 'e1', claimId: 'c-1', docType: 'INVOICE', fileRef: '0-20261203-a.png', clearType: 'CLEAR', locked: false },
    { id: 'e2', claimId: 'c-1', docType: 'ID_CARD', fileRef: '0-20261203-b.png', clearType: 'UNCLEAR', locked: false },
    { id: 'e3', claimId: 'c-1', docType: 'BANK_CARD', fileRef: '0-20261203-c.pdf', clearType: 'CLEAR', locked: false },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    (evidenceApi.list as ReturnType<typeof vi.fn>).mockResolvedValue(ok(mixRows));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(new Blob(['x'], { type: 'image/png' })),
    }));
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:test'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
  });

  it('默认渲染缩略图列表，逐张给出序号与清晰度角标', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);
    const list = await screen.findByTestId('evidence-thumb-list');
    expect(within(list).getAllByRole('button').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByTestId('evidence-thumb-e1')).toBeTruthy();
    expect(screen.getByTestId('evidence-thumb-e2').getAttribute('aria-label')).toContain('不清晰');
    expect(screen.getByTestId('evidence-page-indicator').textContent).toContain('1 / 3');
  });

  it('切到身份与账户分组，只留下该组材料并给出「共 N 张」', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);
    await screen.findByTestId('evidence-thumb-e1');
    fireEvent.click(screen.getByTestId('evidence-group-IDENTITY'));
    await waitFor(() => expect(screen.queryByTestId('evidence-thumb-e1')).toBeNull());
    expect(screen.getByTestId('evidence-thumb-e2')).toBeTruthy();
    expect(screen.getByTestId('evidence-thumb-e3')).toBeTruthy();
    expect(screen.getByTestId('evidence-page-indicator').textContent).toContain('1 / 2');
  });

  it('点击缩略图切换当前影像，翻页指示器同步到所选序号', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);
    await screen.findByTestId('evidence-thumb-e2');
    fireEvent.click(screen.getByTestId('evidence-thumb-e2'));
    await waitFor(() =>
      expect(screen.getByTestId('evidence-page-indicator').textContent).toContain('2 / 3'),
    );
  });

  it('工具条有重置按钮，缩放与旋转可被复位', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);
    await screen.findByTestId('evidence-thumb-e1');
    fireEvent.click(screen.getByRole('button', { name: '向右旋转90度' }));
    expect(screen.getByText(/90°/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '重置' }));
    expect(screen.getByText(/0°/)).toBeTruthy();
  });
});

/**
 * 第二轮修复的判别力护栏：这些 BUG 都是「点了表面正常、实际状态错了」的静默回归，
 * 没有断言就会一次次回退。
 */
describe('EvidenceUploadPage · 交互状态修复', () => {
  const twoRows = [
    { id: 'e1', claimId: 'c-1', docType: 'INVOICE', fileRef: 'a.png', clearType: 'CLEAR', locked: false },
    { id: 'e2', claimId: 'c-1', docType: 'ID_CARD', fileRef: 'b.png', clearType: 'CLEAR', locked: false },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    (evidenceApi.list as ReturnType<typeof vi.fn>).mockResolvedValue(ok(twoRows));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200,
      blob: () => Promise.resolve(new Blob(['x'], { type: 'image/png' })),
    }));
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:test'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
  });

  it('切换影像时旋转/缩放复位，不把上一张的 90° 带到下一张', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);
    await screen.findByTestId('evidence-thumb-e1');
    fireEvent.click(screen.getByRole('button', { name: '向右旋转90度' }));
    expect(screen.getByText(/90°/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('evidence-thumb-e2'));
    await waitFor(() => expect(screen.getByText(/0°/)).toBeTruthy());
    expect(screen.getByText(/1\.00×/)).toBeTruthy();
  });

  it('后端新增的未知 DocType 在分组视图里仍可见（落其他资料）', async () => {
    (evidenceApi.list as ReturnType<typeof vi.fn>).mockResolvedValue(ok([
      { id: 'ex', claimId: 'c-1', docType: 'BRAND_NEW_DOC', fileRef: 'x.png', clearType: 'CLEAR', locked: false },
    ]));
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);
    await screen.findByTestId('evidence-thumb-ex');
    fireEvent.click(screen.getByTestId('evidence-group-OTHER'));
    await waitFor(() => expect(screen.getByTestId('evidence-thumb-ex')).toBeTruthy());
    expect(screen.getByTestId('evidence-page-indicator').textContent).toContain('1 / 1');
  });

  it('内嵌形态渲染案件信息条，展示服务端返回的赔案号与状态', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);
    const strip = await screen.findByTestId('evidence-case-strip');
    expect(strip.textContent).toContain('CLM-c-1');
    expect(strip.textContent).toContain('POL-c-1');
    expect(strip.textContent).toContain('RP-c-1');
  });
});

/**
 * 加载失败不能被伪装成业务空态——用户看到「该案件暂无影像」会以为材料被删了。
 * 判别力护栏：mock list 抛 500 时，必须出现明确的失败提示与重试入口。
 */
describe('EvidenceUploadPage · 加载失败不伪装为空态', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (evidenceApi.list as ReturnType<typeof vi.fn>).mockRejectedValue(
      Object.assign(new Error('Request failed with status code 500'), {
        response: { status: 500, data: null },
      }),
    );
  });

  it('清单加载 500 时左栏显示失败提示与重新加载，不显示「该案件暂无影像」', async () => {
    render(<EvidenceUploadPage embeddedClaimId="c-1" />);
    const hint = await screen.findByTestId('evidence-load-error-hint');
    expect(hint.textContent).toContain('加载失败');
    expect(screen.getByRole('button', { name: /重新加载/ })).toBeTruthy();
    expect(screen.queryByText('该案件暂无影像')).toBeNull();
  });
});
