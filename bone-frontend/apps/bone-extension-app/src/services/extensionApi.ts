import { createApiClient, setQiankunToken } from '@bone/shared-services';

export { setQiankunToken };

/**
 * bone-extension-studio REST 客户端。
 *
 * 契约：doc/design/modules/5. 扩展管理模块详细设计方案.md §5
 * PRD：doc/prd/BONE产品需求文档正式版.md §4.6
 */
export type ProblemDetail = {
  errorCode?: string;
  status?: number;
  detail?: string;
  traceId?: string;
  title?: string;
  type?: string;
};

export type StudioApiResponse<T> = {
  code?: number;
  success: boolean;
  message?: string;
  data: T;
  meta?: Record<string, unknown>;
};

/** 将 API 错误转为用户可读文案（含 traceId）。 */
export function formatStudioError(error: unknown, fallback = '操作失败'): string {
  if (error instanceof StudioApiError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

export class StudioApiError extends Error {
  readonly errorCode?: string;
  readonly traceId?: string;
  readonly httpStatus?: number;

  constructor(
    message: string,
    opts?: { errorCode?: string; traceId?: string; httpStatus?: number },
  ) {
    super(message);
    this.name = 'StudioApiError';
    this.errorCode = opts?.errorCode;
    this.traceId = opts?.traceId;
    this.httpStatus = opts?.httpStatus;
  }
}

/** 规范前缀，见 doc/architecture/Bone-API-规范.md §13.1 */
const EXTENSION_BASE = '/v1/extension';

// 模块级内存 token 由 shared-services 管理

const client = createApiClient('/api', { timeout: 20000 });

/**
 * 把共享客户端抛出的「业务失败普通 Error」归一成本模块的 `StudioApiError`。
 *
 * <p>为什么需要：`@bone/shared-services` 的 apiClient 为闭合「2xx + success:false」
 * 会在响应拦截器里直接 `Promise.reject(new Error(message))`（带 errorCode/traceId），
 * 于是本文件的 `assertSuccess` 根本收不到响应体 —— 调用方按 `instanceof StudioApiError`
 * 判断会全部落空，错误提示退化成一句没有上下文的 message，也拿不到 traceId。
 * 这里补一层归一，保持「本模块对外只抛 StudioApiError」这一契约。
 */
client.interceptors.response.use(undefined, (error: unknown) => {
  if (error instanceof StudioApiError) return Promise.reject(error);
  const e = error as { errorCode?: string; traceId?: string; httpStatus?: number; message?: string };
  if (e?.errorCode) {
    return Promise.reject(
      new StudioApiError(
        `${e.message ?? '请求失败'}${e.traceId ? ` (traceId: ${e.traceId})` : ''}`,
        { errorCode: e.errorCode, traceId: e.traceId, httpStatus: e.httpStatus },
      ),
    );
  }
  return Promise.reject(error);
});

function parseProblem(body: StudioApiResponse<unknown> | undefined): ProblemDetail | undefined {
  const data = body?.data;
  if (data && typeof data === 'object' && ('errorCode' in data || 'traceId' in data)) {
    return data as ProblemDetail;
  }
  return undefined;
}

function toStudioError(
  message: string,
  body?: StudioApiResponse<unknown>,
  httpStatus?: number,
): StudioApiError {
  const problem = parseProblem(body);
  const traceId =
    problem?.traceId ??
    (typeof body?.meta?.traceId === 'string' ? body.meta.traceId : undefined);
  const detail = problem?.detail ?? body?.message ?? message;
  const errorCode = problem?.errorCode;
  const suffix = traceId ? ` (traceId: ${traceId})` : '';
  return new StudioApiError(`${detail}${suffix}`, {
    errorCode,
    traceId,
    httpStatus: problem?.status ?? httpStatus ?? body?.code,
  });
}

client.interceptors.response.use(
  (response) => response,
  (error) => {
    const body = error.response?.data as StudioApiResponse<unknown> | undefined;
    if (body) {
      const status = error.response?.status;
      const fallback =
        status === 412
          ? '数据已被他人修改，请刷新后重试'
          : status === 409
            ? '幂等冲突或资源状态冲突'
            : body.message || '请求失败';
      return Promise.reject(toStudioError(fallback, body, status));
    }
    const traceId = error.response?.headers?.['x-trace-id'] as string | undefined;
    if (traceId) {
      return Promise.reject(
        new StudioApiError(`${error.message} (traceId: ${traceId})`, { traceId }),
      );
    }
    return Promise.reject(error);
  },
);

/**
 * 断言业务成功并返回 payload。
 *
 * <p>注意：{@code createApiClient} 的响应拦截器是 {@code (response) => response.data}，
 * 因此这里收到的 res 已经是 ApiResponse 本体（{success,code,message,data}），
 * 不能再取一次 .data——否则等于双重解包，永远拿到 undefined（列表页表现为空表格）。
 */
function assertSuccess<T>(body: StudioApiResponse<T> | undefined): T {
  if (body && body.success === false) {
    throw toStudioError(body.message || '请求失败', body as StudioApiResponse<unknown>);
  }
  return body?.data as T;
}

export type ExtPointRow = {
  id: string;
  name: string;
  description?: string;
  interfaceName?: string;
  domain?: string;
  category?: string;
  enabled: boolean;
  /** 乐观锁版本，更新时传 If-Match: "v{version}" */
  version?: number;
};

export type ExtensionRow = {
  id: string;
  extPointId: string;
  /** 归属应用 ID（可空 = 平台通用插件，5a G1） */
  appId?: string | null;
  name: string;
  description?: string;
  className?: string;
  tenantCode?: string;
  bizCode?: string;
  useCase?: string;
  scenario?: string;
  userGroup?: string;
  priority?: number;
  config?: string;
  enabled: boolean;
  version?: number;
};

export type StudioPageResult<T> = {
  records: T[];
  total?: number;
  page?: number;
  size?: number;
  pages?: number;
  hasNext?: boolean;
  hasPrevious?: boolean;
};

export type StudioWriteOptions = {
  /** 乐观锁：对应服务端 ETag / If-Match */
  version?: number;
  idempotencyKey?: string;
};

/** 写操作幂等键（RFC 7231 Idempotency-Key）。 */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export function ifMatchHeader(version?: number): Record<string, string> {
  if (version == null) {
    return {};
  }
  return { 'If-Match': `"v${version}"` };
}

function writeHeaders(opts?: StudioWriteOptions): Record<string, string> {
  const headers: Record<string, string> = { ...ifMatchHeader(opts?.version) };
  if (opts?.idempotencyKey) {
    headers['Idempotency-Key'] = opts.idempotencyKey;
  }
  return headers;
}

export type ExtPointPayload = {
  name: string;
  description?: string;
  interfaceName: string;
  domain?: string;
  category?: string;
  enabled?: boolean;
};

export type ExtensionPayload = {
  extPointId: string;
  /** 归属应用 ID（可空 = 平台通用插件，5a G1） */
  appId?: string | null;
  name: string;
  description?: string;
  className: string;
  tenantCode?: string;
  bizCode?: string;
  useCase?: string;
  scenario?: string;
  userGroup?: string;
  priority?: number;
  config?: string;
  enabled?: boolean;
};

export type ListExtPointsParams = {
  keyword?: string;
  domain?: string;
  category?: string;
  page?: number;
  size?: number;
};

function unwrapListPage<T>(data: T[] | StudioPageResult<T> | null | undefined): T[] {
  if (!data) {
    return [];
  }
  if (Array.isArray(data)) {
    return data;
  }
  return data.records ?? [];
}

export async function listExtPoints(
  params?: ListExtPointsParams,
): Promise<ExtPointRow[] | StudioPageResult<ExtPointRow>> {
  const res = await client.get<unknown, StudioApiResponse<ExtPointRow[] | StudioPageResult<ExtPointRow>>>(
    `${EXTENSION_BASE}/points`,
    { params },
  );
  const data = assertSuccess(res);
  if (params?.page != null || params?.size != null) {
    const page = (data && typeof data === 'object' && 'records' in data
      ? data
      : { records: unwrapListPage(data), total: unwrapListPage(data).length }) as StudioPageResult<ExtPointRow>;
    return {
      records: page.records ?? [],
      total: page.total,
      page: page.page ?? params.page,
      size: page.size ?? params.size,
      pages: page.pages,
      hasNext: page.hasNext,
      hasPrevious: page.hasPrevious,
    };
  }
  return unwrapListPage(data);
}

export async function createExtPoint(
  payload: ExtPointPayload,
  opts?: StudioWriteOptions,
): Promise<ExtPointRow> {
  const res = await client.post<unknown, StudioApiResponse<ExtPointRow>>(`${EXTENSION_BASE}/points`, payload, {
    headers: writeHeaders(opts),
  });
  return assertSuccess(res);
}

export async function updateExtPoint(
  id: string,
  payload: ExtPointPayload,
  opts?: StudioWriteOptions,
): Promise<ExtPointRow> {
  const res = await client.put<unknown, StudioApiResponse<ExtPointRow>>(`${EXTENSION_BASE}/points/${id}`, payload, {
    headers: writeHeaders(opts),
  });
  return assertSuccess(res);
}

export async function deleteExtPoint(id: string): Promise<void> {
  const res = await client.delete<unknown, StudioApiResponse<void>>(`${EXTENSION_BASE}/points/${id}`);
  assertSuccess(res);
}

export async function postExtPointEnable(id: string, enable: boolean): Promise<void> {
  const action = enable ? 'enable' : 'disable';
  const res = await client.post<unknown, StudioApiResponse<ExtPointRow>>(
    `${EXTENSION_BASE}/points/${id}:${action}`,
  );
  assertSuccess(res);
}

export type ListPluginsParams = {
  extPointId?: string;
  /** 按归属应用过滤（5a G4 应用扩展视图） */
  appId?: string;
  page?: number;
  size?: number;
};

export async function listPlugins(
  params?: ListPluginsParams,
): Promise<ExtensionRow[] | StudioPageResult<ExtensionRow>> {
  const res = await client.get<unknown, StudioApiResponse<ExtensionRow[] | StudioPageResult<ExtensionRow>>>(
    `${EXTENSION_BASE}/plugins`,
    { params },
  );
  const data = assertSuccess(res);
  if (params?.page != null || params?.size != null) {
    const page = (data && typeof data === 'object' && 'records' in data
      ? data
      : { records: unwrapListPage(data), total: unwrapListPage(data).length }) as StudioPageResult<ExtensionRow>;
    return {
      records: page.records ?? [],
      total: page.total,
      page: page.page ?? params.page,
      size: page.size ?? params.size,
      pages: page.pages,
      hasNext: page.hasNext,
      hasPrevious: page.hasPrevious,
    };
  }
  return unwrapListPage(data);
}

export async function createPlugin(
  payload: ExtensionPayload,
  opts?: StudioWriteOptions,
): Promise<ExtensionRow> {
  const res = await client.post<unknown, StudioApiResponse<ExtensionRow>>(`${EXTENSION_BASE}/plugins`, payload, {
    headers: writeHeaders(opts),
  });
  return assertSuccess(res);
}

export async function updatePlugin(
  id: string,
  payload: ExtensionPayload,
  opts?: StudioWriteOptions,
): Promise<ExtensionRow> {
  const res = await client.put<unknown, StudioApiResponse<ExtensionRow>>(`${EXTENSION_BASE}/plugins/${id}`, payload, {
    headers: writeHeaders(opts),
  });
  return assertSuccess(res);
}

export async function deletePlugin(id: string): Promise<void> {
  const res = await client.delete<unknown, StudioApiResponse<void>>(`${EXTENSION_BASE}/plugins/${id}`);
  assertSuccess(res);
}

export type StudioOperation = {
  operationId?: string;
  type?: string;
  resourceId?: string;
  done: boolean;
  progress?: number;
  result?: Record<string, unknown>;
  error?: ProblemDetail;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 从部署响应中提取 LRO 的 operationId。
 *
 * <p>拦截器已丢弃 HTTP 响应头，Location 分支不可达；统一从 payload 中取 operationId。
 */
function operationIdFromDeployResponse(
  body: StudioApiResponse<{ operationId?: string } | ExtensionRow> | undefined,
): string | undefined {
  const data = body?.data;
  if (data && typeof data === 'object' && 'operationId' in data) {
    return (data as { operationId?: string }).operationId;
  }
  return undefined;
}

export async function getOperation(operationId: string): Promise<StudioOperation> {
  const res = await client.get<unknown, StudioApiResponse<StudioOperation>>(
    `${EXTENSION_BASE}/operations/${operationId}`,
  );
  return assertSuccess(res);
}

export type PollOperationOptions = {
  intervalMs?: number;
  timeoutMs?: number;
  onProgress?: (progress: number, operation: StudioOperation) => void;
};

export async function pollOperationUntilDone(
  operationId: string,
  opts?: PollOperationOptions,
): Promise<StudioOperation> {
  const intervalMs = opts?.intervalMs ?? 500;
  const deadline = Date.now() + (opts?.timeoutMs ?? 60_000);
  let lastReported = -1;
  while (Date.now() < deadline) {
    const op = await getOperation(operationId);
    const progress = op.progress ?? (op.done ? 100 : 0);
    if (opts?.onProgress && progress !== lastReported) {
      lastReported = progress;
      opts.onProgress(progress, op);
    }
    if (op.done) {
      if (op.error) {
        throw toStudioError(op.error.detail ?? '操作失败', {
          success: false,
          data: op.error,
        } as StudioApiResponse<unknown>);
      }
      return op;
    }
    await sleep(intervalMs);
  }
  throw new StudioApiError('操作超时，请稍后在操作历史中查看状态');
}

export type DeployPluginOptions = {
  /** true：同步 200；false：LRO 202 并轮询；undefined：不传 sync，由服务端配置决定 */
  sync?: boolean;
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
  /** LRO 轮询进度（0–100） */
  onProgress?: (progress: number, operation: StudioOperation) => void;
};

export async function deployPlugin(
  id: string,
  deploy: boolean,
  opts?: DeployPluginOptions,
): Promise<void> {
  const action = deploy ? 'deploy' : 'undeploy';
  const params = opts?.sync != null ? { sync: opts.sync } : undefined;
  const res = await client.post<unknown, StudioApiResponse<{ operationId?: string } | ExtensionRow>>(
    `${EXTENSION_BASE}/plugins/${id}:${action}`,
    {},
    { params, validateStatus: (status) => status === 200 || status === 202 },
  );
  // 拦截器丢弃了 HTTP status，不能用 res.status === 202 判定异步；改以是否返回 operationId 为准。
  const operationId = deploy ? operationIdFromDeployResponse(res) : undefined;
  if (deploy && operationId) {
    opts?.onProgress?.(0, { operationId, done: false, progress: 0 });
    await pollOperationUntilDone(operationId, {
      intervalMs: opts?.pollIntervalMs,
      timeoutMs: opts?.pollTimeoutMs,
      onProgress: opts?.onProgress,
    });
    return;
  }
  assertSuccess(res);
}

export async function publishPluginRuntime(id: string): Promise<void> {
  const res = await client.post<unknown, StudioApiResponse<{ id: string; published: boolean }>>(
    `${EXTENSION_BASE}/plugins/${id}:publish-runtime`,
  );
  assertSuccess(res);
}

export type PluginVersionRow = {
  id: string;
  pluginId: string;
  version: string;
  filePath: string;
  fileSize: number;
  checksum: string;
  active: boolean;
  deploymentStatus?: string;
  changeLog?: string;
  createdAt?: string;
};

/** 下载指定版本的 JAR 制品（带 Bearer Token）。 */
export async function downloadPluginVersion(pluginId: string, version: string): Promise<void> {
  const safeVer = encodeURIComponent(version);
  const blob = await client.get<unknown, Blob>(
    `${EXTENSION_BASE}/plugins/${pluginId}/versions/${safeVer}:download`,
    { responseType: 'blob' },
  );
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `plugin-${pluginId}-${version}.jar`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function listPluginVersions(pluginId: string): Promise<PluginVersionRow[]> {
  const res = await client.get<unknown, StudioApiResponse<PluginVersionRow[]>>(
    `${EXTENSION_BASE}/plugins/${pluginId}/versions`,
  );
  return assertSuccess(res) ?? [];
}

export type UploadPluginParams = {
  file: File;
  name: string;
  className: string;
  extPointId?: string;
  pluginId?: string;
  version?: string;
  description?: string;
};

export async function uploadPlugin(params: UploadPluginParams): Promise<ExtensionRow> {
  const form = new FormData();
  form.append('file', params.file);
  form.append('name', params.name);
  form.append('className', params.className);
  if (params.extPointId != null) {
    form.append('extPointId', String(params.extPointId));
  }
  if (params.pluginId != null) {
    form.append('pluginId', String(params.pluginId));
  }
  if (params.version) {
    form.append('version', params.version);
  }
  if (params.description) {
    form.append('description', params.description);
  }
  const res = await client.post<unknown, StudioApiResponse<ExtensionRow>>(`${EXTENSION_BASE}/plugins:upload`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return assertSuccess(res);
}

export async function rollbackPlugin(pluginId: string, version?: string): Promise<ExtensionRow> {
  const res = await client.post<unknown, StudioApiResponse<ExtensionRow>>(
    `${EXTENSION_BASE}/plugins/${pluginId}:rollback`,
    version ? { version } : {},
  );
  return assertSuccess(res);
}

/**
 * 绑定插件到指定扩展点（POST :bind）。
 * 后端契约：body `{ extensionPointId }`（兼容 `extPointId`）。
 */
export async function bindPlugin(pluginId: string, extPointId: string): Promise<ExtensionRow> {
  const res = await client.post<unknown, StudioApiResponse<ExtensionRow>>(
    `${EXTENSION_BASE}/plugins/${pluginId}:bind`,
    { extensionPointId: extPointId },
  );
  return assertSuccess(res);
}

/** 解绑插件（POST :unbind），保留实现元数据但清空 extPoint 归属。 */
export async function unbindPlugin(pluginId: string): Promise<ExtensionRow> {
  const res = await client.post<unknown, StudioApiResponse<ExtensionRow>>(
    `${EXTENSION_BASE}/plugins/${pluginId}:unbind`,
  );
  return assertSuccess(res);
}

export type SandboxConfig = {
  runtime: string;
  maxMemoryMb: number;
  maxCpuCores: number;
  timeoutSeconds: number;
  syncEnabled: boolean;
  extPointCount?: number;
  pluginCount?: number;
  executionTotal?: number;
  executionSuccess?: number;
  executionFailed?: number;
  executionRunning?: number;
  successRate?: number;
  runtimeSyncEnabled?: boolean;
};

export type ExecutionLogRow = {
  id: string;
  pluginId: string;
  extensionPointId: string;
  executionId: string;
  status: string;
  inputData?: string;
  outputData?: string;
  errorMessage?: string;
  durationMs?: number;
  createdAt?: string;
};

export type ExecutionLogPage = {
  records: ExecutionLogRow[];
  total?: number;
  page?: number;
  size?: number;
  pages?: number;
  hasNext?: boolean;
  hasPrevious?: boolean;
  nextCursor?: string | null;
};

function unwrapPage<T>(data: T | { records?: T[]; list?: T[] }): T[] {
  if (Array.isArray(data)) {
    return data;
  }
  if (data && typeof data === 'object') {
    const p = data as { records?: T[]; list?: T[] };
    return p.records ?? p.list ?? [];
  }
  return [];
}

export async function getSandboxConfig(): Promise<SandboxConfig> {
  const res = await client.get<unknown, StudioApiResponse<SandboxConfig>>(`${EXTENSION_BASE}/sandbox/config`);
  return assertSuccess(res);
}

export async function getExtensionOverview(): Promise<SandboxConfig> {
  const res = await client.get<unknown, StudioApiResponse<SandboxConfig>>(`${EXTENSION_BASE}/overview`);
  return assertSuccess(res);
}

export type AuditLogRow = {
  id: string;
  traceId?: string;
  userId?: string;
  action: string;
  resourceType?: string;
  resourceId?: string;
  result: string;
  detail?: string;
  createdAt?: string;
};

export type AuditLogPage = {
  records: AuditLogRow[];
  nextCursor?: string | null;
  hasNext?: boolean;
};

export async function listAuditLogs(params?: {
  action?: string;
  resourceType?: string;
  cursor?: string;
  limit?: number;
}): Promise<AuditLogPage & { rows: AuditLogRow[] }> {
  const res = await client.get<unknown, StudioApiResponse<AuditLogPage>>(`${EXTENSION_BASE}/audit-logs`, {
    params: {
      action: params?.action,
      resourceType: params?.resourceType,
      cursor: params?.cursor,
      limit: params?.limit ?? 20,
    },
  });
  const raw = assertSuccess(res);
  const records = unwrapPage(raw);
  return {
    records,
    rows: records,
    nextCursor: raw.nextCursor ?? null,
    hasNext: raw.hasNext,
  };
}

export async function listExecutionLogs(params?: {
  pluginId?: string;
  status?: string;
  cursor?: string;
  limit?: number;
  page?: number;
  size?: number;
}): Promise<ExecutionLogPage & { rows: ExecutionLogRow[] }> {
  const query =
    params?.page != null
      ? { pluginId: params.pluginId, status: params.status, page: params.page, size: params.size ?? 20 }
      : {
        pluginId: params?.pluginId,
        status: params?.status,
        cursor: params?.cursor,
        limit: params?.limit ?? 20,
      };
  const res = await client.get<unknown, StudioApiResponse<ExecutionLogPage>>(`${EXTENSION_BASE}/execution-logs`, {
    params: query,
  });
  const raw = assertSuccess(res);
  const records = unwrapPage(raw);
  const page: ExecutionLogPage = {
    records,
    total: raw.total,
    page: raw.page,
    size: raw.size ?? params?.limit ?? params?.size ?? 20,
    pages: raw.pages,
    hasNext: raw.hasNext,
    hasPrevious: raw.hasPrevious,
    nextCursor: raw.nextCursor ?? null,
  };
  return { ...page, rows: records };
}

/**
 * 插件路由探测结果（simulate 的真实语义）：控制面不持有业务实现类，
 * 探测返回的是元数据校验结论 + 运行时存储中当前生效的路由决策。
 */
export type SimulateResult = {
  pluginId: string;
  pluginName?: string;
  className?: string;
  valid: boolean;
  validationErrors?: string[];
  publishedToRuntime: boolean;
  extensionPoint?: string;
  code?: string;
  tenant?: string;
  bizCode?: string;
  useCase?: string;
  scenario?: string;
  priority?: number;
  weight?: number;
  traffic?: number;
  enabled: boolean;
  message?: string;
};

export async function simulatePlugin(pluginId: string): Promise<SimulateResult> {
  const res = await client.post<unknown, StudioApiResponse<SimulateResult>>(
    `${EXTENSION_BASE}/plugins/${pluginId}:simulate`,
  );
  return assertSuccess(res);
}

/**
 * 部署状态机视图（详设 v2.5 §3.3）。
 */
export type DeploymentStateView = {
  pluginId: string;
  activeVersion?: string | null;
  currentStatus?: string;
  allStates: string[];
  transitions: { from: string; to: string }[];
  versionStates: { version: string; status?: string; active: boolean }[];
};

export async function getDeploymentState(pluginId: string): Promise<DeploymentStateView> {
  const res = await client.get<unknown, StudioApiResponse<DeploymentStateView>>(
    `${EXTENSION_BASE}/plugins/${pluginId}/deployment-state`,
  );
  return assertSuccess(res);
}

/** 依赖图（详设 §12.3）。 */
export type DependencyNode = {
  id: string;
  name: string;
  className?: string;
  extPointId?: string;
  enabled: boolean;
  deploymentStatus?: string | null;
  /** PLUGIN=插件实现；EXT_POINT=扩展点契约节点（id 取负值） */
  type?: 'PLUGIN' | 'EXT_POINT';
};

export type DependencyEdge = {
  fromId: string;
  toName: string;
  resolved: boolean;
  /** BINDING=插件→扩展点真实绑定；DEPENDENCY=声明依赖（config_json.dependencies） */
  type?: 'BINDING' | 'DEPENDENCY';
};

export type DependencyGraphView = {
  nodes: DependencyNode[];
  edges: DependencyEdge[];
};

export async function getDependencyGraph(extPointId?: string): Promise<DependencyGraphView> {
  const res = await client.get<unknown, StudioApiResponse<DependencyGraphView>>(
    `${EXTENSION_BASE}/dependency-graph`,
    { params: extPointId != null ? { extPointId } : undefined },
  );
  return assertSuccess(res);
}

/** 插件市场（详设 §12.2）。 */
export type MarketplaceItem = {
  id: string;
  name: string;
  description?: string;
  version?: string;
  vendor?: string;
  category?: string;
  tags?: string[];
  extPointInterface?: string;
  className?: string;
  homepage?: string;
  installed: boolean;
};

export async function listMarketplaceItems(params?: {
  keyword?: string;
  category?: string;
}): Promise<MarketplaceItem[]> {
  const res = await client.get<unknown, StudioApiResponse<MarketplaceItem[]>>(
    `${EXTENSION_BASE}/marketplace`,
    { params },
  );
  return assertSuccess(res) ?? [];
}

export async function installMarketplaceItem(
  itemId: string,
  extPointId?: string,
  appId?: string,
): Promise<{ pluginId: string; itemId: string; extPointId?: string; appId?: string | null }> {
  const res = await client.post<
    unknown,
    StudioApiResponse<{ pluginId: string; itemId: string; extPointId?: string; appId?: string | null }>
  >(
    `${EXTENSION_BASE}/marketplace/${encodeURIComponent(itemId)}:install`,
    {
      ...(extPointId != null ? { extPointId } : {}),
      ...(appId != null ? { appId } : {}),
    },
  );
  return assertSuccess(res);
}
