import { afterEach, describe, expect, it, vi } from 'vitest';
import { askCopilot, CopilotApiError, newTraceId } from './copilotApi';

vi.mock('@bone/shared-services', () => ({ getToken: () => 'test-jwt' }));

afterEach(() => vi.unstubAllGlobals());

describe('就地 AI 真实后端调用', () => {
  it('经网关 POST 且不把 prompt/model 交给前端决定', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        code: '0',
        data: { answer: '真实回答', model: 'deepseek-flash', traceId: 't-1', requestId: 'r-1' },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await askCopilot({ goal: '采购 100 台电脑', domain: '采购', traceId: 't-1' });
    expect(result.answer).toBe('真实回答');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/ai/v1/copilot/ask');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-jwt');
    expect(JSON.parse(init.body as string)).toEqual({
      goal: '采购 100 台电脑',
      domain: '采购',
      traceId: 't-1',
    });
  });

  it('后端错误保留真实 errorCode，不伪装成功', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({ errorCode: 'AI_GATEWAY_QUOTA_EXCEEDED', message: '配额超限' }),
      }),
    );
    await expect(
      askCopilot({ goal: '目标', domain: '通用', traceId: 't-2' }),
    ).rejects.toMatchObject({ code: 'AI_GATEWAY_QUOTA_EXCEEDED', status: 429 });
  });

  it('响应缺回答时显式报错，不把空串当成功', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ code: '0', data: {} }) }),
    );
    await expect(
      askCopilot({ goal: '目标', domain: '通用', traceId: 't-3' }),
    ).rejects.toBeInstanceOf(CopilotApiError);
  });

  it('traceId 前缀可辨识，便于证据链回查', () => {
    expect(newTraceId()).toMatch(/^[0-9a-f-]{36}$|^cai-/);
  });
});
