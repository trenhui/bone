import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios';
import type { ApiResponse } from '@bone/shared-types';

/**
 * Token 来源优先级：
 * 1. qiankun props 注入的内存 token
 * 2. window.__BONE_GLOBAL_CONTEXT__.token（Shell 下发的全局上下文）
 * 3. window.__BONE_TOKEN__（兼容旧代码）
 * 4. localStorage
 * 5. URL 参数 token
 */
let _qiankunToken: string | null = null;

export function setQiankunToken(token: string | null): void {
  _qiankunToken = token;
  if (token) {
    localStorage.setItem('token', token);
  }
}

export function getToken(): string | null {
  // 优先从全局上下文获取
  const globalCtx = (window as unknown as { __BONE_GLOBAL_CONTEXT__?: { token?: string | null } }).__BONE_GLOBAL_CONTEXT__;
  return (
    _qiankunToken ||
    globalCtx?.token ||
    (window as unknown as Record<string, string>).__BONE_TOKEN__ ||
    localStorage.getItem('token') ||
    new URLSearchParams(window.location.search).get('token')
  );
}

/** 获取全局上下文（Shell 通过 props / window 下发） */
export function getGlobalContext(): Record<string, unknown> | undefined {
  return (window as unknown as { __BONE_GLOBAL_CONTEXT__?: Record<string, unknown> }).__BONE_GLOBAL_CONTEXT__;
}

/**
 * 创建配置化的 axios 实例
 *
 * 各微应用用法：
 * ```ts
 * import { createApiClient } from '@bone/shared-services';
 * const api = createApiClient('/api/v1/iam');
 * export default api;
 * ```
 */
