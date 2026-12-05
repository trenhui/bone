import axios from 'axios';

/**
 * 后端契约：`bone-system` `ConsoleController#overview`（详设 §3.3.2 / §5.1）。
 * 字段命名与 `com.bone.system.domain.model.console.*` 值对象一一对应。
 *
 * ⚠️ 平台全局 Long → JSON string 序列化：后端 Long 字段（计数/字节数/延迟）实际以字符串返回，
 * Double（cpuPercent 等）仍为数字 —— 因此数值字段类型为 `number | string`，消费方须用 toNum 归一。
 */
export type ServiceStatus = {
  name?: string;
  serviceCode?: string;
  port?: string;
  status?: string;
  latencyMs?: number | string;
};

export type ResourceUsage = {
  memoryUsedBytes?: number | string;
  memoryMaxBytes?: number | string;
  cpuPercent?: number | string;
  diskUsedPercent?: number | string;
  updatedAt?: string;
};

export type KeyMetrics = {
  userCount?: number | string;
  entityCount?: number | string;
  integrationFlowCount?: number | string;
  extensionPluginCount?: number | string;
  orderCount?: number | string;
  transactionAmount?: number | string;
  jvmThreadsLive?: number | string;
  jvmThreadsDaemon?: number | string;
  updatedAt?: string;
};

export type ConsoleAlert = {
  message?: string;
  level?: string;
};

export type ConsoleOverview = {
  services?: ServiceStatus[];
  resourceUsage?: ResourceUsage;
  keyMetrics?: KeyMetrics;
  alerts?: ConsoleAlert[];
  updatedAt?: string;
};

export type QuickAction = {
  id: string;
  title: string;
  path: string;
  icon?: string;
};

type BoneApiResponse<T> = { code?: number; success?: boolean; data: T };

function isOk<T>(body: BoneApiResponse<T>): boolean {
  return body.code === 200 || body.success === true;
}

export async function fetchConsoleOverview(): Promise<ConsoleOverview | null> {
  const { data } = await axios.get<BoneApiResponse<ConsoleOverview>>('/api/v1/console/overview');
  return isOk(data) ? data.data : null;
}

export async function fetchQuickActions(): Promise<QuickAction[]> {
  const { data } = await axios.get<BoneApiResponse<QuickAction[]>>('/api/v1/console/quick-actions');
  return isOk(data) ? data.data ?? [] : [];
}

/**
 * 首屏待办计数：只取 total，size=1 避免把任务明细拉到首页。
 *
 * <p>两个接口都是既有真源：理赔「我的任务」由 CurrentOperator 定位办理人；
 * 审批中心待办直接读 wf_task。计数失败时返回 available=false，前端显示「不可用」而非伪造 0。
 */
export type TaskCount = { total: number; available: boolean };

function toCount(v: number | string | undefined): number {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0;
}

async function fetchTaskCount(url: string): Promise<TaskCount> {
  try {
    const { data } = await axios.get<BoneApiResponse<{ total?: number | string }>>(url);
    if (!isOk(data)) return { total: 0, available: false };
    return { total: toCount(data.data?.total), available: true };
  } catch {
    return { total: 0, available: false };
  }
}

/** 我的理赔任务数（源：GET /api/v1/claims/tasks/my）。 */
export function fetchMyClaimTaskCount(): Promise<TaskCount> {
  return fetchTaskCount('/api/v1/claims/tasks/my?page=1&size=1');
}

/** 我的跨单据审批待办数（源：GET /api/v1/runtime/approval/tasks/pending）。 */
export function fetchPendingApprovalCount(): Promise<TaskCount> {
  return fetchTaskCount('/api/v1/runtime/approval/tasks/pending?page=1&size=1');
}
