/**
 * 应用 UI 装载清单客户端（P1）。
 *
 * 后端真源：GET /api/v1/apps/ui-manifest（IAM，租户/角色过滤后下发）。Shell 启动时拉一次，
 * 动态生成 qiankun microApps / activeRule，从而「新增应用 Shell 代码改动为 0」。
 *
 * 安全边界：
 * - 清单只决定「入口是否显示、往哪装载」；真正的执行权在各业务 @PreAuthorize。隐藏入口 ≠ 撤销授权。
 * - entry / routeBase 来自后端，但前端仍做最小校验（entry 非空、routeBase 以 / 开头），
 *   脏数据 fail-closed 掉该条，不让整份清单把一个应用指向非法 URL。
 *
 * 降级（fail-safe，不是 fail-open 权限）：后端暂不可用 / 权限不足 / 网络异常时回退到内置兜底清单，
 * 保证「已有应用照常装载」。兜底清单不含任何新增应用——新增应用必须先落库才能被装载，
 * 这与「以 iam_app_ui_manifest 为真源」一致。
 */
import axios from 'axios';
import { getToken } from '@bone/shared-services';

export interface ManifestIntent {
  object: string;
  action: string;
  params?: Record<string, string>;
}

export interface AppManifestEntry {
  appId: string;
  code?: string;
  name: string;
  icon?: string;
  entry: string;
  routeBase: string;
  router: 'browser' | 'hash';
  contractVersion?: string;
  themeTokenVersion?: string;
  intents?: ManifestIntent[];
  capabilities?: string[];
  healthCheck?: string;
  order?: number;
}

export interface AppManifestBundle {
  manifestVersion: string;
  apps: AppManifestEntry[];
}

type BoneApiResponse<T> = { code?: number; success?: boolean; data?: T };

function isOk<T>(body: BoneApiResponse<T>): boolean {
  return body.code === 200 || body.success === true;
}

/** 内置兜底：与 0187 种子同源（现有 10 个真实微应用）。后端清单可用时这份不生效。 */
export const FALLBACK_MANIFEST: AppManifestBundle = {
  manifestVersion: 'fallback',
  apps: [
    { appId: 'iam', code: 'IAM', name: '身份与权限', icon: 'SafetyCertificateOutlined', entry: '//localhost:3003', routeBase: '/iam', router: 'hash', order: 10 },
    { appId: 'metadata', code: 'METADATA', name: '元数据建模', icon: 'DatabaseOutlined', entry: '//localhost:3004', routeBase: '/metadata', router: 'hash', order: 20 },
    { appId: 'masterdata', code: 'MASTERDATA', name: '主数据管理', icon: 'PartitionOutlined', entry: '//localhost:3005', routeBase: '/masterdata', router: 'hash', order: 30 },
    { appId: 'integration', code: 'INTEGRATION', name: '集成管理', icon: 'ApiOutlined', entry: '//localhost:3006', routeBase: '/integration', router: 'hash', order: 40 },
    { appId: 'system', code: 'SYSTEM', name: '系统管理', icon: 'SettingOutlined', entry: '//localhost:3007', routeBase: '/system', router: 'hash', order: 50 },
    { appId: 'extension', code: 'EXTENSION', name: '扩展管理', icon: 'AppstoreOutlined', entry: '//localhost:3008', routeBase: '/extension', router: 'hash', order: 60 },
    { appId: 'generator', code: 'GENERATOR', name: '代码生成', icon: 'CodeOutlined', entry: '//localhost:3009', routeBase: '/generator', router: 'hash', order: 70 },
    { appId: 'commerce', code: 'COMMERCE', name: '商务交易', icon: 'ShoppingOutlined', entry: '//localhost:3012', routeBase: '/commerce', router: 'hash', order: 80 },
    { appId: 'claim', code: 'SCLAIM', name: '智能理赔', icon: 'SafetyCertificateOutlined', entry: '//localhost:3013', routeBase: '/sclaim/claim', router: 'browser', order: 90 },
    { appId: 'procure', code: 'PROCURE', name: '采购协同', icon: 'ShoppingOutlined', entry: '//localhost:3014', routeBase: '/procurement', router: 'hash', order: 100 },
  ],
};

/** 逐条校验：过滤掉 entry / routeBase 脏数据；空清单视为不可用（回退兜底）。 */
export function normalizeManifest(bundle: AppManifestBundle | null | undefined): AppManifestBundle | null {
  if (!bundle || !Array.isArray(bundle.apps) || bundle.apps.length === 0) return null;
  const apps = bundle.apps.filter(
    (a) =>
      a &&
      typeof a.appId === 'string' &&
      a.appId.length > 0 &&
      typeof a.entry === 'string' &&
      a.entry.length > 0 &&
      typeof a.routeBase === 'string' &&
      a.routeBase.startsWith('/'),
  );
  if (apps.length === 0) return null;
  return {
    manifestVersion: bundle.manifestVersion || 'unknown',
    apps: apps.map((a) => ({ ...a, router: a.router === 'browser' ? 'browser' : 'hash' })),
  };
}

/**
 * 拉取清单：成功走后端，失败走兜底。返回 source 便于探针/诊断区分「真源」还是「降级」。
 * 不抛异常——装载是启动关键路径，任何异常都必须降级而不是白屏。
 */
export async function fetchAppManifest(): Promise<{
  bundle: AppManifestBundle;
  source: 'backend' | 'fallback';
}> {
  try {
    const token = getToken();
    const { data } = await axios.get<BoneApiResponse<AppManifestBundle>>(
      '/api/v1/apps/ui-manifest',
      { headers: token ? { Authorization: `Bearer ${token}` } : undefined, timeout: 5000 },
    );
    if (isOk(data)) {
      const normalized = normalizeManifest(data.data);
      if (normalized) return { bundle: normalized, source: 'backend' };
    }
  } catch {
    // fall through
  }
  return { bundle: FALLBACK_MANIFEST, source: 'fallback' };
}
