import { getToken } from '@bone/shared-services';

/** 就地 AI 输入：只传用户目标与业务域，系统提示词/模型/温度一律由服务端决定。 */
export interface CopilotAskRequest {
  goal: string;
  domain: string;
  traceId: string;
}

/** 真实回答 + 可审计元信息；requestId 取不到时为 null，绝不伪造。 */
export interface CopilotAskResponse {
  answer: string;
  model: string;
  requestId: string | null;
  traceId: string;
  finishReason: string | null;
  domain: string;
}

export class CopilotApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'CopilotApiError';
  }
}

/** 经网关调用真实 Copilot 端点；signal 用于用户取消 / 超时。 */
export async function askCopilot(
  request: CopilotAskRequest,
  signal?: AbortSignal,
): Promise<CopilotAskResponse> {
  const token = getToken();
  const response = await fetch('/api/ai/v1/copilot/ask', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(request),
    signal,
  });

  const payload: unknown = await response.json().catch(() => null);
  const envelope = payload as {
    code?: string;
    message?: string;
    data?: CopilotAskResponse;
    errorCode?: string;
  } | null;

  if (!response.ok) {
    throw new CopilotApiError(
      envelope?.errorCode ?? envelope?.code ?? `HTTP_${response.status}`,
      envelope?.message ?? `请求失败（HTTP ${response.status}）`,
      response.status,
    );
  }

  const data = envelope?.data;
  if (!data || typeof data.answer !== 'string') {
    throw new CopilotApiError('COPILOT_INVALID_RESPONSE', '后端响应缺少回答内容', response.status);
  }
  return data;
}

/** 前端生成一次调用的全链 ID；用于把抽屉阶段与后端证据链串起来。 */
export function newTraceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cai-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
