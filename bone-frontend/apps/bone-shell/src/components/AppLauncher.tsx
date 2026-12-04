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

type Layer = 'agent' | 'kernel' | 'business';

interface LauncherApp {
  name: string;
  desc: string;
  path: string;
  layer: Layer;
  icon: JSX.Element;
}

const LAYER_LABEL: Record<Layer, string> = {
  agent: 'AI Agent',
  kernel: '平台内核',
  business: '业务应用',
};

const LAUNCHER_APPS: LauncherApp[] = [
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

  const groups = useMemo(() => {
    // ⚠ 必须用**前缀**匹配，不能精确匹配：
    //   claim 域下发的 path 是 `/sclaim/claim/pre-exam` 这类完整叶子路径（无 hash），
    //   只用 `/sclaim/claim` 精确比会把整个理赔域判成「无权限」而静默隐藏。
    //   其余域是 `path` + `hash` 分离形态（`/iam` + `/organizations`），两种都要兼容。
    const paths = Array.from(availablePaths);
    const hasAccess = (target: string) =>
      paths.some((p) => p === target || p.startsWith(`${target}/`) || p.startsWith(`${target}#`));

    // Agent 协作台是平台内置入口，不受业务菜单授权限制
    const visible = LAUNCHER_APPS.filter((app) => app.layer === 'agent' || hasAccess(app.path));
    return (['agent', 'kernel', 'business'] as Layer[])
      .map((layer) => ({ layer, apps: visible.filter((app) => app.layer === layer) }))
      .filter((group) => group.apps.length > 0);
  }, [availablePaths]);

  const content = (
    <div className="app-launcher" role="dialog" aria-label="应用启动器">
      {groups.map((group) => (
        <section key={group.layer} className="al-group">
          <div className="al-group-head">
            <span className={`al-layer al-layer-${group.layer}`}>{LAYER_LABEL[group.layer]}</span>
            <span className="al-count">{group.apps.length}</span>
          </div>
          <div className="al-grid">
            {group.apps.map((app) => {
              const active = currentPath === app.path || (app.path !== '/' && currentPath.startsWith(`${app.path}/`));
              return (
                <button
                  key={app.path}
                  type="button"
                  className={`al-tile${active ? ' on' : ''}`}
                  onClick={() => {
                    onNavigate(app.path);
                    setOpen(false);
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

  return (
    <Popover
      content={content}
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
