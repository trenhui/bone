import type { MenuProps } from 'antd';
import type { ReactNode } from 'react';
import type { ShellMenuItem } from '../shellContext';

/**
 * 菜单树 → antd Menu items / 可导航叶子清单 / 关键字过滤。
 *
 * <p>为什么单独抽一层：同一棵树要被三处消费——侧栏（可过滤、可高亮）、
 * 顶部横向菜单（`layoutMode === 'top'`）、以及置顶 / 最近（只需要叶子快照）。
 * 三处各写一遍递归，必然在「分组」这类细节上漂移，所以只留一份真源。
 */

/** 未归属工作区的兜底分组名。**不得**因为缺归属而丢弃节点。 */
export const UNGROUPED_WORKSPACE = '未分组';

/** 平台管理（Setup）的落点。与 SAP `Administration` / Salesforce `Setup` 同位。 */
export const ADMIN_CONSOLE_PATH = '/admin';

/**
 * 菜单叶子 → 可直接交给 `navigate()` / `<Link to>` 的完整 URL。
 *
 * <p>后端 `iam_menu.path` 在 `App.tsx` 的 `parseMenuPath` 里被拆成两段：HashRouter 微应用
 * （iam/system/metadata/...）得到 `path=/iam` + `hash=/accounts`；BrowserRouter 的 SynapClaim
 * 得到整段 `path=/sclaim/claim/pre-exam`、无 hash。任何只取 `leaf.path` 的调用点都会把
 * 50 个平台页都指向 `/iam` 这种应用根，或者直接渲染出重复短路径——平台管理聚合页踩过。
 *
 * <p>因此**所有从菜单构造导航目标的地方都走这里**，不再各处写 `path + '#' + hash`。
 * hash 容忍带前导 `#` / 缺前导 `/` 的历史数据；空 hash 不产出尾随 `#`（BrowserRouter 的
 * 路径末尾加 `#` 会改变 URL 规范形，也让偏好快照的 key 漂移）。
 */
