import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EvidenceThumbnail } from './EvidenceThumbnail';
import type { EvidenceResp } from '../services/claimApi';

vi.mock('@bone/shared-services', () => ({ getToken: () => 'test-token' }));
vi.mock('../services/claimApi', () => ({
  attachmentApi: { downloadUrl: (ref: string) => `/files/${ref}` },
}));

const clearTypeMeta = (v?: string) =>
  v === 'UNCLEAR'
    ? { color: 'red', label: '不清晰' }
    : v === 'INCOMPLETE'
      ? { color: 'orange', label: '不完整' }
      : { color: 'green', label: '清晰' };

const row: EvidenceResp = {
  id: 'e1',
  claimId: 'c-1',
  docType: 'INVOICE',
  fileRef: `0-20261203-${'a'.repeat(32)}.png`,
  clearType: 'UNCLEAR',
  locked: false,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('EvidenceThumbnail · 缩略图卡片', () => {
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:test'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(new Blob(['x'], { type: 'image/png' })),
    }));
  });

  it('给出序号与清晰度角标——不清晰是锁定证据集的硬阻断项，必须在缩略图层可见', async () => {
    render(<EvidenceThumbnail row={row} index={2} selected={false} onSelect={vi.fn()} clearTypeMeta={clearTypeMeta} />);
    await waitFor(() => expect(screen.getByText('不清晰')).toBeTruthy());
    const btn = screen.getByTestId('evidence-thumb-e1');
    expect(btn.getAttribute('aria-label')).toContain('第 3 张');
    expect(btn.getAttribute('aria-label')).toContain('不清晰');
    expect(btn.textContent).toContain('发票');
    expect(screen.getByTestId('evidence-thumb-image-e1')).toBeTruthy();
  });

  it('选中态用 aria-pressed 表达，读屏与自动化都能判定当前影像', async () => {
    render(<EvidenceThumbnail row={row} index={0} selected onSelect={vi.fn()} clearTypeMeta={clearTypeMeta} />);
    await waitFor(() => expect(screen.getByTestId('evidence-thumb-e1')).toBeTruthy());
    expect(screen.getByTestId('evidence-thumb-e1').getAttribute('aria-pressed')).toBe('true');
  });

  it('点击选中回传证据 ID（雪花 ID 按字符串，不转数字）', async () => {
    const onSelect = vi.fn<(id: string) => void>();
    render(<EvidenceThumbnail row={row} index={0} selected={false} onSelect={onSelect} clearTypeMeta={clearTypeMeta} />);
    fireEvent.click(screen.getByTestId('evidence-thumb-e1'));
    expect(onSelect).toHaveBeenCalledWith('e1');
  });

  it('PDF 等非图片材料显示文档占位，不渲染空的图片元素', () => {
    render(
      <EvidenceThumbnail
        row={{ ...row, fileRef: '0-20261203-contract.pdf' }}
        index={0}
        selected={false}
        onSelect={vi.fn()}
        clearTypeMeta={clearTypeMeta}
      />,
    );
    expect(screen.queryByTestId('evidence-thumb-image-e1')).toBeNull();
  });
});
