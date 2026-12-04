import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Menu, Popover, Tooltip } from 'antd';
import {
  CloseOutlined,
  HistoryOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  PushpinFilled,
  PushpinOutlined,
  RollbackOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import type { ShellMenuItem } from '../shellContext';
import {
  ADMIN_CONSOLE_PATH,
  buildMenuItems,
  collectParentKeys,
  filterByApp,
  filterMenuTree,
  flattenLeaves,
  splitByPlatform,
  type NavLeaf,
} from '../utils/menuItems';
import { LAYER_SHORT, LauncherPanel, resolveCurrentApp, type LauncherApp } from './AppLauncher';
import './side-nav.css';

/**
 * 侧栏导航（三层一区的第 2 层：当前应用的常驻导航）。
 *
 * <p>信息架构对标 SAP Fiori Spaces / Salesforce Lightning App：**同一时刻只呈现一个应用的菜单**，
 * 跨应用靠启动器磁贴、置顶和 ⌘K 全局搜索。改造前侧栏把租户全部菜单平铺——8 个岗位工作区、
 * 111 个导航节点，其中 58 个是只有管理员和研发才用的平台域，长到必须滚动才能看全
 * （一级项 8 > 7±2，用户只能靠"记住位置"找入口）。
 *
 * <ol>
 *  <li><b>范围收敛</b>：业务应用内 → 该应用的节点；`/admin` → 平台域；首页 → 全部业务应用。
 *      平台域不再混进业务列表，改由侧栏底部的「平台管理」物理隔离。</li>
 *  <li><b>当前应用上下文</b>：显示"我在哪个应用"，点击即切换（与九宫格同一份数据）。</li>
 *  <li><b>就地筛选</b>：`/` 聚焦，输入即在当前范围内过滤，命中路径全部自动展开并高亮。</li>
 *  <li><b>置顶 / 最近</b>：高频页面钉在顶部；最近 5 条自动记录。均持久化，且**跨应用**——
 *      这正是"侧栏只显示一个应用"之后仍然能横向跳转的原因。</li>
 * </ol>
 *
 * <p><b>不做菜单重排</b>：顺序由后端声明顺序决定，单导航探针要求"菜单顺序 = 路由声明顺序"，
 * 置顶区是用户主动产生的旁路入口，不参与主序列。
 */

const PINS_KEY = 'bone-shell:nav:pins';
const RECENT_KEY = 'bone-shell:nav:recent';
const RECENT_LIMIT = 5;

/** 持久化的最小快照：key 是后端主键（跨环境会变），path+hash 是跨环境稳定的兜底。 */
interface NavRef {
  key: string;
  path: string;
  hash?: string;
  label: string;
}

function readRefs(storageKey: string): NavRef[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is NavRef =>
        !!x &&
        typeof x === 'object' &&
        typeof (x as NavRef).key === 'string' &&
        typeof (x as NavRef).path === 'string',
    );
  } catch {
    // 隐私模式 / 配额满 / 脏数据：降级为"没有置顶"，不影响导航可用性
    return [];
  }
}

function writeRefs(storageKey: string, refs: NavRef[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(refs));
  } catch {
    /* 同上：写不进去就只在本次会话生效 */
  }
}

/**
 * 把持久化快照对齐到当前菜单树。
 *
 * 菜单会随租户切换 / 角色调整变化，旧 key 可能已不存在。这里做两件事：
 * 先按 key 命中，再按 path+hash 兜底，都不中则丢弃——**绝不渲染点进去 404 的幽灵条目**。
 *
 * 同时丢弃 `personalizable === false` 的条目：平台内核页（L0/L1）不允许用户自己钉，
 * 之前钉过的记录在层级调整后必须一起失效，否则「不可个性化」会被历史数据绕开。
 */
function reconcile(refs: NavRef[], leaves: NavLeaf[]): NavLeaf[] {
  const byKey = new Map(leaves.map((leaf) => [leaf.key, leaf]));
  const byPath = new Map(leaves.map((leaf) => [`${leaf.path}#${leaf.hash ?? ''}`, leaf]));
  const out: NavLeaf[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    const hit = byKey.get(ref.key) ?? byPath.get(`${ref.path}#${ref.hash ?? ''}`);
    if (!hit || seen.has(hit.key) || !hit.personalizable) continue;
    seen.add(hit.key);
    out.push(hit);
  }
  return out;
}