export function menuTarget(node: { path?: string | null; hash?: string | null }): string {
  const path = (node.path ?? '').trim();
  if (!path) return '';
  const raw = (node.hash ?? '').trim().replace(/^#/, '');
  if (!raw) return path;
  const hash = raw.startsWith('/') ? raw : `/${raw}`;
  return `${path}#${hash}`;
}

/**
 * 平台域：管理员与实施人员的工作区，**不进入业务导航**。
 *
 * <p>判定用 workspace（岗位工作区）而不是 appId：一个平台域可能横跨多个 appId
 * （平台治理 = iam + system，数据治理 = masterdata + metadata），按 appId 拆会把
 * 「平台治理」这一组劈成两半，反而更碎。
 *
 * <p>**这张表是业务分类，不是权限**：能不能看仍由 IAM 下发的菜单决定。这里只回答
 * 「放在哪」——持有平台域权限的业务岗（例如被临时授予主数据查看）看到的菜单会出现在
 * 平台管理里，而不是混进他手臂边的业务分组。
 */
export const PLATFORM_WORKSPACES = ['平台治理', '数据治理', '平台能力', '研发工具'] as const;

export function isPlatformWorkspace(workspace?: string | null): boolean {
  const key = (workspace ?? '').trim();
  return (PLATFORM_WORKSPACES as readonly string[]).includes(key);
}

/**
 * 把一级菜单拆成「平台域 / 业务域」两棵树。
 *
 * <p>只看**一级节点**的 workspace：workspace 只在一级声明，子节点继承父级的归属，
 * 递归下去既无收益也会在脏数据（子节点 workspace 与父级不一致）时把一组劈开。
 *
 * <p>未归属（workspace 为空）归业务侧：历史数据在业务域居多，且业务侧缺一条的代价
 * （用户找不到入口）远大于平台侧多一条。
 */
export function splitByPlatform(items: ShellMenuItem[]): {
  platform: ShellMenuItem[];
  business: ShellMenuItem[];
} {
  const platform: ShellMenuItem[] = [];
  const business: ShellMenuItem[] = [];
  for (const item of items) {
    if (isPlatformWorkspace(item.workspace)) platform.push(item);
    else business.push(item);
  }
  return { platform, business };
}

/**
 * 剪枝到单个归属域（appId），用于「侧栏只显示当前应用」。
 *
 * <p>不能只筛叶子就完事：目录节点（`type=0`）的 `appId` 可能为空或与子项不同，
 * 而它是子项在树上的唯一挂载点。规则是**子树里只要还有该应用的叶子，目录就保留**——
 * 反过来按目录自身的 appId 筛，会让「业务建模 → 实体管理」这类整目录消失。
 *
 * <p>`appId` 为空时原样返回：调用方拿不到归属时，宁可展示全部也不能把侧栏清空。
 */
export function filterByApp(items: ShellMenuItem[], appId?: string | null): ShellMenuItem[] {
  const target = (appId ?? '').trim();
  if (!target) return items;

  const walk = (nodes: ShellMenuItem[]): ShellMenuItem[] => {
    const out: ShellMenuItem[] = [];
    for (const node of nodes) {
      if (node.children?.length) {
        const kept = walk(node.children);
        if (kept.length > 0) out.push({ ...node, children: kept });
        continue;
      }
      if ((node.appId ?? '').trim() === target) out.push(node);
    }
    return out;
  };
  return walk(items);
}

export interface WorkspaceGroup {
  /** 分组标题 = 岗位工作区名（或「未分组」）。 */
  title: string;
  /** 组内最浅的归属层级，用于在标题旁显示 L0–L3 标识；混合层级取最浅。 */
  layer: string | null;
  /** 已应用「单一目录省略」规则后的组内节点。 */
  items: ShellMenuItem[];
}

const LAYER_DEPTH: Record<string, number> = { L0: 0, L1: 1, L2: 2, L3: 3 };

/** 取两个层级里更浅的那个（L0 最浅）；未知层级不参与竞争，避免脏值把标识带偏。 */
function shallower(a: string | null, b: string | null | undefined): string | null {
  const bn = b ?? null;
  if (!a) return bn && LAYER_DEPTH[bn] !== undefined ? bn : null;
  if (!bn || LAYER_DEPTH[bn] === undefined) return a;
  return (LAYER_DEPTH[bn] ?? 0) < (LAYER_DEPTH[a] ?? 0) ? bn : a;
}

/**
 * 按 `workspace` 把一级节点分组（SAP Fiori Space 语义）。
 *
 * <p><b>为什么用常驻分组标题而不是折叠 SubMenu</b>：NN/g 隐藏导航实测显示隐藏后使用率
 * 48–50% → 27%、任务时间至少 +39%。antd 的 `type: 'group'` 是常驻可见的 MenuItemGroup，
 * 子项仍以 `.ant-menu-item` 直接渲染、默认全部可见可点，不改名称/顺序/图标/权限码。
 *
 * <p><b>单一目录省略</b>：某个工作区下只有一个目录时，直接铺开它的子项 ——
 * 否则会出现「一个分组里孤零零套一个分组」的双层壳。理赔域正是这种形态：
 * 理赔运营 → 4 个业务段（作业/查询/配置/治理）。
 *
 * <p><b>缺 workspace 不丢弃</b>：归入「未分组」并保持可点。历史数据与迁移窗口内会出现空值，
 * 静默丢弃会让「后端有、侧栏没有」这类故障无法归因。
 *
 * <p>组顺序 = 数据中出现顺序（后端已按 order_no 排好），不在这里重排：分组只加标题，不改顺序。
 */
export function groupByWorkspace(items: ShellMenuItem[]): WorkspaceGroup[] {
  const buckets = new Map<string, ShellMenuItem[]>();
  const order: string[] = [];
  for (const item of items) {
    const key = (item.workspace ?? '').trim() || UNGROUPED_WORKSPACE;
    if (!buckets.has(key)) {
      buckets.set(key, []);
      order.push(key);
    }
    buckets.get(key)!.push(item);
  }
  return order.map((title) => {
    const list = buckets.get(title)!;
    const onlyDir = list.length === 1 && list[0].children?.length ? list[0] : null;
    const effective = onlyDir ? onlyDir.children! : list;
    const layer = effective.reduce<string | null>((acc, n) => shallower(acc, n.layer), null);
    return { title, layer, items: effective };
  });
}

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
 * 一级按 `workspace` 分成常驻分组标题（`type: 'group'`），组内保留原来的目录/菜单层级。
 * 分组规则见 {@link groupByWorkspace}。
 */
export function buildMenuItems(
  items: ShellMenuItem[],
  opts: BuildMenuOptions = {}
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

  const renderNodes = (nodes: ShellMenuItem[]): NonNullable<MenuProps['items']> =>
    nodes.map((item) => {
      if (item.children && item.children.length > 0) {
        return {
          key: item.key,
          icon: item.icon,
          label: labelOf(item.label),
          children: renderNodes(item.children),
          popupClassName: 'shell-menu-popup',
        };
      }
      return {
        key: item.key,
        icon: item.icon,
        label: leafLabelOf(item),
      };
    });

  return groupByWorkspace(items).map((group) => ({
    key: `ws-${group.title}`,
    type: 'group' as const,
    label: (
      <span className="sn-ws-title">
        <span className="sn-ws-name">{labelOf(group.title)}</span>
        {group.layer ? <span className="sn-ws-layer">{group.layer}</span> : null}
      </span>
    ),
    children: renderNodes(group.items),
  }));
}

/** 可导航叶子（置顶 / 最近 / 计数用）。只收有 `path` 的节点，目录与按钮权限点不进。 */
export interface NavLeaf {
  key: string;
  label: string;
  path: string;
  hash?: string;
  icon: ReactNode;
  /**
   * 是否允许用户个性化（隐藏 / 置顶）。
   *
   * 由后端按归属层级推导后下发（L2/L3 可个性化，L0/L1 平台内核不可）。
   * 前端只读不判：推导规则在 `MenuClassification#personalizable`，两处各写一遍必然漂移。
   */
  personalizable: boolean;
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
        // 缺省视为可个性化：历史数据没有该字段时，剥夺用户置顶能力是更坏的失败方向
        personalizable: node.personalizable !== false,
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
