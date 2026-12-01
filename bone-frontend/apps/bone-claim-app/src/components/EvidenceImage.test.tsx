import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EvidenceImage, type EvidenceImageFailure } from './EvidenceImage';

vi.mock('@bone/shared-services', () => ({ getToken: () => 'test-token' }));
vi.mock('../services/claimApi', () => ({
  attachmentApi: { downloadUrl: (ref: string) => `/files/${ref}` },
}));

const FILE_REF = '0-20261125-773706f8-7483-4328-8aa2-c83f211642bb.jpg';

const mockFetch = (status: number) => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status === 200,
    status,
    blob: () => Promise.resolve(new Blob(['x'], { type: 'image/jpeg' })),
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('影像预览失败分类', () => {
  it('404 是对象缺失（数据问题），不得误报为文件服务故障', async () => {
    mockFetch(404);
    const onFailure = vi.fn<(kind: EvidenceImageFailure) => void>();
    render(<EvidenceImage fileRef={FILE_REF} onFailure={onFailure} />);
    await waitFor(() => expect(screen.getByText('对象不存在')).toBeTruthy());
    expect(onFailure).toHaveBeenCalledWith('missing');
    expect(screen.queryByText(/请检查文件服务/)).toBeNull();
  });

  it('503 归为服务/链路故障，与对象缺失区分', async () => {
    mockFetch(503);
    const onFailure = vi.fn<(kind: EvidenceImageFailure) => void>();
    render(<EvidenceImage fileRef={FILE_REF} onFailure={onFailure} />);
    await waitFor(() => expect(screen.getByText('影像加载失败')).toBeTruthy());
    expect(onFailure).toHaveBeenCalledWith('service');
  });

  it('成功时渲染图片且不上报失败', async () => {
    mockFetch(200);
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:test'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    const onFailure = vi.fn();
    render(<EvidenceImage fileRef={FILE_REF} onFailure={onFailure} />);
    await waitFor(() => expect(screen.getByRole('img')).toBeTruthy());
    expect(onFailure).not.toHaveBeenCalled();
  });
});
