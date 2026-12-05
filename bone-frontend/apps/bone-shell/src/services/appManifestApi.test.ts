import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import {
  fetchAppManifest,
  normalizeManifest,
  FALLBACK_MANIFEST,
  type AppManifestBundle,
} from './appManifestApi';

vi.mock('axios', () => ({
  default: { get: vi.fn() },
}));

const mockedGet = vi.mocked(axios.get);

function bundle(apps: AppManifestBundle['apps']): AppManifestBundle {
  return { manifestVersion: 'v1', apps };
}

describe('appManifestApi（P1）', () => {
  beforeEach(() => {
    mockedGet.mockReset();
  });

  it('normalizeManifest 过滤掉缺 entry / 非法 routeBase 的脏条目', () => {
    const result = normalizeManifest(
      bundle([
        { appId: 'claim', name: '理赔', entry: '//localhost:3013', routeBase: '/sclaim/claim', router: 'browser' },
        { appId: 'bad', name: '坏条目', entry: '', routeBase: '/bad', router: 'hash' },
        { appId: 'bad2', name: '坏前缀', entry: '//x', routeBase: 'no-slash', router: 'hash' },
      ]),
    );
    expect(result?.apps).toHaveLength(1);
    expect(result?.apps[0].appId).toBe('claim');
  });

  it('normalizeManifest 对空清单返回 null（触发兜底）', () => {
    expect(normalizeManifest(bundle([]))).toBeNull();
    expect(normalizeManifest(null)).toBeNull();
  });

  it('router 非 browser 一律归一为 hash', () => {
    const result = normalizeManifest(
      bundle([
        { appId: 'x', name: 'x', entry: '//x', routeBase: '/x', router: 'weird' as 'hash' },
      ]),
    );
    expect(result?.apps[0].router).toBe('hash');
  });

  it('后端可用时返回 backend 清单', async () => {
    mockedGet.mockResolvedValueOnce({
      data: { code: 200, data: bundle(FALLBACK_MANIFEST.apps) },
    } as never);
    const result = await fetchAppManifest();
    expect(result.source).toBe('backend');
    expect(result.bundle.apps.length).toBeGreaterThan(0);
    expect(mockedGet).toHaveBeenCalledWith(
      '/api/v1/apps/ui-manifest',
      expect.objectContaining({ timeout: 5000 }),
    );
  });

  it('后端失败时降级到内置清单且不抛异常', async () => {
    mockedGet.mockRejectedValueOnce(new Error('network down'));
    const result = await fetchAppManifest();
    expect(result.source).toBe('fallback');
    expect(result.bundle.apps.map((a) => a.appId)).toContain('claim');
  });

  it('后端返回空清单时降级（fail-safe 不是 fail-open）', async () => {
    mockedGet.mockResolvedValueOnce({ data: { code: 200, data: bundle([]) } } as never);
    const result = await fetchAppManifest();
    expect(result.source).toBe('fallback');
  });
});
