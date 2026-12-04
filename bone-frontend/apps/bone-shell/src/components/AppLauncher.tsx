import { useMemo, useState } from 'react';
import { Popover } from 'antd';
import {
  ApartmentOutlined,
  AppstoreOutlined,
  BranchesOutlined,
  CloudServerOutlined,
  CodeOutlined,
  DatabaseOutlined,
  DeploymentUnitOutlined,
  LinkOutlined,
  MenuOutlined,
  ReconciliationOutlined,
  RobotOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  ShoppingOutlined,
  TeamOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import type { ShellMenuItem } from '../shellContext';
import './app-launcher.css';

/**
 * 九宫格应用启动器（App Launcher）
 *
 * 业界对标：Salesforce App Launcher / SAP Fiori Spaces。
 *
 * <h3>磁贴清单从哪来（2026-12-04 改造）</h3>
 * 改造前是一份手写的 `LAUNCHER_APPS`（12 个磁贴，含 path / 名称 / 描述 / 图标）。三个问题：
 * 后端新增一个归属域，磁贴不会自己长出来；同一个应用在菜单里叫 A、在磁贴里叫 B；
 * 授权靠 `hasAppAccess` 再判一次前缀，判错了就是「磁贴可见、点进去 403」。
 *
 * 现在磁贴**从当前用户自己的菜单树归纳**：按菜单节点的 `appId` 分组，取组内第一个可导航叶子
 * 作为入口。于是「有没有这个磁贴」与「点进去有没有页面」由同一份数据回答，不可能互相矛盾；
 * 剩下的展示名 / 描述 / 图标属于前端展示元数据（要本地化、要绑定图标组件），留在这里。
 *
 * 唯一内置项是「Agent 协作台」：它不是业务应用，而是调用平台工具的编排面，不走 IAM 菜单树。
 */

export type AppLayer = 'agent' | 'kernel' | 'business';

export interface LauncherApp {
  /** 归属域 appId；内置项用 `agent-studio`。 */
  id: string;
  name: string;
  desc: string;
  /** 磁贴点击后的落点 = 该归属域第一个可导航节点（树序）。 */
  path: string;
  /**
   * 判断「当前页面属于谁」的前缀。
   *
   * <p>不能直接复用 {@link path} 做前缀匹配：归属域的入口往往是**深层叶子**——
   * 理赔域入口是 `/sclaim/claim/pre-exam`，拿它当前缀，兄弟页 `/sclaim/claim/submit`
   * 就匹配不上，侧栏上下文头会退化成「平台控制台」。这里取该域所有路径的**共同父目录**。
   */
  matchPrefix: string;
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

/** Agent 协作台：平台内置入口，不受业务菜单授权限制。 */
export const AGENT_LAUNCHER_APP: LauncherApp = {
  id: 'agent-studio',
  name: 'Agent 协作台',
  desc: '事件流 · 写操作闸门',
  path: '/agent-studio/studio',
  matchPrefix: '/agent-studio',
  layer: 'agent',
  icon: <ThunderboltOutlined />,
};

/**
 * 归属域的展示元数据（名称 / 描述 / 图标）。
 *
 * **只放展示层信息**：哪个磁贴出现由后端菜单的 `appId` 决定，这里不允许出现「多了就加一条」之外的
 * 逻辑。缺条目时按 appId 原样显示并给通用图标 —— 宁可显示得丑，也不能让应用在启动器里消失。
 */
const APP_META: Record<string, { name: string; desc: string; icon: JSX.Element }> = {
  iam: { name: '身份与权限', desc: '用户 / 角色 / 权限集', icon: <SafetyCertificateOutlined /> },
  system: { name: '系统管理', desc: '配置 / 审计 / 日志', icon: <SettingOutlined /> },
  metadata: { name: '业务建模', desc: '实体 / 字段 / 视图', icon: <DatabaseOutlined /> },
  masterdata: { name: '主数据管理', desc: '主数据域与同步', icon: <TeamOutlined /> },
  integration: { name: '集成管理', desc: '网关 / 流程编排', icon: <LinkOutlined /> },
  extension: { name: '扩展管理', desc: '插件与开放能力', icon: <BranchesOutlined /> },
  generator: { name: '代码生成', desc: '脚手架与模板', icon: <CodeOutlined /> },
  ai: { name: 'AI 能力', desc: '模型 / 智能体 / 评测', icon: <RobotOutlined /> },
  claim: { name: '智能理赔', desc: '案件 / 审核 / 理算', icon: <ApartmentOutlined /> },
  procure: { name: '采购协同', desc: '目录 / 订单 / 供应商', icon: <ShoppingOutlined /> },
  commerce: { name: '交易管理', desc: '订单 / 支付 / 库存', icon: <DeploymentUnitOutlined /> },
  expense: { name: '费用报销', desc: '报销单 / 费用类别', icon: <ReconciliationOutlined /> },
  infra: { name: '基础设施', desc: '部署 / 监控 / 运维', icon: <CloudServerOutlined /> },
};

/** L0/L1 是平台内核，L2/L3 是业务应用；缺层级按业务应用处理（与可个性化推导同源）。 */
function layerOf(menuLayer?: string | null): AppLayer {
  return menuLayer === 'L0' || menuLayer === 'L1' ? 'kernel' : 'business';
}

/** 取路径的父目录（`/a/b/c` → `/a/b`；`/a` → `/`）。 */
function parentDir(p: string): string {
  const cut = p.lastIndexOf('/');
  return cut > 0 ? p.slice(0, cut) : '/';
}

/**
 * 一组路径的**共同父目录**，用作「当前页属于哪个应用」的匹配前缀。
 *
 * <p>只看父目录而不是完整路径：同一归属域的兄弟页必然共享父目录，而完整路径的共同前缀
 * 往往正好等于其中最深的一个叶子，把它当前缀等于只能命中它自己。
 *
 * <p>共同父目录退化成根（`/`）时回退到最浅的那个完整路径——根前缀会匹配所有页面，
 * 变成「永远命中第一个应用」。
 */
function matchPrefixOf(paths: string[]): string {
  if (paths.length === 0) return '';
  const parents = paths.map((p) => parentDir(p).split('/').filter(Boolean));
  const first = parents[0];
  let n = 0;
  while (n < first.length && parents.every((segs) => segs[n] === first[n])) n += 1;
  if (n === 0) return paths[0];
  return `/${first.slice(0, n).join('/')}`;
}

/**
 * 从用户自己的菜单树归纳出启动器磁贴。
 *
 * 顺序 = 应用在菜单里首次出现的顺序；入口 = 该应用第一个有 path 的节点（树序）。
 * 只有 `appId` 缺失的历史节点会被跳过 —— 它们没有归属，硬塞一个磁贴反而指错地方。
 *
 * <p><b>`/`（首页仪表盘）不参与归属计算</b>：它挂在某个归属域下只是为了有一行台账，
 * 但它既不是那个应用的入口页（点「身份与权限」磁贴不该回到首页），也不共享那个应用的
 * 路径前缀（会让该域的 matchPrefix 退化成根，抢走所有页面）。
 */
export function buildLauncherApps(items: ShellMenuItem[]): LauncherApp[] {
  const buckets = new Map<string, { path: string; layer: AppLayer; paths: string[] }>();
  const walk = (nodes: ShellMenuItem[]) => {
    for (const node of nodes) {
      const appId = (node.appId ?? '').trim();
      if (appId && node.path) {
        const own = node.path !== '/';
        const bucket = buckets.get(appId);
        if (!bucket) {
          // 先到先得：入口优先非首页，但只有首页时仍以它兜底（不能让应用凭空消失）
          buckets.set(appId, { path: node.path, layer: layerOf(node.layer), paths: own ? [node.path] : [] });
        } else {
          if (own) bucket.paths.push(node.path);
          if (bucket.path === '/' && own) bucket.path = node.path;
        }
      }
      if (node.children?.length) walk(node.children);
    }
  };
  walk(items);

  return [...buckets.entries()].map(([appId, meta]) => {
    const presentation = APP_META[appId];
    return {
      id: appId,
      name: presentation?.name ?? appId,
      desc: presentation?.desc ?? '归属域',
      path: meta.path,
      matchPrefix: matchPrefixOf(meta.paths.length > 0 ? meta.paths : [meta.path]),
      layer: meta.layer,
      icon: presentation?.icon ?? <MenuOutlined />,
    };
  });
}

/**
 * 当前 pathname 命中的所属应用（最长前缀优先）。
 *
 * 用 {@link LauncherApp.matchPrefix} 而不是 `path`：入口是深层叶子，拿它当前缀
 * 会让同一应用的兄弟页全部匹配失败（理赔 `/sclaim/claim/submit` 之于入口
 * `/sclaim/claim/pre-exam`）。`/` 是首页，只接受精确匹配，否则它会成为所有路径的兜底。
 */
export function resolveCurrentApp(apps: LauncherApp[], currentPath: string): LauncherApp | null {
  let best: LauncherApp | null = null;
  for (const app of apps) {
    const prefix = app.matchPrefix || app.path;
    const hit =
      prefix === '/'
        ? currentPath === '/'
        : currentPath === prefix || currentPath.startsWith(`${prefix}/`);
    if (!hit) continue;
    if (!best || prefix.length > (best.matchPrefix || best.path).length) best = app;
  }
  return best;
}

export interface LauncherPanelProps {
  /** 当前用户可见的应用（由菜单树归纳，已按授权过滤） */
  apps: LauncherApp[];
  currentPath: string;
  onNavigate: (path: string) => void;
  /** 选中磁贴后回调（供外层 Popover 收起）。 */
  onPicked?: () => void;
}

/** 启动器浮层内容。顶栏九宫格与侧栏「当前应用」共用同一份，避免两处磁贴清单漂移。 */
export function LauncherPanel({
  apps,
  currentPath,
  onNavigate,
  onPicked,
}: LauncherPanelProps): JSX.Element {
  const groups = useMemo(
    () =>
      (['agent', 'kernel', 'business'] as AppLayer[])
        .map((layer) => ({ layer, apps: apps.filter((app) => app.layer === layer) }))
        .filter((group) => group.apps.length > 0),
    [apps],
  );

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
                currentPath === app.matchPrefix ||
                (app.matchPrefix !== '/' && currentPath.startsWith(`${app.matchPrefix}/`));
              return (
                <button
                  key={app.id}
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
  /** 当前用户可见的应用（`buildLauncherApps(menuConfig)` 的结果） */
  apps: LauncherApp[];
  currentPath: string;
  onNavigate: (path: string) => void;
}

export default function AppLauncher({
  apps,
  currentPath,
  onNavigate,
}: AppLauncherProps): JSX.Element {
  // 受控：点击磁贴跳转后必须主动收起，否则浮层会盖住目标页面
  const [open, setOpen] = useState(false);

  return (
    <Popover
      content={
        <LauncherPanel
          apps={apps}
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
