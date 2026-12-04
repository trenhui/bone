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
  SearchOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import type { ShellMenuItem } from '../shellContext';
import {
  buildMenuItems,
  collectParentKeys,
  filterMenuTree,
  flattenLeaves,
  type NavLeaf,
} from '../utils/menuItems';
import { LAYER_SHORT, LauncherPanel, resolveCurrentApp, type LauncherApp } from './AppLauncher';
import './side-nav.css';

/**
 * 侧栏导航。
 *
 * <p>升级动机：菜单从 IAM 动态下发后条目数随权限增长（当前 94 条 / 14 个一级），
 * 平铺 + 逐层展开在长菜单上退化成一个"必须记住位置"的列表——找不到、回不去、
 * 不知道自己现在在哪个应用。这里补四件事，都不改变菜单真源与顺序：
 *
 * <ol>
 *  <li><b>当前应用上下文</b>：显示"我在哪个应用"，点击即切换（与九宫格同一份数据）。</li>
 *  <li><b>就地筛选</b>：`/` 聚焦，输入即过滤，命中路径全部自动展开并高亮。</li>
 *  <li><b>置顶 / 最近</b>：高频页面钉在顶部；最近 5 条自动记录。均持久化。</li>
 *  <li><b>不动声色的一致性</b>：折叠态持久化、选中项自动滚入视野。</li>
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
  const filtered = useMemo(() => filterMenuTree(menuConfig, query), [menuConfig, query]);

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

  const currentApp = resolveCurrentApp(apps, currentPath);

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
            aria-label={`当前应用：${currentApp?.name ?? '平台控制台'}，点击切换应用`}
          >
            <span className="sn-ctx-ico" aria-hidden="true">
              {currentApp?.icon}
            </span>
            <span className="sn-ctx-text">
              <span className="sn-ctx-kicker">当前应用</span>
              <span className="sn-ctx-name">{currentApp?.name ?? '平台控制台'}</span>
            </span>
            {currentApp && (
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

      {!collapsed && (
        <div className="sn-foot">
          <span>
            {filtering
              ? `命中 ${flattenLeaves(filtered).length} / ${leaves.length}`
              : `${leaves.length} 个页面`}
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