export function createApiClient(baseURL: string, config?: AxiosRequestConfig): AxiosInstance {
  const instance = axios.create({
    baseURL: (import.meta.env.VITE_API_BASE_URL || '') + baseURL,
    timeout: 10000,
    ...config,
  });

  // 请求拦截器：自动注入 Token + 租户头
  instance.interceptors.request.use((req) => {
    const token = getToken();
    if (token) {
      req.headers.Authorization = `Bearer ${token}`;
    }
    // 租户头（X-Tenant-Id）：bone-metadata-sdk 的 SQL 执行器强校验租户上下文，缺该头时所有读接口直接失败。
    // 统一在此注入，与 bone-generator-app 对齐——避免各微应用重复实现、或漏带导致直连后端越租户。
    // 仅在请求头尚未携带、且全局上下文提供了 tenantId 时补注入；无租户上下文时不发头（由网关/JWT 兜底）。
    if (!req.headers['X-Tenant-Id']) {
      const ctx = getGlobalContext() as { tenantId?: string | number } | undefined;
      const tenantId =
        ctx?.tenantId ??
        localStorage.getItem('tenantId') ??
        new URLSearchParams(window.location.search).get('tenantId');
      if (tenantId) {
        req.headers['X-Tenant-Id'] = String(tenantId);
      }
    }
    return req;
  });

  // 响应拦截器：解包 ApiResponse + 统一错误处理
  instance.interceptors.response.use(
    (response) => {
      // 透传乐观并发所需的 ETag（运行时写路径 If-Match/412）。
      // 拦截器默认返回 response.data 会丢掉 headers，这里把 ETag 挂到包装体，
      // 消费方从 ApiResponse.etag 读取（缺失时为 undefined，零侵入）。
      const etag = response.headers?.etag;
      if (etag && response.data && typeof response.data === 'object') {
        (response.data as Record<string, unknown>).etag = etag;
      }
      const data = response.data;
      // C2（P1→潜在 P0）闭合「2xx + 业务失败」错误判定：后端可能以 HTTP 200 + success:false
      // 返回乐观锁冲突 / 额度不足等业务错误。若不拦截，前端会误判成功继续推进资金流。
      // 后端 ApiResponse 真实错误语义由 success 布尔承载（无 kind 字段），故以此为准；
      // 错误码 / 文案沿用与错误拦截器同一套口径（data.data.errorCode / message），保证统一错误通道。
      if (data && typeof data === 'object' && (data as { success?: boolean }).success === false) {
        const err = new Error(
          (data as { message?: string }).message || 'business error',
        ) as Error & {
          errorCode?: string;
          displayMessage?: string;
          traceId?: string;
          httpStatus?: number;
        };
        const inner = (data as {
          data?: { errorCode?: string; traceId?: string };
          meta?: { traceId?: string };
          code?: number;
        }).data;
        if (inner?.errorCode) err.errorCode = inner.errorCode;
        err.displayMessage = (data as { message?: string }).message;
        // traceId / 状态码一并挂上：消费端（如 extension 的 StudioApiError）需要它们
        // 才能把「一句话业务失败」还原成可对照日志的稳定错误。此前只有 errorCode，
        // 报障时拿不到 traceId，只能靠时间点翻日志。
        const traceId = inner?.traceId
          ?? (data as { meta?: { traceId?: string } }).meta?.traceId;
        if (typeof traceId === 'string' && traceId) err.traceId = traceId;
        const status = (data as { code?: number }).code;
        if (typeof status === 'number') err.httpStatus = status;
        return Promise.reject(err);
      }
      // 归一「2xx + 业务码非 200」：REST 语义下 201 Created / 204 No Content 都是成功，
      // 后端 ApiResponse.code 直接镜像 HTTP 状态，于是创建类接口会回 code:201。
      // 消费端历史上普遍写 `if (res.code !== 200) 报错`，结果「明明创建成功却提示注册失败」
      // （实证：智能理赔 承保主体注册 → DB 已落库 + 提示「注册失败」）。
      // 成功与否的唯一真源是 success 布尔（见上），故这里把 2xx 成功体的 code 归一为 200，
      // 既不改前端 20+ 处既有判断，也不改后端正确的 201 语义。
      if (
        data &&
        typeof data === 'object' &&
        (data as { success?: boolean }).success === true &&
        typeof (data as { code?: number }).code === 'number' &&
        (data as { code: number }).code !== 200
      ) {
        (data as { code: number }).code = 200;
      }
      return data;
    },
    (error) => {
      if (error.response?.status === 401) {
        // 微应用不直接跳转，通知主应用处理
        window.dispatchEvent(new CustomEvent('bone:auth:expired', { detail: { status: 401 } }));
      }
      if (error.response?.status === 429) {
        // 限流：把 Retry-After 透传给消费端（秒数或 HTTP 日期都原样保留）。
        // 刻意不在这里自动重试——多数写操作没有幂等键，自动重试会重复执行；
        // 退避/重试策略归消费端，按 error.retryAfter 决定提示或延时。
        const retryAfter = error.response?.headers?.['retry-after']
          ?? error.response?.headers?.get?.('Retry-After');
        if (retryAfter != null) {
          error.retryAfter = String(retryAfter);
        }
      }
      // 错误响应体是 ApiResponse<ProblemDetail>：data 里挂着稳定业务码 errorCode，
      // 前端按 errors.<errorCode> 取 locale 文案（见 shared-utils 的 resolveErrorMessage）。
      // 这里只做透传，不翻译——本包不依赖 i18n，翻译留给消费端，避免给共享包加语言包依赖边。
      const errorCode = error.response?.data?.data?.errorCode;
      if (errorCode) {
        error.errorCode = errorCode;
      }
      // 优先使用后端返回的 ApiResponse 中的错误信息
      const backendMessage = error.response?.data?.message;
      if (backendMessage) {
        error.displayMessage = backendMessage;
      }
      return Promise.reject(error);
    }
  );

  return instance;
}

/**
 * 类型安全的 API 调用辅助函数
 * 配合 createApiClient 使用，确保返回类型正确
 *
 * ```ts
 * const data = await apiCall(api.get<never, ApiResponse<User>>('/users/1'));
 * // data 类型为 User
 * ```
 */
export async function apiCall<T>(promise: Promise<ApiResponse<T>>): Promise<T> {
  const response = await promise;
  return response.data;
}
