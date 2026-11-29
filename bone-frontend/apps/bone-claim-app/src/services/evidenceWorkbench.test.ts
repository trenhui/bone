// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPost } = vi.hoisted(() => ({ mockPost: vi.fn() }));

vi.mock('@bone/shared-services', () => ({
  createApiClient: () => ({ get: vi.fn(), post: mockPost, put: vi.fn(), delete: vi.fn() }),
}));

import { evidenceApi } from './evidence';
import { EVIDENCE_REASONS, parseEvidenceFields } from './evidenceWorkbench';

const ok = (data: unknown) => ({ code: 200, message: 'ok', data });

describe('evidenceApi · 影像作业台写端点', () => {
  beforeEach(() => mockPost.mockReset());

  it('diff / 绑定 / 批量三端点的路径与请求体一一对应后端契约', async () => {
    mockPost.mockResolvedValue(ok({ id: 'e1' }));

    await evidenceApi.saveDiff('c1', 'e1', {
      expectedVersion: '7',
      reasonCode: EVIDENCE_REASONS.DIFF_CORRECTION,
      changes: { invoice_no: '87654321' },
    });
    await evidenceApi.bindInvoice('c1', 'e1', {
      expectedVersion: '7',
      invoiceEvidenceId: 'e2',
      reasonCode: EVIDENCE_REASONS.INVOICE_BIND,
    });
    await evidenceApi.batchDelete('c1', {
      evidenceIds: ['e1', 'e2'],
      reasonCode: EVIDENCE_REASONS.DELETE_MISREGISTERED,
    });
    await evidenceApi.batchPush('c1', {
      evidenceIds: ['e1'],
      reasonCode: EVIDENCE_REASONS.PUSH_REVIEW,
    });
    await evidenceApi.batchOcr('c1', {
      items: [{ evidenceId: 'e1' }],
      reasonCode: EVIDENCE_REASONS.OCR_RETRY,
    });

    expect(mockPost.mock.calls.map(([path]) => path)).toEqual([
      '/c1/evidences/e1/diff',
      '/c1/evidences/e1/invoice-binding',
      '/c1/evidences/batch/delete',
      '/c1/evidences/batch/push',
      '/c1/evidences/batch/ocr',
    ]);
    expect(mockPost.mock.calls[0][1].changes).toEqual({ invoice_no: '87654321' });
    expect(mockPost.mock.calls[1][1].invoiceEvidenceId).toBe('e2');
    expect(mockPost.mock.calls[4][1].items).toEqual([{ evidenceId: 'e1' }]);
  });
});

describe('parseEvidenceFields', () => {
  it('只投影服务端已有字段，坏 JSON 不编造字段', () => {
    expect(
      parseEvidenceFields(
        '{"fields":[{"code":"invoice_no","value":"123","evidenceRef":"text@1:1"}]}',
      ),
    ).toEqual([{ code: 'invoice_no', value: '123', evidenceRef: 'text@1:1' }]);
    expect(parseEvidenceFields('{bad json')).toEqual([]);
    expect(parseEvidenceFields('{"workbench":{}}')).toEqual([]);
  });
});
