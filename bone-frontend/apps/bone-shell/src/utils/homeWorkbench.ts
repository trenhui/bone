/**
 * 角色化工作台首页的数据模型（Workday / Oracle / SAP Fiori 共识）。
 *
 * 业界做法（为什么这样设计）：
 * - Workday / Oracle Fusion 首页 = 我的常用（Pinned）+ 最近（Recent）+ 应用磁贴（App Tiles），
 *   「导航承载我正在做什么，不承载系统里有什么」。应用是按角色聚合的磁贴，不是一长串菜单。
 * - Salesforce Lightning / SAP Fiori Spaces 把磁贴分成「我的工作」与「平台工具」两区：
 *   业务岗一屏看到自己常用的几个应用，管理员才看到平台内核。
 *
 * 本模块只做**纯数据归纳**，不渲染：
 * - 应用清单来自菜单树（buildLauncherApps），与侧栏/启动器同一份真源——用户看到的应用与能点的应用一致；
 * - 平台内核（L0/L1）与业务应用（L2/L3）分区，避免 4 组 44 项混在一起要滚动；
 * - 置顶/最近来自 navPreferences（同一份 localStorage），首页与侧栏共享。
 */
import type { ShellMenuItem } from '../shellContext';
import { type AppLayer, type LauncherApp, LAYER_LABEL, buildLauncherApps } from '../components/AppLauncher';

export interface WorkbenchAppTile {
  id: string;
  name: string;
  desc: string;
  path: string;
  layer: AppLayer;
  icon: LauncherApp['icon'];
}

export type LayerKey = AppLayer;

/** 为磁贴补充分组标签（展示用）。 */
export function workbenchGroupLabel(layer: LayerKey): string {
  return LAYER_LABEL[layer];
}

/**
 * 从用户菜单树归纳工作台磁贴，按「Agent / 业务应用 / 平台内核」分组。
 *
 * 与 AppLauncher.buildLauncherApps 同源：同一棵菜单、同一条入口路径规则。
 * 分组顺序固定为业务在前（高频）、平台在后（管理员才常用），与侧栏「三层一区」一致。
 */
export function buildWorkbenchGroups(menuConfig: readonly ShellMenuItem[] | null | undefined): {
  layer: LayerKey;
  label: string;
  tiles: WorkbenchAppTile[];
}[] {
  if (!menuConfig || menuConfig.length === 0) return [];
  const apps = buildLauncherApps([...menuConfig]);
  const order: LayerKey[] = ['business', 'kernel', 'agent'];
  return order
    .map((layer) => ({
      layer,
      label: LAYER_LABEL[layer],
      tiles: apps
        .filter((app) => app.layer === layer)
        .map((app) => ({
          id: app.id,
          name: app.name,
          desc: app.desc,
          path: app.path,
          layer: app.layer,
          icon: app.icon,
        })),
    }))
    .filter((group) => group.tiles.length > 0);
}

/** 磁贴总数（探针/诊断用：一屏可见目标 ≤ 12；超出说明应用太多需分组而非继续平铺）。 */
export function countWorkbenchTiles(menuConfig: readonly ShellMenuItem[] | null | undefined): number {
  return buildWorkbenchGroups(menuConfig).reduce((n, g) => n + g.tiles.length, 0);
}
