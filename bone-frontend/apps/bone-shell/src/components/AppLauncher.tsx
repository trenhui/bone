import { useMemo, useState } from 'react';
import { Popover } from 'antd';
import {
  ApartmentOutlined,
  AppstoreOutlined,
  BranchesOutlined,
  CodeOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  DeploymentUnitOutlined,
  LinkOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  ShoppingOutlined,
  ThunderboltOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import './app-launcher.css';

/**
 * 九宫格应用启动器（App Launcher）
 *
 * 业界对标：Salesforce App Launcher / SAP Fiori Spaces。
 * 关键约束：磁贴**只展示当前用户有权限的应用**——数据源是与菜单同一次下发的 menuConfig，
 * 不额外申请权限、不硬编码全量清单，避免「看得见点不进」的越权假象。
 *
 * Agent 协作台是平台内唯一带「AI Agent」层级标识的入口，与平台内核 / 业务应用在视觉上分区，
 * 因为它不是一个业务应用，而是调用平台工具的编排面。
 */

export type AppLayer = 'agent' | 'kernel' | 'business';

export interface LauncherApp {
  name: string;
  desc: string;
  path: string;
  layer: AppLayer;
  icon: JSX.Element;
}

export const LAYER_LABEL: Record<AppLayer, string> = {
  agent: 'AI Agent',
  kernel: '平台内核',
  business: '业务应用',
};

/** 侧栏上下文头用的短标签（长标签在 200px 侧栏里会挤掉应用名）。 */
export const LAYER_SHORT: Record<AppLayer, string> = {
  agent: 'Agent',
  kernel: '内核',
  business: '业务',
};

export const LAUNCHER_APPS: LauncherApp[] = [
  {
    name: 'Agent 协作台',
    desc: '事件流 · 写操作闸门',
    path: '/agent-studio/studio',
    layer: 'agent',
    icon: <ThunderboltOutlined />,
  },
  { name: '首页仪表盘', desc: '平台运行概览', path: '/', layer: 'kernel', icon: <DashboardOutlined /> },
  {
    name: '身份与权限',
    desc: '用户 / 角色 / 权限集',
    path: '/iam',
    layer: 'kernel',
    icon: <SafetyCertificateOutlined />,
  },
  {
    name: '业务建模',
    desc: '实体 / 字段 / 视图',
    path: '/metadata',
    layer: 'kernel',
    icon: <DatabaseOutlined />,
  },
  {
    name: '主数据管理',
    desc: '主数据域与同步',
    path: '/masterdata',
    layer: 'kernel',
    icon: <TeamOutlined />,
  },
  {
    name: '集成管理',
    desc: '网关 / 流程编排',
    path: '/integration',
    layer: 'kernel',
    icon: <LinkOutlined />,
  },
  { name: '系统管理', desc: '配置 / 审计 / 日志', path: '/system', layer: 'kernel', icon: <SettingOutlined /> },
  {
    name: '扩展管理',
    desc: '插件与开放能力',
    path: '/extension',
    layer: 'kernel',
    icon: <BranchesOutlined />,
  },
  {
    name: '代码生成',
    desc: '脚手架与模板',
    path: '/generator',
    layer: 'kernel',
    icon: <CodeOutlined />,
  },
  {
    name: '智能理赔',
    desc: '案件 / 审核 / 理算',
    path: '/sclaim/claim',
    layer: 'business',
    icon: <ApartmentOutlined />,
  },
  {
    name: '采购协同',
    desc: '目录 / 订单 / 供应商',
    path: '/procurement',
    layer: 'business',
    icon: <ShoppingOutlined />,
  },
  {
    name: '交易管理',
    desc: '订单 / 支付 / 库存',
    path: '/commerce',
    layer: 'business',
    icon: <DeploymentUnitOutlined />,
  },
];

/**
 * 当前 pathname 命中的所属应用（最长前缀优先）。
 *
 * 必须按**前缀**而非精确匹配：claim 域下发的菜单 path 是 `/sclaim/claim/pre-exam`
 * 这类完整叶子路径，精确比 `/sclaim/claim` 会把整个理赔域判成"不属于任何应用"。
 * `/` 是首页，只接受精确匹配，否则它会成为所有路径的"最长前缀"兜底。
 */
export function resolveCurrentApp(currentPath: string): LauncherApp | null {
  let best: LauncherApp | null = null;
  for (const app of LAUNCHER_APPS) {
    const hit =
      app.path === '/'
        ? currentPath === '/'
        : currentPath === app.path || currentPath.startsWith(`${app.path}/`);
    if (!hit) continue;
    if (!best || app.path.length > best.path.length) best = app;
  }
  return best;
}

/**
 * 某应用是否对当前用户可见。
 *
 * 两种下发形态都要兼容：`/iam` + `hash=/organizations` 的分离形态，
 * 与 `/sclaim/claim/pre-exam` 的完整叶子形态。只看前缀会把后者误判为无权限。
 */
export function hasAppAccess(availablePaths: Set<string>, target: string): boolean {
  for (const p of availablePaths) {
    if (p === target || p.startsWith(`${target}/`) || p.startsWith(`${target}#`)) return true;
  }
  return false;
}

export interface LauncherPanelProps {
  availablePaths: Set<string>;
  currentPath: string;
  onNavigate: (path: string) => void;
  /** 选中磁贴后回调（供外层 Popover 收起）。 */
  onPicked?: () => void;
}

/** 启动器浮层内容。顶栏九宫格与侧栏「当前应用」共用同一份，避免两处磁贴清单漂移。 */
export function LauncherPanel({
  availablePaths,
  currentPath,
  onNavigate,
  onPicked,
}: LauncherPanelProps): JSX.Element {
  const groups = useMemo(() => {
    // Agent 协作台是平台内置入口，不受业务菜单授权限制
    const visible = LAUNCHER_APPS.filter(
      (app) => app.layer === 'agent' || hasAppAccess(availablePaths, app.path),
    );
    return (['agent', 'kernel', 'business'] as AppLayer[])
      .map((layer) => ({ layer, apps: visible.filter((app) => app.layer === layer) }))
      .filter((group) => group.apps.length > 0);
  }, [availablePaths]);

  return (
    <div className="app-launcher" role="dialog" aria-label="应用启动器">
      {groups.map((group) => (
        <section key={group.layer} className="al-group">
          <div className="al-group-head">
            <span className={`al-layer al-layer-${group.layer}`}>{LAYER_LABEL[group.layer]}</span>
            <span className="al-count">{group.apps.length}</span>
          </div>
          <div className="al-grid">
            {group.apps.map((app) => {
              const active =
                currentPath === app.path ||
                (app.path !== '/' && currentPath.startsWith(`${app.path}/`));
              return (
                <button
                  key={app.path}
                  type="button"
                  className={`al-tile${active ? ' on' : ''}`}
                  onClick={() => {
                    onNavigate(app.path);
                    onPicked?.();
                  }}
                  aria-current={active ? 'page' : undefined}
                >
                  <span className="al-ico">{app.icon}</span>
                  <span className="al-name">{app.name}</span>
                  <span className="al-desc">{app.desc}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export interface AppLauncherProps {
  /** 当前租户 + 角色可见的 pathname 集合（与菜单同源，服务端已过滤） */
  availablePaths: Set<string>;
  currentPath: string;
  onNavigate: (path: string) => void;
}

export default function AppLauncher({
  availablePaths,
  currentPath,
  onNavigate,
}: AppLauncherProps): JSX.Element {
  // 受控：点击磁贴跳转后必须主动收起，否则浮层会盖住目标页面
  const [open, setOpen] = useState(false);

  return (
    <Popover
      content={
        <LauncherPanel
          availablePaths={availablePaths}
          currentPath={currentPath}
          onNavigate={onNavigate}
          onPicked={() => setOpen(false)}
        />
      }
      trigger="click"
      placement="bottomRight"
      arrow={{ pointAtCenter: true }}
      overlayClassName="app-launcher-pop"
      open={open}
      onOpenChange={setOpen}
    >
      <button type="button" className="header-button al-trigger" aria-label="打开应用启动器">
        <AppstoreOutlined style={{ fontSize: 15 }} />
      </button>
    </Popover>
  );
}
