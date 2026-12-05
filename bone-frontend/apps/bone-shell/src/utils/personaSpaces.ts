/**
 * 角色化工作台（P3 / Fiori Spaces & Workday persona）：把用户有权看到的菜单按岗位工作区聚成卡片。
 *
 * 数据来源只有 IAM 下发的 menuConfig（已按租户 + 角色权限码过滤）——工作台不引入第二份可见性真源，
 * 也不硬编码任何应用入口。非业务用户看不到业务卡片是因为菜单里没有，不是前端藏的。
 */
import type { ShellMenuItem } from '../shellContext';
import { groupByWorkspace, isPlatformWorkspace, UNGROUPED_WORKSPACE } from './menuItems';

export interface PersonaSpace {
  workspace: string;
  layer: string | null;
  entryPath: string | null;
  leafCount: number;
}

function countLeaves(items: readonly ShellMenuItem[]): number {
  let n = 0;
  const walk = (nodes: readonly ShellMenuItem[]): void => {
    for (const node of nodes) {
      if (node.children && node.children.length) walk(node.children);
      else if (node.path) n++;
    }
  };
  walk(items);
  return n;
}

function firstLeafPath(items: readonly ShellMenuItem[]): string | null {
  for (const node of items) {
    if (node.children && node.children.length) {
      const nested = firstLeafPath(node.children);
      if (nested) return nested;
    } else if (node.path) {
      return node.hash ? `${node.path}#${node.hash}` : node.path;
    }
  }
  return null;
}

const LAYER_RANK: Record<string, number> = { L0: 0, L1: 1, L2: 2, L3: 3 };

export function buildPersonaSpaces(menuConfig: readonly ShellMenuItem[] | null | undefined): PersonaSpace[] {
  if (!menuConfig || menuConfig.length === 0) return [];
  const groups = groupByWorkspace([...menuConfig]);
  return groups
    .filter((g) => !isPlatformWorkspace(g.title) && g.title !== UNGROUPED_WORKSPACE)
    .map((g) => {
      // layer 取「该工作区一级节点」的声明值：groupByWorkspace 对单一目录会省略父级，
      // 其 layer 取自孙节点（常为空），故这里从原始一级节点补回（业务域层级由一级声明）。
      const layer = menuConfig
        .filter((n) => (n.workspace ?? '').trim() === g.title && n.layer)
        .reduce<string | null>((acc, n) => {
          const l = n.layer!;
          return acc === null || LAYER_RANK[l] < LAYER_RANK[acc] ? l : acc;
        }, null);
      return {
        workspace: g.title,
        layer: layer ?? g.layer,
        entryPath: firstLeafPath(g.items),
        leafCount: countLeaves(g.items),
      };
    })
    .filter((s) => s.entryPath !== null)
    .sort((a, b) => b.leafCount - a.leafCount || a.workspace.localeCompare(b.workspace));
}