function toRef(leaf: NavLeaf): NavRef {
  return { key: leaf.key, path: leaf.path, hash: leaf.hash, label: leaf.label };
}

export interface SideNavProps {
  collapsed: boolean;
  /** 折叠态按 `/` 时先把侧栏展开再聚焦筛选框。 */
  onExpandRequest: () => void;
  /** 宽屏收起/展开侧栏（窄屏由顶栏汉堡承担，这里不渲染）。 */
  onToggleCollapse: () => void;
  menuConfig: ShellMenuItem[];
  menuLoading: boolean;
  menuError: string | null;
  selectedKey: string;
  openKeys: string[];
  onOpenChange: (keys: string[]) => void;
  onMenuClick: (info: { key: string }) => void;
  onNavigate: (path: string) => void;
  theme: 'light' | 'dark';
  /** 当前用户可见的应用（与顶栏九宫格同一份，来自菜单树归纳） */
  apps: LauncherApp[];
  currentPath: string;
}

export default function SideNav({
  collapsed,
  onExpandRequest,
  onToggleCollapse,
  menuConfig,
  menuLoading,
  menuError,
  selectedKey,
  openKeys,
  onOpenChange,
  onMenuClick,
  onNavigate,
  theme,
  apps,
  currentPath,
}: SideNavProps): JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [rawPins, setRawPins] = useState<NavRef[]>(() => readRefs(PINS_KEY));
  const [rawRecent, setRawRecent] = useState<NavRef[]>(() => readRefs(RECENT_KEY));

  const leaves = useMemo(() => flattenLeaves(menuConfig), [menuConfig]);
  /**
   * 侧栏的**可见范围**（三层一区里的第 2 层）。
   *
   * <p>改造前侧栏把租户全部菜单平铺：8 个岗位工作区、111 个导航节点，其中 58 个
   * （平台治理 / 数据治理 / 平台能力 / 研发工具）只有管理员和研发才用得上。滚出视口
   * 是信息架构失效的直接体征——一级项超过 7±2，用户就得靠"记住位置"来找入口。
   *
   * <p>现在按「我在哪」收敛成三种范围，都不改变菜单真源、顺序和权限：
   * <ul>
   *  <li><b>平台管理</b>（`/admin`）→ 平台域 4 组；</li>
   *  <li><b>业务应用内</b> → 该应用自己的节点（通常 1–3 组），跨应用靠置顶 / ⌘K / 磁贴；</li>
   *  <li><b>首页与其他</b> → 全部业务应用，平台域不出现。</li>
   * </ul>
   */
  const currentApp = resolveCurrentApp(apps, currentPath);
  const isAdminArea =
    currentPath === ADMIN_CONSOLE_PATH || currentPath.startsWith(`${ADMIN_CONSOLE_PATH}/`);

  const { platform: platformTree, business: businessTree } = useMemo(
    () => splitByPlatform(menuConfig),
    [menuConfig],
  );

  const scopedTree = useMemo(() => {
    if (isAdminArea) return platformTree;
    // 只对业务应用做应用内聚焦：Agent 协作台 / 首页没有"自己的菜单"，
    // 显示业务全景比显示空列表更有用（也避免用户被困在一个没有出口的侧栏里）。
    if (currentApp && currentApp.layer === 'business') {
      return filterByApp(businessTree, currentApp.id);
    }
    return businessTree;
  }, [isAdminArea, platformTree, businessTree, currentApp]);

  const scopedLeaves = useMemo(() => flattenLeaves(scopedTree), [scopedTree]);
  /** 是否渲染「平台管理」入口：完全由菜单授权决定，没有平台域菜单就一个像素都不出现。 */
  const hasPlatformAccess = platformTree.length > 0;

  const pins = useMemo(() => reconcile(rawPins, leaves), [rawPins, leaves]);
  const recent = useMemo(
    () => reconcile(rawRecent, leaves).filter((leaf) => leaf.key !== selectedKey),
    [rawRecent, leaves, selectedKey],
  );
  const pinnedKeys = useMemo(() => new Set(pins.map((leaf) => leaf.key)), [pins]);

  const togglePin = useCallback(
    (leaf: NavLeaf) => {
      setRawPins((prev) => {
        // 先对齐再判断：否则陈旧的持久化 key 会让"本次置顶"变成"删除一条幽灵记录"
        const current = reconcile(prev, leaves);
        const exists = current.some((item) => item.key === leaf.key);
        const next = exists
          ? current.filter((item) => item.key !== leaf.key)
          : [...current, leaf];
        const refs = next.map(toRef);
        writeRefs(PINS_KEY, refs);
        return refs;
      });
    },
    [leaves],
  );

  // 最近访问：跟随选中项记录。只记有 path 的叶子，目录节点不进历史。
  useEffect(() => {
    if (!selectedKey) return;
    const leaf = leaves.find((item) => item.key === selectedKey);
    if (!leaf) return;
    setRawRecent((prev) => {
      const head = prev.filter((item) => item.key !== leaf.key);
      const refs = [toRef(leaf), ...head].slice(0, RECENT_LIMIT);
      writeRefs(RECENT_KEY, refs);
      return refs;
    });
  }, [selectedKey, leaves]);

  // `/` 聚焦筛选框。排除输入场景与带修饰键的组合（⌘K 归顶栏全局搜索）。
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      // 子应用自带命令面板时让位（与 CommandPalette 的 ⌘K 让位约定保持一致）
      if (document.body.hasAttribute('data-bone-local-command-palette')) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      if (collapsed) {
        onExpandRequest();
        // 展开是异步渲染，等一帧再聚焦
        window.requestAnimationFrame(() => inputRef.current?.focus());
        return;
      }
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [collapsed, onExpandRequest]);

  const filtering = query.trim().length > 0;
  // 筛选只在**当前范围内**生效：在全量树里搜出一个别的应用的结果，
  // 点进去却会换掉侧栏上下文，用户会以为"侧栏自己跳了"。
  const filtered = useMemo(() => filterMenuTree(scopedTree, query), [scopedTree, query]);

  /**
   * 选中项滚入视野。
   *
   * 深层页面刷新时侧栏停在顶部，高亮项在几十行之外——"我在哪"直接丢失。
   * `block: 'nearest'` 只在真正不可见时滚动，已经可见就不动，避免每次切页都跳动。
   */
  useEffect(() => {
    if (!selectedKey) return;
    const raf = window.requestAnimationFrame(() => {
      rootRef.current?.querySelector('.ant-menu-item-selected')?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [selectedKey, openKeys]);

  /**
   * 筛选后把菜单容器滚回顶部。
   *
   * 不然：用户先滚到菜单下半部（比如在"系统管理"附近），再输入关键字，
   * 命中的结果明明存在却渲染在视口上方，看到的是"空的筛选结果"。
   * 这是筛选类交互最常见的假空态。
   */
  useEffect(() => {
    if (!filtering) return;
    const scroller = rootRef.current?.querySelector('.ant-menu');
    if (scroller) scroller.scrollTop = 0;
  }, [filtering, query]);

  const menuItems = useMemo(
    () =>
      buildMenuItems(filtered, {
        query,
        renderLeafExtra: collapsed
          ? undefined
          : (item) => {
            // 平台内核页（L0/L1）不允许用户个性化 —— 后端已按层级推导好，前端只读不判
            if (item.personalizable === false) return null;
            const pinned = pinnedKeys.has(item.key);
            return (
              <Tooltip title={pinned ? '取消置顶' : '置顶到侧栏顶部'} mouseEnterDelay={0.6}>
                <button
                  type="button"
                  className={`sn-pin-btn${pinned ? ' on' : ''}`}
                  aria-label={`${pinned ? '取消置顶' : '置顶'} ${item.label}`}
                  aria-pressed={pinned}
                  onClick={(event) => {
                    // antd 的点击处理挂在 <li> 上：不阻断会把"置顶"变成"跳转"
                    event.preventDefault();
                    event.stopPropagation();
                    togglePin({
                      key: item.key,
                      label: item.label,
                      path: item.path ?? '',
                      hash: item.hash,
                      icon: item.icon,
                      personalizable: true,
                    });
                  }}
                >
                  {pinned ? <PushpinFilled /> : <PushpinOutlined />}
                </button>
              </Tooltip>
            );
          },
      }),
    [filtered, query, collapsed, pinnedKeys, togglePin],
  );

  // 过滤态强制展开所有保留节点：否则命中项藏在折叠的分组里，等于没过滤
  const filterOpenKeys = useMemo(
    () => (filtering ? collectParentKeys(filtered) : []),
    [filtering, filtered],
  );

  const onFilterKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (query) {
        setQuery('');
        return;
      }
      event.currentTarget.blur();
      return;
    }
    if (event.key !== 'Enter') return;
    // Enter 直达首个命中叶子：94 条菜单里用键盘逐层展开太慢
    const firstLeaf = flattenLeaves(filtered)[0];
    if (!firstLeaf) return;
    event.preventDefault();
    onMenuClick({ key: firstLeaf.key });
    setQuery('');
  };

  const renderMenuBody = (): JSX.Element => {
    if (menuLoading && menuConfig.length === 0) {
      return (
        <div className="menu-placeholder">
          <span className="sn-loading-dot" aria-hidden="true" />
          <span>加载菜单…</span>
        </div>
      );
    }
    if (menuError) {
      return (
        <div className="menu-placeholder menu-placeholder-error">
          <span>{menuError}</span>
        </div>
      );
    }
    if (menuConfig.length === 0) {
      return (
        <div className="menu-placeholder">
          <span>暂无可见菜单</span>
          <span className="menu-placeholder-hint">请联系管理员在 IAM 中分配菜单与角色</span>
        </div>
      );
    }
    // 有菜单、但当前范围里一条都没有：不能说「暂无可见菜单」（用户明明看得到别的应用），
    // 也不能静默留白——直接把他引到能去的地方。
    if (scopedTree.length === 0) {
      const backToBusiness = isAdminArea || !hasPlatformAccess;
      return (
        <div className="menu-placeholder">
          <span>{isAdminArea ? '没有可管理的平台菜单' : '当前应用下没有可见页面'}</span>
          <button
            type="button"
            className="sn-clear-btn"
            onClick={() => onNavigate(backToBusiness ? '/' : ADMIN_CONSOLE_PATH)}
          >
            {backToBusiness ? '返回业务导航' : '打开平台管理'}
          </button>
        </div>
      );
    }
    if (filtering && filtered.length === 0) {
      return (
        <div className="menu-placeholder">
          <span>没有匹配「{query.trim()}」的菜单</span>
          <button type="button" className="sn-clear-btn" onClick={() => setQuery('')}>
            清除筛选
          </button>
        </div>
      );
    }
    return (
      <Menu
        theme={theme}
        mode="inline"
        selectedKeys={[selectedKey]}
        openKeys={filtering ? filterOpenKeys : openKeys}
        // 过滤期锁定全展开：用户手动收起会让命中项消失，看起来像"搜不到"
        onOpenChange={filtering ? undefined : onOpenChange}
        onClick={onMenuClick}
        items={menuItems}
      />
    );
  };

  return (
    <div className="sn-root" ref={rootRef}>
      {collapsed && (
        <button
          type="button"
          className="sn-expand-btn"
          aria-label="展开侧栏"
          title="展开侧栏"
          onClick={onToggleCollapse}
        >
          <MenuUnfoldOutlined />
        </button>
      )}
      {!collapsed && (
        <Popover
          content={
            <LauncherPanel
              apps={apps}
              currentPath={currentPath}
              onNavigate={onNavigate}
            />
          }
          trigger="click"
          placement="rightTop"
          arrow={{ pointAtCenter: true }}
          overlayClassName="app-launcher-pop"
        >
          <button
            type="button"
            className="sn-ctx"
            aria-label={`当前应用：${isAdminArea ? '平台管理' : (currentApp?.name ?? '平台控制台')}，点击切换应用`}
          >
            <span className="sn-ctx-ico" aria-hidden="true">
              {isAdminArea ? <SafetyCertificateOutlined /> : currentApp?.icon}
            </span>
            <span className="sn-ctx-text">
              <span className="sn-ctx-kicker">当前应用</span>
              <span className="sn-ctx-name">
                {isAdminArea ? '平台管理' : (currentApp?.name ?? '平台控制台')}
              </span>
            </span>
            {!isAdminArea && currentApp && (
              <span className={`sn-ctx-layer sn-layer-${currentApp.layer}`} aria-hidden="true">
                {LAYER_SHORT[currentApp.layer]}
              </span>
            )}
            <SwapOutlined className="sn-ctx-swap" aria-hidden="true" />
          </button>
        </Popover>
      )}

      {!collapsed && (
        <div className="sn-filter">
          <SearchOutlined className="sn-filter-ico" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="sn-filter-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onFilterKeyDown}
            placeholder="筛选菜单"
            aria-label="筛选菜单"
            autoComplete="off"
          />
          {query ? (
            <button
              type="button"
              className="sn-filter-x"
              aria-label="清除筛选"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
            >
              <CloseOutlined />
            </button>
          ) : (
            <kbd className="sn-filter-kbd" aria-hidden="true">
              /
            </kbd>
          )}
        </div>
      )}

      {!collapsed && pins.length > 0 && (
        <section className="sn-block" aria-label="已置顶">
          <div className="sn-block-head">
            <span>已置顶</span>
            <span className="sn-block-count">{pins.length}</span>
          </div>
          {pins.map((leaf) => (
            <div className="sn-row" key={`pin-${leaf.key}`}>
              <button
                type="button"
                className={`sn-row-main${selectedKey === leaf.key ? ' on' : ''}`}
                onClick={() => onMenuClick({ key: leaf.key })}
                aria-current={selectedKey === leaf.key ? 'page' : undefined}
              >
                <span className="sn-row-ico" aria-hidden="true">
                  {leaf.icon}
                </span>
                <span className="sn-row-label">{leaf.label}</span>
              </button>
              <button
                type="button"
                className="sn-row-x"
                aria-label={`取消置顶 ${leaf.label}`}
                onClick={() => togglePin(leaf)}
              >
                <CloseOutlined />
              </button>
            </div>
          ))}
        </section>
      )}

      {!collapsed && recent.length > 0 && (
        <section className="sn-block" aria-label="最近访问">
          <div className="sn-block-head">
            <span>
              <HistoryOutlined aria-hidden="true" /> 最近访问
            </span>
          </div>
          {recent.map((leaf) => (
            <div className="sn-row" key={`recent-${leaf.key}`}>
              <button
                type="button"
                className="sn-row-main"
                onClick={() => onMenuClick({ key: leaf.key })}
              >
                <span className="sn-row-ico" aria-hidden="true">
                  {leaf.icon}
                </span>
                <span className="sn-row-label">{leaf.label}</span>
              </button>
            </div>
          ))}
        </section>
      )}

      {!collapsed && <div className="sn-divider" aria-hidden="true" />}

      {renderMenuBody()}

      {/*
        平台管理入口：物理隔离的核心。
        58/111 个导航节点是平台域（治理 / 数据 / 能力 / 研发工具），只有管理员和实施人员需要。
        改造前它们靠"没授权"才不出现——权限一放宽就混进业务分组，且没有任何视觉提示。
        现在固定在这里，权限只决定它渲染与否（hasPlatformAccess），不决定它出现在哪。
      */}
      {!collapsed && hasPlatformAccess && (
        <button
          type="button"
          className={`sn-setup-entry${isAdminArea ? ' on' : ''}`}
          aria-current={isAdminArea ? 'page' : undefined}
          onClick={() => onNavigate(isAdminArea ? '/' : ADMIN_CONSOLE_PATH)}
          title={isAdminArea ? '返回业务导航' : '平台管理：治理 / 数据 / 能力 / 研发工具'}
        >
          {isAdminArea ? (
            <RollbackOutlined aria-hidden="true" />
          ) : (
            <SafetyCertificateOutlined aria-hidden="true" />
          )}
          <span className="sn-setup-text">{isAdminArea ? '返回业务导航' : '平台管理'}</span>
          {!isAdminArea && (
            <span className="sn-setup-count">{flattenLeaves(platformTree).length}</span>
          )}
        </button>
      )}

      {!collapsed && (
        <div className="sn-foot">
          <span>
            {filtering
              ? `命中 ${flattenLeaves(filtered).length} / ${scopedLeaves.length}`
              : `${scopedLeaves.length} 个页面`}
          </span>
          {/* 宽屏侧栏是固定宽度，收起入口不能只靠窄屏汉堡——否则宽屏用户腾不出内容空间 */}
          <button
            type="button"
            className="sn-collapse-btn"
            aria-label="收起侧栏"
            title="收起侧栏"
            onClick={onToggleCollapse}
          >
            <MenuFoldOutlined />
          </button>
        </div>
      )}
    </div>
  );
}
