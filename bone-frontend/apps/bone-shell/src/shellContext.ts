import { createContext, type ReactNode } from 'react';
import type { Theme } from '@bone/ui';

export const ThemeContext = createContext({
  theme: 'system' as Theme,
  resolvedTheme: 'light' as 'light' | 'dark',
  toggleTheme: () => {},
});

export const LayoutContext = createContext({
  layoutMode: 'side' as 'side' | 'top' | 'mix',
  toggleLayoutMode: () => {},
});

/**
 * Shell 前端菜单树节点。
 *
 * **可见性的唯一真源是 IAM**：`GET /api/v1/iam/menus/current` 已按「租户 + 当前角色权限码」
 * 双重过滤后才下发，前端不再自决谁能看什么（2026-10-08 改造）。
 * 此前 `enabled` 是一个纯本地开关，任何用户登录后都看到同一份全量菜单。
 */
export interface ShellMenuItem {
  /** 后端菜单 id（字符串化的雪花 ID）——用后端主键，前端不再自造语义 key。 */
  key: string;
  label: string;
  icon: ReactNode;
  /** 微前端路由 pathname（如 `/iam`）。 */
  path?: string;
  /** 微应用内 hash 路由（如 `/accounts`）。 */
  hash?: string;
  /** 后端绑定的权限码；仅用于兜底与诊断，过滤已在服务端完成。 */
  permission?: string;
  /** 后端节点类型 0-目录 1-菜单 2-按钮。 */
  type?: number;
  /**
   * 归属域（十三值之一：iam/system/metadata/...）。
   *
   * 只用于**展示分组**（应用启动器的磁贴归属），<b>不用于判断路由前缀</b>：费用报销的 path 落在
   * `/metadata#/entities/...` 但归属是 expense，用 appId 拼前缀会让磁贴指向不存在的路由。
   */
  appId?: string | null;
  /** 归属层级 L0/L1/L2/L3；决定能否个性化，也用于侧栏层级标识。 */
  layer?: string | null;
  /** 岗位工作区：侧栏按它分组。为空表示未归属，归入「未分组」但**不得丢弃**。 */
  workspace?: string | null;
  /** 语义导航对象 / 动作（C2 Intent 契约），随菜单下发，供命令面板与跳转解析使用。 */
  intentObject?: string | null;
  intentAction?: string | null;
  /** 是否允许用户个性化（隐藏/置顶）：由 layer 推导，后端算好下发，前端不再自己判。 */
  personalizable?: boolean;
  children?: ShellMenuItem[];
}

/** 菜单/权限刷新事件：Shell 重新拉取后广播，微应用据此重渲染按钮。 */
export const MENU_REFRESH_EVENT = 'bone:menu:refresh';
