import type { MenuProps } from 'antd';
import type { ReactNode } from 'react';
import type { ShellMenuItem } from '../shellContext';
import { groupClaimMenuItems, isClaimMenuLeaf } from './claimMenuGroups';

/**
 * 菜单树 → antd Menu items / 可导航叶子清单 / 关键字过滤。
 *
 * <p>为什么单独抽一层：同一棵树要被三处消费——侧栏（可过滤、可高亮）、
 * 顶部横向菜单（`layoutMode === 'top'`）、以及置顶 / 最近（只需要叶子快照）。
 * 三处各写一遍递归，必然在「理赔四空间分组」这类细节上漂移，所以只留一份真源。
 */

/** 把命中的片段包成 `<mark>`；未命中或关键字为空时原样返回字符串（保持 antd 的纯文本快速路径）。 */
export function markMatch(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="sn-hl">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export interface BuildMenuOptions {
  /** 过滤关键字：只用于给 label 加高亮，不改变结构（结构由 filterMenuTree 负责）。 */
  query?: string;
  /**
   * 叶子行尾的附加操作（侧栏用它挂"置顶"图钉）。
   *
   * 通过构建期注入而不是渲染后遍历改写 items：antd 的 items 类型是联合体，
   * 事后改写必须靠类型断言，一旦 antd 升级就会静默错位。
   */
  renderLeafExtra?: (item: ShellMenuItem) => ReactNode;
}

/**
 * 将 ShellMenuItem[] 转换为 antd Menu items。
 *
 * 智能理赔域额外加「作业 / 查询 / 配置 / 治理」**常驻可见**的分组标题：
 * 用 antd `type: 'group'`（MenuItemGroup）而不是折叠 SubMenu —— 子项仍以
 * `.ant-menu-item` 直接渲染、默认全部可见可点，不改名称 / 顺序 / 图标 / 权限码 / hash。
 * 未知 hash 落「未分组」，绝不会因为归类失败丢菜单。依据 NN/g 隐藏导航实测（隐藏后
 * 使用率 48–50% → 27%、任务时间 +39%）与单导航探针「菜单项可见 + 逐个点击」判据。
 */
export function buildMenuItems(
  items: ShellMenuItem[],
  opts: BuildMenuOptions = {},
): NonNullable<MenuProps['items']> {
  const { query = '', renderLeafExtra } = opts;
  const labelOf = (text: string) => markMatch(text, query);
  const leafLabelOf = (item: ShellMenuItem): ReactNode => {
    const text = labelOf(item.label);
    if (!renderLeafExtra) return text;
    return (
      <span className="sn-label-row">
        <span className="sn-label-text">{text}</span>
        {renderLeafExtra(item)}
      </span>
    );
  };

  return items.map((item) => {
    if (item.children && item.children.length > 0) {
      const renderedChildren = buildMenuItems(item.children, opts);
      // 命中「理赔域可导航叶子」的，按四空间分组；其余（submenu / 非理赔域）保持原样。
      // 关键：绝不因为某个子节点是 submenu 就把整组分组丢掉（fail-safe 而非 fail-open）；
      // 与「未知 hash 落未分组、绝不因归类失败丢菜单」的承诺一致。
      // 同一谓词严格划分两类子节点，避免叶子既被分组又被原样渲染导致重复。
      const isClaimLeaf = (child: ShellMenuItem): boolean =>
        !child.children?.length && isClaimMenuLeaf(child);
      const leafEntries = item.children
        .map((child, i) => ({ child, i }))
        .filter(({ child }) => isClaimLeaf(child));
      const otherChildren = item.children
        .map((child, i) => ({ child, i }))
        .filter(({ child }) => !isClaimLeaf(child))
        .map(({ i }) => renderedChildren[i]);
      if (leafEntries.length === 0) {
        return {
          key: item.key,
          icon: item.icon,
          label: labelOf(item.label),
          children: renderedChildren,
          popupClassName: 'shell-menu-popup',
        };
      }
      const children = [
        ...groupClaimMenuItems(
          leafEntries.map(({ child, i }) => ({
            hash: child.hash,
            path: child.path,
            menuItem: renderedChildren[i],
          })),
        ).map((group) => ({
          type: 'group' as const,
          key: `${item.key}-group-${group.title}`,
          label: labelOf(group.title),
          children: group.items.map((entry) => entry.menuItem),
        })),
        ...otherChildren,
      ];
      return {
        key: item.key,
        icon: item.icon,
        label: labelOf(item.label),
        children,
        popupClassName: 'shell-menu-popup',
      };
    }
    return {
      key: item.key,
      icon: item.icon,
      label: leafLabelOf(item),
    };
  });
}

/** 可导航叶子（置顶 / 最近 / 计数用）。只收有 `path` 的节点，目录与按钮权限点不进。 */
export interface NavLeaf {
  key: string;
  label: string;
  path: string;
  hash?: string;
  icon: ReactNode;
}

export function flattenLeaves(items: ShellMenuItem[]): NavLeaf[] {
  const out: NavLeaf[] = [];
  const walk = (nodes: ShellMenuItem[]) => {
    for (const node of nodes) {
      if (node.children && node.children.length > 0) {
        walk(node.children);
        continue;
      }
      if (!node.path) continue;
      out.push({
        key: node.key,
        label: node.label,
        path: node.path,
        hash: node.hash,
        icon: node.icon,
      });
    }
  };
  walk(items);
  return out;
}

/**
 * 按关键字过滤菜单树（返回新树，不改原树）。
 *
 * 语义：
 *  · 自身 label 命中 → **原样保留整棵子树**（父级命中通常意味着"我想看这一组"）；
 *  · 子级命中 → 保留该父级并只带命中的分支（祖先链不能断，否则命中项无处可挂）；
 *  · 都不命中 → 丢弃。
 *
 * 与 antd 的 `filterTreeNode` 不同：这里必须保留祖先链，否则深层叶子即使命中也不会出现。
 */
export function filterMenuTree(items: ShellMenuItem[], query: string): ShellMenuItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  const hit = (text: string) => text.toLowerCase().includes(q);

  const walk = (nodes: ShellMenuItem[]): ShellMenuItem[] => {
    const out: ShellMenuItem[] = [];
    for (const node of nodes) {
      if (hit(node.label)) {
        out.push(node);
        continue;
      }
      if (!node.children?.length) continue;
      const kids = walk(node.children);
      if (kids.length > 0) out.push({ ...node, children: kids });
    }
    return out;
  };
  return walk(items);
}

/** 收集树里所有带 children 的节点 key（过滤态要让命中路径全部展开，否则用户还得逐层点开）。 */
export function collectParentKeys(items: ShellMenuItem[]): string[] {
  const keys: string[] = [];
  const walk = (nodes: ShellMenuItem[]) => {
    for (const node of nodes) {
      if (!node.children?.length) continue;
      keys.push(node.key);
      walk(node.children);
    }
  };
  walk(items);
  return keys;
}
