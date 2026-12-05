import { useEffect, useRef, useState, useContext, useMemo, useCallback, Component, ReactNode } from 'react';
import { BrowserRouter as Router, Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { Layout, Menu, Button, Avatar, Dropdown, App as AntdApp, Form, Input, Card, Popover, Tooltip, Badge, Result, List, Tag, Spin, Empty, Select } from 'antd';
const { Password } = Input;
import axios from 'axios';
import { createApiClient, notificationService, type NotificationDTO } from '@bone/shared-services';
import { fetchAppManifest, FALLBACK_MANIFEST, type AppManifestEntry } from './services/appManifestApi';
import { createShellServices } from './services/shellServices';
const FALLBACK_MANIFEST_APPS = FALLBACK_MANIFEST.apps;
/**
 * 当前生效的微应用路由前缀（P1）。模块级而非 React state：由登录后的一次异步清单拉取更新，
 * 容器显隐在后续路由变化触发的渲染中读到最新值；首屏 fallback 已覆盖全部存量应用，故无闪断。
 */
let ACTIVE_APP_BASES: string[] = FALLBACK_MANIFEST_APPS.map((m) => m.routeBase).concat('/sclaim/policy/detail');
/** P2 服务面取数快照：菜单与清单异步到达后更新，Shell Services 读它做 Intent 解析。 */
let ACTIVE_MENU: import('./shellContext').ShellMenuItem[] = [];
let ACTIVE_MANIFEST: AppManifestEntry[] = [];
/** react-router 的 navigate 实例（在 MainLayout 内注册），供模块级服务面跳转。 */
let ACTIVE_NAVIGATE: ((target: string) => void) | null = null;
import type { MenuNode } from '@bone/shared-types';
import { registerMicroApps, start as startQiankun, addGlobalUncaughtErrorHandler } from 'qiankun';
import {
  UserOutlined, LogoutOutlined, DashboardOutlined,
  LockOutlined, DatabaseOutlined, LinkOutlined, SettingOutlined,
  SunOutlined, MoonOutlined, AppstoreOutlined, CodeOutlined,
  SafetyCertificateOutlined, AuditOutlined, TeamOutlined,
  FileTextOutlined, PartitionOutlined, ApiOutlined, ThunderboltOutlined,
  ClusterOutlined, OrderedListOutlined, ReconciliationOutlined,
  BranchesOutlined, ControlOutlined, HistoryOutlined,
  NodeIndexOutlined, NodeCollapseOutlined, UnorderedListOutlined,
  CoffeeOutlined, ProfileOutlined,
  LineChartOutlined, AlertOutlined, CloudOutlined, CloudServerOutlined,
  BellOutlined, ApartmentOutlined, MenuOutlined, ClockCircleOutlined,
  ShoppingOutlined, TransactionOutlined, DownOutlined,
  DeploymentUnitOutlined, CloudUploadOutlined, InboxOutlined, CarOutlined, TagsOutlined,
  SearchOutlined, RobotOutlined,
} from '@ant-design/icons';
import {
  applyTheme,
  BoneAppProvider,
  readStoredTheme,
  resolveThemeMode,
  themePreferenceLabel,
  RouteAnnouncer,
  SkipLink,
  type Theme,
} from '@bone/ui';
import { globalEventBus } from '@bone/core-event-bus';
import {
  currentLocale,
  i18n,
  LOCALE_STORAGE_KEY,
  type SupportedLanguage,
} from '@bone/shared-utils';
import './App.css';

const { Header, Sider, Content } = Layout;

/** 侧栏收起态持久化 key（与 SideNav 的 pins / recent key 同前缀，便于一次性清理）。 */
const SIDER_COLLAPSED_KEY = 'bone-shell:sider:collapsed';

import BrandMark from './components/BrandMark';
import CommandPalette from './components/CommandPalette';
import MicroAppLoadError, { type MicroAppLoadErrorInfo } from './components/MicroAppLoadError';
import DashboardPage from './pages/DashboardPage';
import AdminConsolePage from './pages/AdminConsolePage';
import ProfilePage from './pages/Profile';
import AgentStudioPage from './pages/agent-studio/AgentStudioPage';
import ToolRegistryPage from './pages/agent-studio/ToolRegistryPage';
import GuardrailsPage from './pages/agent-studio/GuardrailsPage';
import RuntimePage from './pages/agent-studio/RuntimePage';
import FlowsPage from './pages/agent-studio/FlowsPage';
import EvidencePage from './pages/agent-studio/EvidencePage';
import IntentInputPage from './pages/agent-studio/IntentInputPage';
import ContextualAiInput from './pages/agent-studio/ContextualAiInput';
import AppLauncher, { AGENT_LAUNCHER_APP, buildLauncherApps } from './components/AppLauncher';
import SideNav from './components/SideNav';
import {
  LayoutContext,
  ThemeContext,
  type ShellMenuItem,
} from './shellContext';
import Authorized from './auth/Authorized';
import {
  ADMIN_CONSOLE_PATH,
  buildMenuItems as buildShellMenuItems,
  menuTarget,
  splitByPlatform,
} from './utils/menuItems';
import { PermissionCodes, clearScopes, persistScopesFromToken, readScopes } from './auth/jwt';
import { PERMISSIONS_CHANGE_EVENT } from '@bone/shared-utils';

/**
 * SynapClaim 规范独立页路径（新标签页打开）。与
 * bone-claim-app/src/workbench/sclaimRoutes.ts 的 ALL_STANDALONE_PATHS 保持一致。
 * 规范：/sclaim/{module}/{page}；不保留任何历史别名。
 * 微应用与 shell 是两个独立构建单元，无法共享常量，故两处各定义一份并在此互相标注。
 */
const STANDALONE_PATHS = ['/sclaim/claim/detail', '/sclaim/policy/detail'] as const;
const isStandalonePath = (pathname: string): boolean =>
  STANDALONE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/**
 * 内嵌菜单页 basename（/sclaim/claim）。与 bone-claim-app/src/workbench/sclaimRoutes.ts 的
 * CLAIM_MENU_BASENAME、数据库 iam_menu.path 前缀三者必须一致；独立构建单元故各存一份。
 */
const CLAIM_MENU_PREFIX = '/sclaim/claim';

/** 通知等级 → antd Tag 颜色 */
function levelColor(level?: string): string {
  switch ((level || '').toUpperCase()) {
  case 'ERROR':
    return 'red';
  case 'WARN':
  case 'WARNING':
    return 'orange';
  case 'INFO':
  default:
    return 'blue';
  }
}

/**
 * 通知面板：列出当前用户站内信，支持单条/全部标为已读。
 * 标记已读后通过 onUnreadChange 回调让宿主刷新红点计数。
 */
function NotificationPanel({
  onUnreadChange,
}: {
  onUnreadChange: () => void;
}): JSX.Element {
  const { message } = AntdApp.useApp();
  const [list, setList] = useState<NotificationDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    notificationService
      .getMessages(30)
      .then((data) => alive && setList(data))
      .catch(() => alive && setList([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const markOne = async (id: string) => {
    try {
      await notificationService.markRead(id);
      setList((prev) => prev.map((m) => (m.id === id ? { ...m, read: true } : m)));
      onUnreadChange();
    } catch {
      message.error('标记已读失败');
    }
  };

  const markAll = async () => {
    const unread = list.filter((m) => !m.read);
    if (unread.length === 0) return;
    try {
      await Promise.all(unread.map((m) => notificationService.markRead(m.id)));
      setList((prev) => prev.map((m) => ({ ...m, read: true })));
      onUnreadChange();
    } catch {
      message.error('批量标记已读失败');
    }
  };

  const unreadNum = list.filter((m) => !m.read).length;

  return (
    <div style={{ width: 340 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 8,
        }}
      >
        <span style={{ fontWeight: 600 }}>
          通知{unreadNum > 0 ? `（${unreadNum} 条未读）` : ''}
        </span>
        <Button type="link" size="small" disabled={unreadNum === 0} onClick={markAll}>
          全部已读
        </Button>
      </div>
      <Spin spinning={loading}>
        {list.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="暂无通知"
            style={{ padding: '16px 0' }}
          />
        ) : (
          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            <List
              dataSource={list}
              split={false}
              renderItem={(m) => (
                <List.Item
                  style={{
                    cursor: m.read ? 'default' : 'pointer',
                    opacity: m.read ? 0.55 : 1,
                    padding: '10px 4px',
                    borderBottom: '1px solid rgba(0,0,0,0.06)',
                  }}
                  onClick={() => {
                    if (!m.read) markOne(m.id);
                  }}
                  actions={
                    m.read
                      ? []
                      : [
                        <Button
                          type="link"
                          size="small"
                          key="r"
                          onClick={(e) => {
                            e.stopPropagation();
                            markOne(m.id);
                          }}
                        >
                            标为已读
                        </Button>,
                      ]
                  }
                >
                  <List.Item.Meta
                    title={
                      <span>
                        {m.level && (
                          <Tag color={levelColor(m.level)} style={{ marginRight: 6 }}>
                            {m.level}
                          </Tag>
                        )}
                        {m.title || '通知'}
                      </span>
                    }
                    description={
                      <div style={{ fontSize: 12, color: 'rgba(0,0,0,0.65)' }}>
                        {m.content || ''}
                      </div>
                    }
                  />
                </List.Item>
              )}
            />
          </div>
        )}
      </Spin>
    </div>
  );
}

function App(): JSX.Element {
  // locale 是**单源**：唯一 state 在 Shell，经 core-event-bus 广播给各微应用；
  // 微应用只读并被动继承，禁止自决语言（i18n 方案 §4.3）。
  const [locale, setLocale] = useState<SupportedLanguage>(() => currentLocale());
  // 主题同样是**单源**：唯一 state 在 App，向下双通道消费 ——
  // ① BoneAppProvider（AntD token + applyThemeCss 持久化）② AppContent（ThemeContext 下发）。
  // ⚠️ 此前硬编码 themeMode="system"：BoneAppProvider 渲染时经 toAntdTheme → applyThemeCss
  //    把 "system" 写回 localStorage，且父组件先于子组件渲染，导致 AppContent 的
  //    readStoredTheme() 永远读到被覆写的值 —— 用户主题偏好每次启动都被清掉（暗色模式失效根因）。
  const [theme, setTheme] = useState<Theme>(() => readStoredTheme());

  return (
    <BoneAppProvider themeMode={theme} locale={locale}>
      <AntdApp>
        <AppContent
          locale={locale}
          onLocaleChange={setLocale}
          theme={theme}
          onThemeChange={setTheme}
        />
      </AntdApp>
    </BoneAppProvider>
  );
}

/**
 * 前端**渲染元数据**（不是可见性真源）。
 *
 * 改造前这里是一份 130 行的 `STATIC_MENU` 常量：11 个分组 / 约 60 个叶子，`enabled: true`
 * 全开、没有任何 permission 字段 ⇒ **任何租户、任何角色登录后看到的侧边栏一模一样**。
 * 可见性现在由 IAM 决定（`GET /api/v1/iam/menus/current` 按租户 + 角色权限码过滤后下发），
 * 这里只回答一件后端不该管、前端必须知道的事：后端菜单里的图标名（antd 组件名字符串）
 * 该怎么渲染成 React 节点。
 *
 * <h3>2026-12-04：删掉「路由前缀白名单」</h3>
 * 此前这里还有一个 `MICRO_APP_ROUTE_PREFIXES` + `isKnownMenuPath()`：path 前缀未登记就直接
 * `return false`，菜单被**静默丢弃**。它每次新增微应用都漏一次（claim、procurement 都踩过），
 * 失败方式是「接口有数据、侧边栏没有、不报错」，只能靠人对着两个清单数。
 *
 * 现在改为**信任后端 + 不静默丢弃**：能不能看见由 IAM 的权限码与租户决定，只要后端下发就渲染；
 * 真正该守的是「菜单 path 必须对应一个真实前端路由」，那件事属于静态门禁
 * （`scripts/check-menu-route-consistency.py`，构建前就拦），而不是运行期悄悄吞掉节点。
 */

/**
 * 解析菜单 path，兼容两代微应用：
 *  - SynapClaim 规范（bone-claim-app）：`/sclaim/claim/pre-exam`，纯 pathname、无 hash，
 *    微应用用 BrowserRouter basename=/sclaim/claim，整段即 pathname；
 *  - 其余微应用（iam/metadata/...）：`/iam#/accounts`，HashRouter，拆成 path + hash。
 */
function parseMenuPath(raw?: string | null): { path?: string; hash?: string } {
  if (!raw) {
    return {};
  }
  const [pathname, hash] = raw.split('#');
  if (!hash) {
    return { path: raw };
  }
  return { path: pathname, hash: hash.startsWith('/') ? hash : `/${hash}` };
}

/**
 * 图标名 → antd 图标组件。
 *
 * 后端 `iam_menu.icon` 存的是**组件名字符串**（而非 SVG / iconfont 编码）：数据库里可读，
 * 前端改版也不用碰数据。
 * 这里做白名单映射而不是 `require('@ant-design/icons')[name]` 动态取——动态取会把整个图标
 * 包打进产物（体积翻倍）且逃过类型检查，写错名字要到运行时才发现。
 */
const MENU_ICON_MAP: Record<string, JSX.Element> = {
  DashboardOutlined: <DashboardOutlined />,
  ApartmentOutlined: <ApartmentOutlined />,
  UserOutlined: <UserOutlined />,
  SafetyCertificateOutlined: <SafetyCertificateOutlined />,
  TeamOutlined: <TeamOutlined />,
  MenuOutlined: <MenuOutlined />,
  AppstoreOutlined: <AppstoreOutlined />,
  AuditOutlined: <AuditOutlined />,
  PartitionOutlined: <PartitionOutlined />,
  SettingOutlined: <SettingOutlined />,
  DatabaseOutlined: <DatabaseOutlined />,
  ApiOutlined: <ApiOutlined />,
  BranchesOutlined: <BranchesOutlined />,
  ThunderboltOutlined: <ThunderboltOutlined />,
  ClusterOutlined: <ClusterOutlined />,
  OrderedListOutlined: <OrderedListOutlined />,
  ProfileOutlined: <ProfileOutlined />,
  FileTextOutlined: <FileTextOutlined />,
  TagsOutlined: <TagsOutlined />,
  UnorderedListOutlined: <UnorderedListOutlined />,
  ReconciliationOutlined: <ReconciliationOutlined />,
  AlertOutlined: <AlertOutlined />,
  ShoppingOutlined: <ShoppingOutlined />,
  TransactionOutlined: <TransactionOutlined />,
  DeploymentUnitOutlined: <DeploymentUnitOutlined />,
  CloudUploadOutlined: <CloudUploadOutlined />,
  InboxOutlined: <InboxOutlined />,
  CarOutlined: <CarOutlined />,
  LinkOutlined: <LinkOutlined />,
  NodeIndexOutlined: <NodeIndexOutlined />,
  ControlOutlined: <ControlOutlined />,
  LineChartOutlined: <LineChartOutlined />,
  NodeCollapseOutlined: <NodeCollapseOutlined />,
  CloudServerOutlined: <CloudServerOutlined />,
  CoffeeOutlined: <CoffeeOutlined />,
  CodeOutlined: <CodeOutlined />,
  HistoryOutlined: <HistoryOutlined />,
  CloudOutlined: <CloudOutlined />,
  ClockCircleOutlined: <ClockCircleOutlined />,
  SearchOutlined: <SearchOutlined />,
};

/** 默认图标：后端没配 icon（大量历史菜单为 NULL）时的占位，避免侧边栏出现空白。 */
const DEFAULT_MENU_ICON = <AppstoreOutlined />;

function resolveMenuIcon(icon?: string | null): JSX.Element {
  return (icon && MENU_ICON_MAP[icon]) || DEFAULT_MENU_ICON;
}

/** 后端节点类型；未下发时按命名保守推断为菜单。 */
const MENU_NODE_TYPE = { GROUP: 0, MENU: 1, BUTTON: 2 } as const;

/**
 * 把后端菜单树转换为 Shell 菜单结构。
 *
 * 与旧实现的**实质性**差异：
 *  - 旧实现按 **label 文本**去静态表里借路由（`findStaticByLabel`），label 一改就全部
 *    对不上 ⇒ 菜单点击跳错地方。现在路由**只**来自后端 `path`。
 *  - 旧实现无脑保留所有节点。现在 type=2 的**按钮权限点**不入导航树，而是收集成 action
 *    清单下发给微应用（见 `actionCodes`），并剪掉「权限过滤后已空掉」的分组
 *    ——否则用户会看到一个没有任何子项的空分组。
 *  - 2026-12-04：**不再按路由前缀白名单丢弃叶子**。此前 `isKnownMenuPath` 未命中就 `continue`，
 *    新增微应用漏登记一次就整组消失。现在只要后端下发就渲染；恢复不了的路由由 `<Route path="*">`
 *    的微应用加载失败态兜住（有声的占位，不是无声的消失）。
 */
function buildMenuFromNodes(
  nodes: MenuNode[],
  actions: Set<string> = new Set<string>(),
): ShellMenuItem[] {
  const items: ShellMenuItem[] = [];
  for (const node of nodes) {
    const type = node.type ?? MENU_NODE_TYPE.MENU;
    const permission = node.permission ?? undefined;

    // 按钮权限点：登记到 action 清单，不进导航树
    if (type === MENU_NODE_TYPE.BUTTON) {
      if (permission) {
        actions.add(permission);
      }
      continue;
    }

    const children = buildMenuFromNodes(node.children ?? [], actions);
    const isLeaf = children.length === 0;
    const { path, hash } = parseMenuPath(node.path);

    // 目录/分组若无可见子项则整体剪掉——否则用户会看到一个点不开的空分组。
    // 叶子一律保留：可见性已由后端按权限码判定，前端再判一次只会引入「静默丢弃」。
    if (!isLeaf || path) {
      items.push({
        key: node.id,
        label: node.name,
        icon: resolveMenuIcon(node.icon),
        path,
        hash,
        permission,
        type,
        appId: node.appId ?? null,
        layer: node.layer ?? null,
        workspace: node.workspace ?? null,
        intentObject: node.intentObject ?? null,
        intentAction: node.intentAction ?? null,
        // 缺字段视为可个性化：置顶是既有能力，后端未升级时不该静默消失（层级策略由后端推导，
        // 前端不复算 —— 两处各写一遍必然漂移）。
        personalizable: node.personalizable ?? true,
        children: isLeaf ? undefined : children,
      });
    }
  }
  return items;
}

function AppContent({
  locale,
  onLocaleChange,
  theme,
  onThemeChange,
}: {
  locale: SupportedLanguage;
  onLocaleChange: (next: SupportedLanguage) => void;
  /** 主题单源在 App（经 BoneAppProvider 持久化），AppContent 只消费 + 上报变更 */
  theme: Theme;
  onThemeChange: (next: Theme) => void;
}): JSX.Element {
  const { message: messageApi } = AntdApp.useApp();
  /**
   * 侧栏收起态持久化：宽屏用户把侧栏收成图标栏是稳定偏好，
   * 每次刷新都弹回展开态等于每次都要重新收一遍。
   * 只存 '1' / '0'，读不出来（隐私模式）就按展开处理。
   *
   * <p>窄屏首帧一律收起：<992px 的侧栏是覆盖式抽屉，展开态会压住内容并挂遮罩，
   * 不能因为上次在宽屏收起过就打开抽屉。这是布局约束，不写回偏好。
   */
  const [collapsed, setCollapsedState] = useState<boolean>(() => {
    try {
      if (window.matchMedia('(max-width: 991px)').matches) return true;
      return window.localStorage.getItem(SIDER_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  /** 用户主动收起/展开：更新状态并持久化为长期偏好。 */
  const setCollapsed = useCallback((value: boolean) => {
    setCollapsedState(value);
    try {
      window.localStorage.setItem(SIDER_COLLAPSED_KEY, value ? '1' : '0');
    } catch {
      /* 写不进去只影响下次启动，不影响本次 */
    }
  }, []);
  /**
   * 布局强制收起/展开（断点切换用）：只改当前状态，**不写偏好**。
   * 若这里也写盘，用户"宽屏收成图标栏"的偏好在一次缩窗/转屏后就被永久改掉。
   */
  const applyLayoutCollapsed = useCallback((value: boolean) => {
    setCollapsedState(value);
  }, []);
  const [user, setUser] = useState(() => {
    // 从localStorage中读取用户信息
    const savedUser = localStorage.getItem('bone-user');
    if (savedUser) {
      // 刷新页面后恢复 JWT scopes，供 <Authorized> 路由守卫使用。
      persistScopesFromToken(localStorage.getItem('token'));
    }
    return savedUser ? JSON.parse(savedUser) : null;
  });
  // 主题 state 已提升至 App（见 App 注释）；保留 setTheme 别名以复用既有切换逻辑
  const setTheme = onThemeChange;
  const resolvedTheme = resolveThemeMode(theme);
  const [layoutMode, setLayoutMode] = useState<'side' | 'top' | 'mix'>('side');

  const [menuConfig, setMenuConfig] = useState<ShellMenuItem[]>([]);
  // qiankun 注册的 alive 标记（组件顶层声明，供 effect 与异步回调共用）
  const qiankunAliveRef = useRef(true);
  // P2：菜单异步加载完成后刷新服务面快照（Intent 解析只认已授权下发的菜单树）。
  useEffect(() => { ACTIVE_MENU = menuConfig; }, [menuConfig]);
  /** 微应用加载失败的归因信息（qiankun 全局错误 → UI 呈现，避免白屏无解） */
  const [subappError, setSubappError] = useState<MicroAppLoadErrorInfo | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  /**
   * 菜单里登记的按钮权限点（type=2 节点的 permission 集合）。
   * 随菜单一起下发 => 租户管理员可以在 IAM「菜单管理」里直接增删某个页面的按钮。
   */
  const [actionCodes, setActionCodes] = useState<string[]>([]);
  /** 当前登录账号的角色 code（新增 GET /api/v1/iam/me/roles）。 */
  const [roleCodes, setRoleCodes] = useState<string[]>([]);
  /** 平台管理员代操作时选定的租户（仅 JWT tenantId=0 且持 iam:tenants:read 可用）。 */
  const [actingTenantId, setActingTenantId] = useState<string | null>(() => {
    const saved = sessionStorage.getItem('bone-acting-tenant-id');
    return saved ?? null;
  });
  const [tenantOptions, setTenantOptions] = useState<{ id: string; name: string }[]>([]);
  // 后端/历史数据可能产生同名同 id 重复项；前端兜底去重，避免下拉框出现重复条目。
  const uniqueTenantOptions = useMemo(() => {
    const seen = new Set<string>();
    return tenantOptions.filter((t) => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  }, [tenantOptions]);
  // 租户视角变更后，强制微应用容器 remount，使 qiankun 子应用拿到新的 tenantId props。
  const [tenantRevision, setTenantRevision] = useState(0);
  const handleTenantChange = (tenantId: string | null) => {
    setActingTenantId(tenantId);
    if (tenantId != null) {
      sessionStorage.setItem('bone-acting-tenant-id', tenantId);
    } else {
      sessionStorage.removeItem('bone-acting-tenant-id');
    }
    setTenantRevision((n) => n + 1);
    // 广播租户变更，已挂载微应用可订阅后重算权限/重拉数据
    globalEventBus.emit('bone:tenant:change', {
      tenantId: tenantId ?? user?.tenantId ?? '0',
      previousTenantId: actingTenantId ?? user?.tenantId ?? '0',
    });
  };

  useEffect(() => {
    applyTheme(theme);
    // 仅初始化一次：随后的 theme 变化由下方 effect 处理
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * 动态菜单：按**当前租户**向 IAM 拉取菜单树（后端已完成「租户 + 角色权限码」双重过滤）。
   *
   * ⚠️ 两处不可回退的写法，都是此前「动态菜单从未生效」的根因：
   *  ① **必须自己解信封**：`createApiClient` 的响应拦截器返回的是 `ApiResponse` 本体
   *     （不是里面的 data），`await api.get(...)` 拿到的是 `{code,message,data}` 对象。
   *     旧代码写 `api.get<never, MenuNode[]>()` 再 `Array.isArray(nodes)` —— 恒为 false，
   *     于是每一次都静默回退到写死的静态菜单。
   *  ② **失败不许回退全量菜单**：空数组要显示「暂无可见菜单」，而不是偷偷把
   *     STATIC_MENU 铺出来。回退会让「租户隔离 / 角色授权」在最关键的失败时刻失效，
   *     表现却是"一切正常"，最难揪。
   */
  useEffect(() => {
    if (!user) return;
    let alive = true;
    setMenuLoading(true);
    setMenuError(null);

    const api = createApiClient('/api/v1/iam');
    const params = actingTenantId != null ? { tenantId: String(actingTenantId) } : undefined;

    api
      .get<never, { code?: number; data?: MenuNode[] }>('/menus/current', { params })
      .then((envelope) => {
        if (!alive) return;
        const nodes = envelope?.data;
        if (!Array.isArray(nodes)) {
          // 后端未就绪/返回空：同样不许回退静态菜单
          setMenuConfig([]);
          setActionCodes([]);
          return;
        }
        const actions = new Set<string>();
        const items = buildMenuFromNodes(nodes, actions);
        setMenuConfig(items);
        setActionCodes([...actions]);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        const err = e as { displayMessage?: string };
        setMenuError(err?.displayMessage ?? '菜单加载失败，请联系管理员');
        setMenuConfig([]);
        setActionCodes([]);
      })
      .finally(() => {
        if (alive) setMenuLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [user, actingTenantId]);

  /** 我的角色（自助端点，无额外权限码要求）。 */
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const api = createApiClient('/api/v1/iam');
    api
      .get<never, { data?: { code?: string }[] }>('/me/roles')
      .then((envelope) => {
        if (!alive) return;
        const rows = envelope?.data ?? [];
        setRoleCodes(rows.map((r) => r?.code).filter((c): c is string => Boolean(c)));
      })
      .catch(() => {
        if (alive) setRoleCodes([]);
      });
    return () => {
      alive = false;
    };
  }, [user]);

  /**
   * 平台管理员的「代租户视角」候选列表。
   *
   * 只有 JWT tenantId=0 且持有 `iam:tenants:read` 才拉——普通租户成员看到租户列表本身
   * 就是越权信息面；后端对 `/api/v1/iam/tenants` 也有同样的 @PreAuthorize。
   */
  const canSwitchTenant = String(user?.tenantId ?? 0) === '0' && readScopes().includes('iam:tenants:read');
  useEffect(() => {
    if (!user || !canSwitchTenant) return;
    let alive = true;
    const api = createApiClient('/api/v1/iam');
    api
      .get<never, { data?: { records?: { id?: string; name?: string }[] } }>('/tenants', {
        params: { page: '1', size: '100' },
      })
      .then((envelope) => {
        if (!alive) return;
        const records = envelope?.data?.records ?? [];
        setTenantOptions(
          records
            .map((r) => ({ id: r?.id != null ? String(r?.id) : '', name: r?.name ?? (r?.id ?? '') }))
            .filter((t) => t.id !== ''),
        );
      })
      .catch(() => {
        if (alive) setTenantOptions([]);
      });
    return () => {
      alive = false;
    };
  }, [user, canSwitchTenant]);

  /**
   * 语言切换：**不刷新页面**的热更新。
   *
   * 顺序固定：① 改 Shell 自身 state（AntD locale + 壳层文案重渲染）
   * → ② 写 localStorage（**唯一写入方**；i18next 的 LanguageDetector 是 `caches: []` 只读）
   * → ③ 切本应用 i18next 实例 → ④ 经事件总线广播，各微应用自行 changeLanguage。
   */
  const handleLocaleChange = (next: SupportedLanguage) => {
    onLocaleChange(next);
    localStorage.setItem(LOCALE_STORAGE_KEY, next);
    void i18n.changeLanguage(next);
    globalEventBus.emit('bone:theme:change', { themeMode: theme, locale: next });
    // 同步 window 上的全局上下文，供未订阅事件、直接读 window 的代码保持一致
    const ctx = (window as unknown as { __BONE_GLOBAL_CONTEXT__?: Record<string, unknown> })
      .__BONE_GLOBAL_CONTEXT__;
    (window as unknown as Record<string, unknown>).__BONE_GLOBAL_CONTEXT__ = {
      ...(ctx ?? {}),
      locale: next,
    };
  };

  useEffect(() => {
    // 将全局事件总线挂到 window，供各微应用共享同一实例后订阅
    (window as unknown as Record<string, unknown>).__BONE_EVENT_BUS__ = globalEventBus;
    // 通过 core/event-bus 跨应用广播主题/语言变更
    globalEventBus.emit('bone:theme:change', { themeMode: theme, locale });
  }, [theme, user, locale]);

  /**
   * 权限/租户快照：window 上下文的唯一组装处。
   *
   * `__BONE_GLOBAL_CONTEXT__` 是 window 上的**可变对象**，本身不触发 React 更新：
   * 只更新它，已挂载微应用里的 `<AuthButton>` 会停留在旧判定上（典型症状＝切租户后
   * 按钮该出现的不出现）。所以每次重算后必须补一次 `bone:permissions:change` 广播，
   * `usePermission()` 订阅后可重渲染。
   */
  const buildGlobalContext = useCallback(() => {
    const token = localStorage.getItem('token') || '';
    const scopedTenantId = actingTenantId ?? user?.tenantId ?? '0';
    return {
      token,
      /** ⚠ 顶层也必须放 tenantId：generator-app 是直接从这里读的，改动前它取不到。 */
      tenantId: scopedTenantId,
      user: user ? {
        id: user.id,
        username: user.username,
        realName: user.realName,
        avatarUrl: user.avatarUrl,
        tenantId: scopedTenantId,
        tenantName: user.tenantName,
        isAdmin: user.isAdmin ?? false,
      } : null,
      permissions: {
        codes: readScopes(),
        /** 角色：来自新增的 GET /api/v1/iam/me/roles（此前恒为空数组，角色信息根本没下发）。 */
        roles: roleCodes,
        /** 菜单里登记的按钮权限点（type=2 节点），租户管理员可在 IAM 菜单管理维护。 */
        actions: actionCodes,
        tenantId: scopedTenantId,
      },
      themeMode: resolveThemeMode(theme) === 'dark' ? 'dark' : 'light',
      locale,
    };
  }, [user, roleCodes, actionCodes, actingTenantId, theme, locale]);

  // 登录后始终保持 window 上下文为最新（qiankun 只在首次注册时下发 props，故此处专门同步）
  useEffect(() => {
    if (!user) return;
    (window as unknown as Record<string, unknown>).__BONE_GLOBAL_CONTEXT__ = buildGlobalContext();
    window.dispatchEvent(new CustomEvent(PERMISSIONS_CHANGE_EVENT));
  }, [user, buildGlobalContext]);

  // P1 应用 UI 清单：登录后拉取一次。后端不可用时 fetchAppManifest 自动回退内置清单，
  // 保证「已有应用照常装载」。清单不作为下方 effect 的依赖——qiankun registerMicroApps 只能注册一次。
  // P1 清单来源写入 window 供探针诊断（微应用前缀更新到模块级 ACTIVE_APP_BASES）。

  // 初始化 qiankun 微应用（登录后执行，拉到清单后仅注册一次）
  useEffect(() => {
    if (!user) return;
    // 登出/重挂载后丢弃迟到的清单回调，避免重复 registerMicroApps。
    // qiankun 注册只做一次；迟到的清单回调用下方 ref 丢弃

    const globalContext = buildGlobalContext();

    // 同时写入 window，供未通过 props 接收的微应用读取
    (window as unknown as Record<string, unknown>).__BONE_GLOBAL_CONTEXT__ = globalContext;

    // 单个应用名 → qiankun 包名（清单里 appId 是归属域，不等于构建产物 package name）。
    const appName = (id: string): string => `bone-${id === 'procure' ? 'procurement' : id}-app`;
    // env 覆盖：本地联调时允许临时指向不同端口，不必改库（生产留空即用清单值）。
    const envEntry: Record<string, string | undefined> = {
      iam: import.meta.env.VITE_IAM_APP_ENTRY,
      metadata: import.meta.env.VITE_METADATA_APP_ENTRY,
      masterdata: import.meta.env.VITE_MASTERDATA_APP_ENTRY,
      commerce: import.meta.env.VITE_COMMERCE_APP_ENTRY,
      claim: import.meta.env.VITE_CLAIM_APP_ENTRY,
      integration: import.meta.env.VITE_INTEGRATION_APP_ENTRY,
      system: import.meta.env.VITE_SYSTEM_APP_ENTRY,
      extension: import.meta.env.VITE_EXTENSION_APP_ENTRY,
      generator: import.meta.env.VITE_GENERATOR_APP_ENTRY,
      procure: import.meta.env.VITE_PROCUREMENT_APP_ENTRY,
    };

    const toMicroApp = (m: AppManifestEntry) => ({
      name: appName(m.appId),
      entry: envEntry[m.appId] || m.entry,
      container: '#subapp-viewport',
      // 理赔是 BrowserRouter：内嵌页 /sclaim/claim/* 与独立页 /sclaim/policy/detail 都由它接管。
      activeRule: m.appId === 'claim' ? [m.routeBase, '/sclaim/policy/detail'] : m.routeBase,
      props: globalContext,
    });

    void fetchAppManifest().then(({ bundle, source }) => {
      if (!qiankunAliveRef.current) return;
      (window as unknown as Record<string, unknown>).__BONE_MANIFEST_SOURCE__ = source;
      ACTIVE_APP_BASES = bundle.apps.map((m) => m.routeBase);
      if (bundle.apps.some((m) => m.appId === 'claim')) ACTIVE_APP_BASES.push('/sclaim/policy/detail');
      ACTIVE_MANIFEST = bundle.apps;
      // P2 C3：暴露统一服务面（navigation/notify/identity/telemetry/preferences）供微应用调用。
      createShellServices({
        menuConfig: ACTIVE_MENU,
        manifestApps: ACTIVE_MANIFEST,
        navigateTo: (target) => ACTIVE_NAVIGATE?.(target),
        notify: (msg, level) => {
          if (level === 'error') messageApi.error(msg);
          else if (level === 'success') messageApi.success(msg);
          else if (level === 'warn') messageApi.warning(msg);
          else messageApi.info(msg);
        },
      });
      const microApps = bundle.apps.map(toMicroApp);
      registerMicroApps(microApps);
      addGlobalUncaughtErrorHandler((event: Event | string) => {
        console.error('[qiankun] 微应用加载异常:', event);
        const raw =
          typeof event === 'string' ? event : ((event as ErrorEvent)?.message ?? String(event));
        if (!/application '|died in status|Loading chunk/i.test(raw)) return;
        const app = raw.match(/application '([^']+)'/)?.[1] ?? '';
        const entry = microApps.find((m) => m.name === app)?.entry ?? '';
        const cause =
          raw.match(/(Failed to fetch|NetworkError[^,)]*|Loading chunk \d+ failed[^,)]*|Unexpected token[^,)]*)/)?.[1] ??
          raw.slice(0, 120);
        setSubappError({ app, entry, reason: cause });
      });
      startQiankun({
        // prefetch 'all' 会同步加载全部微应用（即使容器已常驻），无谓带宽/内存且失败难归因。
        // 保持按需：用户点到对应菜单才加载。
        prefetch: false,
        sandbox: {
          strictStyleIsolation: false,
          experimentalStyleIsolation: true,
        },
      });
    });

    // 监听微应用发出的认证过期事件，统一由 Shell 处理登出
    const handleAuthExpired = () => {
      setUser(null);
      localStorage.removeItem('bone-user');
      localStorage.removeItem('token');
      localStorage.removeItem('username');
      delete (window as unknown as Record<string, string>).__BONE_TOKEN__;
      clearScopes();
    };
    window.addEventListener('bone:auth:expired', handleAuthExpired);

    return () => {
      qiankunAliveRef.current = false;
      window.removeEventListener('bone:auth:expired', handleAuthExpired);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const toggleTheme = () => {
    const cycle: Theme[] = ['system', 'light', 'dark'];
    const next = cycle[(cycle.indexOf(theme) + 1) % cycle.length];
    setTheme(next);
  };

  // 切换布局模式
  const toggleLayoutMode = () => {
    const modes = ['side', 'top', 'mix'] as const;
    const currentIndex = modes.indexOf(layoutMode);
    const nextIndex = (currentIndex + 1) % modes.length;
    setLayoutMode(modes[nextIndex]);
  };

  // ⚠️ 原「本地菜单开关」（updateMenuConfig + filterEnabled(`enabled`)）已随动态菜单一并删除：
  // 菜单可见性现在是 IAM 的职责（租户 + 角色授权），壳层再留一套本地开关只会製造
  // 「用户在壳层关掉某菜单，刷新后又出现」的假控制感 —— 那是典型的假门禁，宁可没有。

  // 登录处理
  const [requirePasswordChange, setRequirePasswordChange] = useState(false);

  const handleLogin = async (values: { username: string; password: string }): Promise<void> => {
    // 说明：这里先打通最小闭环（主应用登录 -> token 落地 -> 进入 IAM 微应用）
    setRequirePasswordChange(false);
    try {
      const resp = await axios.post('/api/v1/iam/login', {
        username: values.username,
        password: values.password,
      });
      if (resp?.data?.code !== 200) {
        messageApi.error(resp?.data?.message || '登录失败');
        return;
      }
      const token = resp.data.data?.token;
      const username = resp.data.data?.account?.username || values.username;
      if (token) {
        localStorage.setItem('token', token);
        // 同时写入 window 全局变量，确保 qiankun 沙箱中的微应用也能读取
        (window as unknown as Record<string, string>).__BONE_TOKEN__ = token;
        // 解析 JWT scopes 落地缓存，供 <Authorized> 路由守卫使用（详设 §5.0）。
        persistScopesFromToken(token);
      }
      localStorage.setItem('username', username);

      const account = resp.data.data?.account || {};
      const userInfo = {
        id: account.id,
        username: account.username || username,
        realName: account.realName || username,
        avatarUrl: account.avatarUrl || null,
        tenantId: account.tenantId ?? '0',
        tenantName: account.tenantName || '',
        isAdmin: account.isAdmin ?? false,
        name: username,
        forceChangePassword: false,
      };
      setUser(userInfo);
      localStorage.setItem('bone-user', JSON.stringify(userInfo));
      messageApi.success('登录成功');
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      messageApi.error(err?.response?.data?.message || '登录失败，请检查用户名或密码');
    }
  };

  // 退出登录
  const handleLogout = async () => {
    try {
      await axios.post('/api/v1/iam/logout');
    } catch {
      // JWT 模式下后端可无状态，失败也不影响前端清理
    } finally {
      setUser(null);
      localStorage.removeItem('bone-user');
      localStorage.removeItem('token');
      localStorage.removeItem('username');
      delete (window as unknown as Record<string, string>).__BONE_TOKEN__;
      clearScopes();
      messageApi.success('退出登录成功');
    }
  };

  // 处理叶子菜单点击的跳转逻辑
  const handleMenuClick = (info: { key: string }, navigate: (path: string) => void) => {
    const findItemByKey = (items: ShellMenuItem[]): ShellMenuItem | undefined => {
      for (const item of items) {
        if (item.key === info.key) return item;
        if (item.children) {
          const found = findItemByKey(item.children);
          if (found) return found;
        }
      }
      return undefined;
    };
    const item = findItemByKey(menuConfig);
    if (item?.path) {
      // 字符串形式导航：HashRouter 微应用得到 `/iam#/accounts`，BrowserRouter 的
      // 理赔页得到整段 `/sclaim/claim/pre-exam`。拼装口径唯一真源在 menuItems.menuTarget。
      navigate(menuTarget(item));
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, toggleTheme }}>
      <LayoutContext.Provider value={{ layoutMode, toggleLayoutMode }}>
        <div className={`app-container ${resolvedTheme}`}>
          {/* v7_startTransition / v7_relativeSplatPath：提前 opt-in React Router v7 行为，
                  消除每次启动必打的 2 条 future flag 警告（2026-10-02 UI 巡检实测）。
                  两者均为 v7 的向后兼容默认值，语义不变。 */}
          <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            {!user ? (
              <LoginPage
                onLogin={handleLogin}
                requirePasswordChange={requirePasswordChange}
                onPasswordChange={() => {
                  messageApi.success('密码修改成功，请重新登录');
                  setRequirePasswordChange(false);
                }}
              />
            ) : (
              <MainLayout
                collapsed={collapsed}
                setCollapsed={setCollapsed}
                onLayoutCollapse={applyLayoutCollapsed}
                resolvedTheme={resolvedTheme}
                layoutMode={layoutMode}
                menuConfig={menuConfig}
                menuLoading={menuLoading}
                menuError={menuError}
                canSwitchTenant={canSwitchTenant}
                tenantOptions={uniqueTenantOptions}
                actingTenantId={actingTenantId}
                onTenantChange={handleTenantChange}
                tenantRevision={tenantRevision}
                handleMenuClick={handleMenuClick}
                handleLogout={handleLogout}
                user={user}
                theme={theme}
                toggleTheme={toggleTheme}
                toggleLayoutMode={toggleLayoutMode}
                locale={locale}
                onLocaleChange={handleLocaleChange}
                subappError={subappError}
                onSubappErrorClear={() => setSubappError(null)}
              />
            )}
          </Router>
        </div>
      </LayoutContext.Provider>
    </ThemeContext.Provider>
  );
}

// 主布局组件（放在 Router 内部以便使用 useNavigate/useLocation）
interface MainLayoutProps {
  collapsed: boolean;
  setCollapsed: (value: boolean) => void;
  /** 布局强制收起/展开（断点切换）：不写用户偏好，与 setCollapsed 区分。 */
  onLayoutCollapse: (value: boolean) => void;
  resolvedTheme: 'light' | 'dark';
  layoutMode: 'side' | 'top' | 'mix';
  menuConfig: ShellMenuItem[];
  /** 菜单首屏加载中：需要显式 loading，避免"空白侧边栏"被误判成"我没有任何权限"。 */
  menuLoading: boolean;
  /** 菜单拉取失败信息（非空时展示告警而非空菜单）。 */
  menuError: string | null;
  /** 是否允许切换租户视角（平台租户 + iam:tenants:read）。 */
  canSwitchTenant: boolean;
  tenantOptions: { id: string; name: string }[];
  actingTenantId: string | null;
  onTenantChange: (tenantId: string | null) => void;
  /** 租户视角 revision，变更时强制微应用容器 remount。 */
  tenantRevision: number;
  handleMenuClick: (info: { key: string }, navigate: (path: string) => void) => void;
  handleLogout: () => void;
  user: { id?: string; name: string } | null;
  theme: Theme;
  toggleTheme: () => void;
  toggleLayoutMode: () => void;
  locale: SupportedLanguage;
  onLocaleChange: (next: SupportedLanguage) => void;
  /** 微应用加载失败的归因信息（非空时内容区展示归因面板，而非白屏）。 */
  subappError: MicroAppLoadErrorInfo | null;
  /** 清除上一轮的加载失败态（切换微应用路由时调用）。 */
  onSubappErrorClear: () => void;
}

function MainLayout(props: MainLayoutProps): JSX.Element {
  const {
    collapsed, setCollapsed, onLayoutCollapse, resolvedTheme, layoutMode,
    menuConfig, menuLoading, menuError, canSwitchTenant,
    tenantOptions, actingTenantId, onTenantChange, tenantRevision,
    handleMenuClick,
    handleLogout, user, theme, toggleTheme,
    locale, onLocaleChange,
    subappError, onSubappErrorClear,
  } = props;
  // 租户视角变更后 remount 微应用容器，确保 qiankun 子应用拿到最新 tenantId。
  const microAppMountKey = String(tenantRevision);
  const navigate = useNavigate();
  const location = useLocation();
  // P2：把 react-router navigate 暴露给模块级服务面（Intent/Shell Services 跨应用跳转用）。
  useEffect(() => { ACTIVE_NAVIGATE = navigate; return () => { ACTIVE_NAVIGATE = null; }; }, [navigate]);

  /**
   * 窄屏（<992px）导航 = 覆盖式抽屉。
   * antd 的断点收起只把 Sider 宽度压到 0，菜单仍在 Tab 序列里，键盘用户会
   * Tab 进看不见的链接。这里跟踪断点，收起态给 Sider 置 inert。
   */
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 991px)').matches,
  );
  const siderRef = useRef<HTMLDivElement>(null);
  const navToggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 991px)');
    // 只同步断点，不动 collapsed：首帧的 collapsed 已在 useState 初始化时按断点定好，
    // 这里再写一次会把刚从 localStorage 读出的偏好覆盖成 "宽屏未收起"。
    setNarrow(mq.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setNarrow(event.matches);
      // 断点真正变化时才调整布局：切到窄屏 = 抽屉收起；切回宽屏 = 恢复常驻侧栏
      onLayoutCollapse(event.matches);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [onLayoutCollapse]);

  // 收起态对键盘与读屏不可达；展开时恢复
  useEffect(() => {
    const node = siderRef.current;
    if (!node) return;
    if (narrow && collapsed) node.setAttribute('inert', '');
    else node.removeAttribute('inert');
  }, [narrow, collapsed]);

  // Esc 收起窄屏导航并交还焦点（披露式导航，不做焦点陷阱）
  useEffect(() => {
    if (!narrow || collapsed) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setCollapsed(true);
      navToggleRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [narrow, collapsed, setCollapsed]);

  // SynapClaim 规范独立页：/sclaim/claim/detail?... 或 /sclaim/policy/detail?... 由新标签页打开，
  // 只渲染微应用内容区——无侧栏、无顶栏、无 Content 边距（对标旧理赔 claimDetail 独立页）。
  const isStandalonePage = isStandalonePath(location.pathname);

  // 当前路径是否为微应用路由（与下方 Routes 中的微应用路由前缀一一对应）。
  // 用于控制常驻容器的显隐——见 microAppViewport 处的竞态修复说明。
  // 微应用路由前缀来自清单（P1）：新增应用无需在此登记。清单未到达时用内置兜底，
  // 与 fetchAppManifest 的 FALLBACK 同源，避免首屏容器显隐闪断。
  const isMicroAppPath = ACTIVE_APP_BASES.some(
    (base) => location.pathname === base || location.pathname.startsWith(`${base}/`),
  );

  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifSeq, setNotifSeq] = useState(0);

  // 切换微应用路由后清空上一次的加载失败态（避免错误提示跨页面残留）
  useEffect(() => {
    onSubappErrorClear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // 点击铃铛标已读后刷新红点计数（归属由后端从 JWT 解析，前端不传 userId）
  const refreshUnread = () => {
    notificationService.getUnreadCount().then(setUnreadCount).catch(() => {});
  };

  // 拉取通知未读计数（对齐后端 /messages/unread-count，失败回退 0）
  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    const load = () =>
      notificationService
        .getUnreadCount()
        .then((n) => alive && setUnreadCount(n))
        .catch(() => alive && setUnreadCount(0));
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [user]);


  // 基于当前 pathname + hash 计算 selectedKey 和 openKey
  //
  // 两个必须递归整棵树的��由：
  //  1. 菜单 key 是**后端节点 id**（如 910000000000000001），不是前端字面量；
  //  2. 「首页仪表盘」是**顶层叶子**（path=/），不在任何分组的 children 里。
  // 旧实现把首页硬编码成字面量 'dashboard'，且只遍历 group.children
  // ⇒ 选中态永远匹配不到，菜单高亮从不亮起（已修复，勿回退）。
  const { selectedKey, ancestorKeys } = useMemo(() => {
    const { pathname, hash } = location;
    // '#/audit-logs'.replace('#','') = '/audit-logs'（'#' 后本就带 '/'），直接与 child.hash 比较
    const currentHash = hash.replace('#', '');
    let sKey = '';
    let chain: string[] = [];

    /**
     * 祖先链 = 叶子到根的**完整** key 路径，用于自动展开。
     *
     * <p>只取最外层是不够的：侧栏渲染的是「单一目录省略」后的树
     * （全量 智能理赔 → 作业 → 初审工作台，省略成 作业 → 初审工作台）。
     * 拿全量树的最外层 key 去开侧栏，匹配不到任何一个已渲染节点，
     * 于是深层页面直达或刷新后，选中项静默藏在折叠的段里（2026-12-04 实测 0 个可见选中项）。
     *
     * <p>多给几个 key 是安全的：antd 忽略不存在的 openKey，而少给会直接丢展开态。
     */
    const walk = (items: ShellMenuItem[], acc: string[]): boolean => {
      for (const item of items) {
        if (item.children && item.children.length > 0) {
          if (walk(item.children, [...acc, item.key])) return true;
          continue;
        }
        if (item.path !== pathname) continue;
        if (item.hash) {
          if (item.hash === currentHash) {
            sKey = item.key;
            chain = acc;
            return true;
          }
        } else if (!sKey) {
          // 同 path 但无 hash：取第一个命中作为回退（动态路由 / 无 hash 叶子）
          sKey = item.key;
          chain = acc;
        }
      }
      return false;
    };
    walk(menuConfig, []);
    return { selectedKey: sKey, ancestorKeys: chain };
  }, [location, menuConfig]);

  // 顶栏页面标题：随路由实时计算（叶子 = path+hash 双匹配；同 path 无 hash 的动态叶子回退第一个）
  const pageTitle = useMemo(() => {
    const { pathname, hash } = location;
    if (pathname === '/profile') return '个人中心';
    // 平台管理（Setup）不在业务菜单树里，自报位置
    if (pathname === ADMIN_CONSOLE_PATH || pathname.startsWith(`${ADMIN_CONSOLE_PATH}/`)) {
      return '平台管理';
    }
    // Agent 协作台不在 IAM 菜单树里（平台内置入口），顶栏必须自报位置，否则回退成
    // 「BONE 平台控制台」，用户不知道自己在哪个子页（Nielsen #1）。
    if (pathname.startsWith('/agent-studio')) {
      if (pathname === '/agent-studio/tools') return '工具注册表';
      if (pathname === '/agent-studio/guard') return '权限与护栏';
      if (pathname === '/agent-studio/runtime') return '运行态持久化';
      if (pathname === '/agent-studio/flows') return '业务闭环';
      if (pathname === '/agent-studio/evidence') return '证据与评测';
      if (pathname === '/agent-studio/intent') return '目标输入';
      return 'Agent 协作会话';
    }
    const currentHash = hash.replace('#', '');
    // hidden 的 My Home / case record / 案件速查不在 IAM 菜单树里，顶栏若回退成
    // 「BONE 平台控制台」用户就不知道自己在哪（Nielsen #1 Visibility of system status）。
    // 这里只补标题，不改菜单数据与选中态 —— 零门禁风险。
    // 必须按完整短路径匹配：startsWith('/case') 会把 '/case-query' 误判成案件 360。
    if (pathname === `${CLAIM_MENU_PREFIX}/workbench`) return '我的工作台';
    if (pathname === `${CLAIM_MENU_PREFIX}/case`) return '案件 360';
    if (pathname === `${CLAIM_MENU_PREFIX}/case-query`) return '案件查询';
    const walk = (items: ShellMenuItem[]): string => {
      let fallback = '';
      for (const item of items) {
        if (item.children && item.children.length > 0) {
          const found = walk(item.children);
          if (found) return found;
          continue;
        }
        if (item.path !== pathname) continue;
        if (item.hash) {
          if (item.hash === currentHash) return item.label;
        } else if (!fallback) {
          fallback = item.label;
        }
      }
      return fallback;
    };
    return walk(menuConfig);
  }, [location, menuConfig]);

  /**
   * 九宫格启动器的磁贴清单 —— 从当前用户自己的菜单树按 `appId` 归纳。
   *
   * 与菜单同一次下发（服务端按租户 + 角色过滤），前端不再二次判断权限，
   * 避免「磁贴可见但点进去 403」的假授权。内置项只有 Agent 协作台（不走 IAM 菜单树）。
   */
  const launcherApps = useMemo(
    () => [AGENT_LAUNCHER_APP, ...buildLauncherApps(menuConfig)],
    [menuConfig],
  );

  /**
   * 是否有平台管理权限 —— 判据是「菜单里有没有平台域节点」，不额外查权限码。
   *
   * 菜单本身已按租户 + 角色在服务端裁剪，再写一个 hasRole('ADMIN') 就是第二份真源：
   * 两者一旦不一致，就会出现「侧栏有入口、点进去全空」或「有权限但看不到入口」。
   */
  const hasPlatformAccess = useMemo(
    () => splitByPlatform(menuConfig).platform.length > 0,
    [menuConfig],
  );

  // 初始化展开父分组：把选中项的整条祖先链并进 openKeys
  useEffect(() => {
    setOpenKeys((prev) => {
      if (ancestorKeys.length === 0) return [];
      // 合并而不是覆盖：用户在别的分组里手动展开的节点，不该因为切页被清掉
      const merged = Array.from(new Set([...prev, ...ancestorKeys]));
      return merged.length === prev.length ? prev : merged;
    });
  }, [ancestorKeys]);

  /**
   * 顶部横向菜单（`layoutMode === 'top'`）与侧栏共用同一份菜单树构建逻辑。
   *
   * 一级按 `workspace`（岗位工作区）分成**常驻可见**的分组标题：用 antd
   * `type: 'group'`（MenuItemGroup）而不是折叠 SubMenu —— 子项仍以 `.ant-menu-item`
   * 直接渲染、默认全部可见可点。依据 NN/g 隐藏导航实测（隐藏后使用率 48–50% → 27%、
   * 任务时间 +39%）与单导航探针「菜单项可见 + 逐个点击」判据。
   *
   * 分类信息（workspace / layer / appId / intent）由 IAM 菜单表下发，前端不再硬编码任何
   * 业务域分组 —— 新增归属域不需要改这里。
   */
  // 侧栏因为要叠加筛选高亮与置顶按钮，自己调 buildShellMenuItems 并传入额外参数。
  const menuItems = buildShellMenuItems(menuConfig);

  const onMenuClick = (info: { key: string }) => {
    handleMenuClick(info, navigate);
  };

  const onOpenChange = (keys: string[]) => {
    // 手风琴效果：一次只展开一个分组
    const newOpenKeys = keys.filter(k => !openKeys.includes(k));
    if (newOpenKeys.length > 0) {
      setOpenKeys(newOpenKeys);
    } else {
      setOpenKeys(keys);
    }
  };

  // 微应用容器 + 加载失败归因层。
  // ⚠ 容器 div 必须**始终存在**：qiankun 找不到 #subapp-viewport 会直接报
  // 「container not existed」而挂载失败，故失败提示只能作为覆盖层，不能替代容器。
  //
  // 🐛 竞态修复（2026-11-12）：容器原先作为 <Route element> 渲染在微应用路由里，
  // 登录后停在 `/`（仪表盘）时容器不在 DOM —— 首次点击微应用菜单时
  // 「Router 导航 → qiankun 触发加载」与「React 提交渲染容器」存在竞态，
  // qiankun 偶发在容器挂载前查询 #subapp-viewport，抛
  // 「Target container with #subapp-viewport not existed」→ 应用 LOADING_SOURCE_CODE
  // 死亡 → 白屏（扩展点目录页 3/3 复现）。修复：容器无条件常驻本组件，
  // 仅按路由切换 display，微应用路由 element 置 null（路由仍需保留以拦截 `*` 重定向）。
  const microAppViewport = (
    <div className="subapp-host" style={{ display: isMicroAppPath ? 'block' : 'none' }}>
      <MicroAppErrorBoundary key={microAppMountKey}>
        <div id="subapp-viewport" />
        {subappError && (
          <MicroAppLoadError info={subappError} onRetry={() => window.location.reload()} />
        )}
      </MicroAppErrorBoundary>
    </div>
  );

  // 独立页模式提前返回：所有 hooks 与 microAppViewport 均已就绪，此处只换布局外壳。
  if (isStandalonePage) {
    return (
      <Layout style={{ minHeight: '100vh', background: 'transparent' }}>
        <Content style={{ margin: 0, padding: 0 }}>{microAppViewport}</Content>
      </Layout>
    );
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {/* WCAG 2.4.1：键盘用户第一个 Tab 就能跳过导航直达主内容 */}
      <SkipLink targetId="shell-main" />
      {/* WCAG 4.1.3：SPA 切路由本身不触发朗读，用 aria-live 播报页面名并把焦点交给主区 */}
      <RouteAnnouncer
        message={pageTitle ? `${pageTitle} · 页面已切换` : ''}
        focusTargetId="shell-main"
      />
      {layoutMode !== 'top' && (
        <Sider
          ref={siderRef}
          id="shell-nav"
          aria-label="应用导航"
          className={`shell-sider${narrow && !collapsed ? ' shell-nav-open' : ''}`}
          collapsible
          collapsed={collapsed}
          collapsedWidth={narrow ? 0 : 80}
          trigger={null}
          onCollapse={(value) => setCollapsed(value)}
          theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
        >
          <div className="logo">
            <div className="brand-chip logo-icon">
              <BrandMark />
            </div>
            {!collapsed && (
              <div className="logo-text">
                <span className="main">
                  BONE
                  <span className="logo-version">v5</span>
                </span>
                <span className="sub">一次构建，处处原生</span>
              </div>
            )}
          </div>
          <SideNav
            collapsed={collapsed}
            onExpandRequest={() => setCollapsed(false)}
            onToggleCollapse={() => setCollapsed(!collapsed)}
            menuConfig={menuConfig}
            menuLoading={menuLoading}
            menuError={menuError}
            selectedKey={selectedKey}
            openKeys={openKeys}
            onOpenChange={onOpenChange}
            onMenuClick={onMenuClick}
            onNavigate={navigate}
            theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
            apps={launcherApps}
            currentPath={location.pathname}          />
        </Sider>
      )}
      {layoutMode !== 'top' && narrow && !collapsed && (
        <div className="shell-nav-mask" aria-hidden="true" onClick={() => setCollapsed(true)} />
      )}
      <Layout className={`site-layout ${collapsed ? 'sider-collapsed' : ''}`}>
        <Header
          className={`site-layout-background shell-header ${resolvedTheme === 'dark' ? 'dark-header' : ''}`}
          style={{ padding: 0 }}
        >
          <div className="header-left">
            {/* 窄屏导航开关：披露式，不设 aria-modal；Esc / 遮罩收起后焦点回到这里 */}
            {layoutMode !== 'top' && (
              <button
                ref={navToggleRef}
                type="button"
                className="shell-nav-toggle"
                aria-label={collapsed ? '打开导航菜单' : '关闭导航菜单'}
                aria-expanded={!collapsed}
                aria-controls="shell-nav"
                onClick={() => setCollapsed(!collapsed)}
              >
                <MenuOutlined />
              </button>
            )}
            {layoutMode === 'top' ? (
              <Menu
                theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
                mode="horizontal"
                selectedKeys={[selectedKey]}
                openKeys={openKeys}
                onOpenChange={onOpenChange}
                onClick={onMenuClick}
                style={{ lineHeight: '56px' }}
                items={menuItems}
              />
            ) : (
              <div className="page-title">
                {pageTitle || 'BONE 平台控制台'}
              </div>
            )}
          </div>
          <div className="header-right">
            {/* 九宫格启动器：磁贴从授权菜单树按 appId 归纳，Agent 磁贴带「AI Agent」层级标识 */}
            <AppLauncher
              apps={launcherApps}
              currentPath={location.pathname}
              onNavigate={(target) => navigate(target)}
            />
            {/* 平台管理（Setup）：58 个平台域页面不进业务导航，从这里进。
                只在有平台域菜单时渲染 —— 普通业务岗一个像素都看不到（对标 Salesforce 齿轮）。 */}
            {hasPlatformAccess && (
              <Tooltip title="平台管理：治理 / 数据 / 能力 / 研发工具">
                <button
                  type="button"
                  className={`header-button${location.pathname.startsWith(ADMIN_CONSOLE_PATH) ? ' on' : ''}`}
                  onClick={() => navigate(ADMIN_CONSOLE_PATH)}
                  aria-label="打开平台管理"
                  aria-current={
                    location.pathname.startsWith(ADMIN_CONSOLE_PATH) ? 'page' : undefined
                  }
                >
                  <SettingOutlined style={{ fontSize: 15 }} />
                </button>
              </Tooltip>
            )}
            {/* Agent 协作台常驻入口（三处入口之一，另两处：九宫格磁贴、控制台快捷入口）。
                平台内置能力，不走 IAM 菜单树，因此不参与菜单选中态。 */}
            <Tooltip title="Agent 协作台：结构化事件流 · 写操作闸门">
              <button
                type="button"
                className={`header-agent-btn${location.pathname.startsWith('/agent-studio') ? ' on' : ''}`}
                onClick={() => navigate('/agent-studio/studio')}
                aria-label="打开 Agent 协作台"
                aria-current={location.pathname.startsWith('/agent-studio') ? 'page' : undefined}
              >
                <RobotOutlined style={{ fontSize: 15 }} />
                <span className="header-agent-text">Agent 协作</span>
              </button>
            </Tooltip>
            {/* 就地 AI 输入（v9 · Copilot Agent Mode）：在当前业务页面直接下达目标，
                自动带入路由推断的上下文。与「Agent 协作台」跳转入口分工：这里是输入界面，那里是事件流演示。 */}
            <ContextualAiInput pathname={location.pathname} />
            {/* Fiori shell bar：enterprise search 与通知并列常驻。结果只用 IAM 已下发的可见菜单。 */}
            <CommandPalette menuConfig={menuConfig} onNavigate={(target) => navigate(target)} />
            <Popover
              open={notifOpen}
              onOpenChange={(o) => {
                setNotifOpen(o);
                if (o) setNotifSeq((s) => s + 1);
              }}
              trigger="click"
              placement="bottomRight"
              arrow={{ pointAtCenter: true }}
              content={
                user?.id ? (
                  <NotificationPanel key={notifSeq} onUnreadChange={refreshUnread} />
                ) : null
              }
            >
              <Button type="text" className="header-button notification-btn">
                <Badge count={unreadCount} size="small">
                  <BellOutlined style={{ fontSize: 15 }} />
                </Badge>
              </Button>
            </Popover>
            <Tooltip title={`切换主题（当前：${themePreferenceLabel(theme)}）`}>
              <Button
                type="text"
                icon={resolvedTheme === 'light' ? <MoonOutlined /> : <SunOutlined />}
                aria-label={`切换主题（当前：${themePreferenceLabel(theme)}）`}
                onClick={toggleTheme}
                className="header-button"
              />
            </Tooltip>
            {/* 语言切换：中/英一键切换，热更新不刷新页面（i18n 方案 §5.5.3） */}
            <Tooltip title={locale === 'en-US' ? 'Switch to Chinese' : '切换为英文'}>
              <Button
                type="text"
                className="header-button"
                onClick={() => onLocaleChange(locale === 'en-US' ? 'zh-CN' : 'en-US')}
              >
                {locale === 'en-US' ? 'EN' : '中'}
              </Button>
            </Tooltip>
            {canSwitchTenant && (
              <Tooltip title="切换租户视角：以目标租户的菜单与权限重新加载">
                <Select
                  size="small"
                  className="tenant-switcher"
                  prefix={<ApartmentOutlined className="tenant-switcher-prefix" />}
                  placeholder="平台视角"
                  value={actingTenantId ?? undefined}
                  allowClear={{ clearIcon: <span /> }}
                  onClear={() => onTenantChange(null)}
                  onChange={(v) => onTenantChange(v == null ? null : String(v))}
                  popupMatchSelectWidth={false}
                  options={tenantOptions.map((t) => ({ value: t.id, label: t.name }))}
                />
              </Tooltip>
            )}
            <Dropdown menu={{ items: userMenu(handleLogout, () => navigate('/profile')) }} placement="bottomRight">
              <Button type="text" className="user-button">
                <Avatar size="small" icon={<UserOutlined />} />
                <span className="user-name">{user?.name}</span>
                <DownOutlined className="user-caret" />
              </Button>
            </Dropdown>
          </div>
        </Header>
        <Content
          id="shell-main"
          tabIndex={-1}
          className={`site-layout-background ${resolvedTheme === 'dark' ? 'dark-content' : ''}`}
          style={{
            margin: '24px 16px',
            padding: 24,
            minHeight: 280,
          }}
        >
          {/* qiankun 微应用挂载容器：无条件常驻 DOM（display 按路由切换）。
              ⚠ 不能放进 <Route element>：登录后停在 `/` 时容器不在 DOM，
              首次点微应用菜单会与 React 渲染竞态，qiankun 报
              「Target container with #subapp-viewport not existed」→ 白屏。
              ⚠ 不做 SYS_CONSOLE_READ 门禁——租户管理员只有 iam:* 作用域，包一层控制台权限码
              会把整个微前端挡成 403。登录态由 App 级 user 判空保证；
              真实授权 = 后端 @PreAuthorize + 子应用内路由守卫。 */}
          {microAppViewport}
          <Routes>
            <Route
              path="/"
              element={
                <Authorized required={PermissionCodes.SYS_CONSOLE_READ}>
                  <DashboardPage menuConfig={menuConfig} />
                </Authorized>
              }
            />
            <Route
              path="/profile"
              element={
                <Authorized required={PermissionCodes.SYS_CONSOLE_READ}>
                  <ProfilePage user={user} />
                </Authorized>
              }
            />
            {/* 微应用路由：容器已常驻（见上方 microAppViewport），这里 element 置 null
                只负责「吃掉」路径，防止命中下方 `*` 被 Navigate 回首页导致
                qiankun activeRule 失活。路由必须逐条保留，不能用通配。 */}
            <Route path="/iam/*" element={null} />
            <Route path="/metadata/*" element={null} />
            <Route path="/masterdata/*" element={null} />
            <Route path="/commerce/*" element={null} />
            <Route path="/integration/*" element={null} />
            <Route path="/system/*" element={null} />
            {/* 智能理赔（bone-claim-app）：SynapClaim 规范下内嵌菜单页与案件详情独立页
                都在 /sclaim/claim/* 下。缺此路由时命中 `*` 被静默送回首页（菜单可见也点不开）。 */}
            <Route path="/sclaim/claim/*" element={null} />
            {/* SynapClaim 保单详情独立页（新标签页）：无 shell 导航，见 MainLayout 的 isStandalonePage。 */}
            <Route path="/sclaim/policy/detail" element={null} />
            <Route path="/extension/*" element={null} />
            <Route path="/generator/*" element={null} />
            {/* 采购平台（bone-procurement-app，2026-11-17）：缺此路由 /procurement/*
                命中 `*` 被静默送回首页（与 claim 同类事故）。 */}
            <Route path="/procurement/*" element={null} />
            {/* Agent 协作台（v5）：三页共享一个前缀，深链 / 刷新可直接恢复到当前页。
                ⚠ 不包 SYS_CONSOLE_READ：它会挡掉只有 iam:* 作用域的租户管理员（同下方微前端注释）。
                演示数据无副作用，真实授权由后续工具注册表 + 网关工具调用落地时再收口。 */}
            {/* 平台管理（Setup）：聚合页按域列出平台域入口，条目全部来自 IAM 菜单树。
                ⚠ 不包 Authorized：权限已由「菜单里有没有平台域节点」决定（见 hasPlatformAccess），
                再叠一层权限码等于第二份真源。 */}
            <Route
              path="/admin/*"
              element={<AdminConsolePage menuConfig={menuConfig} onNavigate={navigate} />}
            />
            <Route path="/agent-studio" element={<AgentStudioPage />} />
            <Route path="/agent-studio/studio" element={<AgentStudioPage />} />
            <Route path="/agent-studio/tools" element={<ToolRegistryPage />} />
            <Route path="/agent-studio/guard" element={<GuardrailsPage />} />
            {/* v6 纵深页：运行态 / 业务闭环 / 证据评测，与 v5 三页共享前缀与深链恢复 */}
            <Route path="/agent-studio/runtime" element={<RuntimePage />} />
            <Route path="/agent-studio/flows" element={<FlowsPage />} />
            <Route path="/agent-studio/evidence" element={<EvidencePage />} />
            {/* v8：受控目标输入界面，与预置脚本演示会话页并存 */}
            <Route path="/agent-studio/intent" element={<IntentInputPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Content>
      </Layout>
    </Layout>
  );
}

interface LoginPageProps {
  onLogin: (values: { username: string; password: string }) => void | Promise<void>;
  requirePasswordChange: boolean;
  onPasswordChange: (newPassword: string) => void;
}

function LoginPage({ onLogin, requirePasswordChange, onPasswordChange }: LoginPageProps): JSX.Element {
  const [form] = Form.useForm();
  const { resolvedTheme } = useContext(ThemeContext);

  useEffect(() => {
    form.setFieldsValue({
      username: '',
      password: ''
    });
  }, [form]);

  const handleSubmit = (values: { username: string; password: string }): void => {
    onLogin(values);
  };

  if (requirePasswordChange) {
    return (
      <PasswordChangePage theme={resolvedTheme} onPasswordChange={onPasswordChange} />
    );
  }

  return (
    <div className={`login-container ${resolvedTheme}`}>
      <div className="login-brand">
        <div className="brand-chip">
          <BrandMark size={26} />
        </div>
        <div className="login-brand-text">
          <span className="main">BONE</span>
          <span className="sub">一次构建，处处原生</span>
        </div>
      </div>
      <Card className="login-card" title="登录">
        <Form
          form={form}
          onFinish={handleSubmit}
          layout="vertical"
        >
          <Form.Item
            name="username"
            label="用户名"
            rules={[{ required: true, message: '请输入用户名' }]}
          >
            <Input prefix={<UserOutlined />} placeholder="请输入用户名" />
          </Form.Item>
          <Form.Item
            name="password"
            label="密码"
            rules={[{ required: true, message: '请输入密码' }]}
          >
            <Password prefix={<LockOutlined />} placeholder="请输入密码" />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" className="login-button">
              登录
            </Button>
          </Form.Item>
        </Form>
      </Card>
    </div>
  );
}

interface PasswordChangePageProps {
  theme: 'light' | 'dark';
  onPasswordChange: (newPassword: string) => void;
}

function PasswordChangePage({ theme, onPasswordChange }: PasswordChangePageProps): JSX.Element {
  const { message: messageApi } = AntdApp.useApp();
  const [form] = Form.useForm();

  const handleSubmit = (values: { newPassword: string; confirmPassword: string }): void => {
    if (values.newPassword !== values.confirmPassword) {
      messageApi.error('两次输入的密码不一致');
      return;
    }
    if (values.newPassword.length < 6) {
      messageApi.error('密码长度至少6位');
      return;
    }
    onPasswordChange(values.newPassword);
  };

  return (
    <div className={`login-container ${theme}`}>
      <Card className="login-card" title="首次登录 - 修改默认密码">
        <p style={{ marginBottom: 16, color: '#ff4d4f' }}>
          为了账号安全，首次登录请修改默认密码
        </p>
        <Form
          form={form}
          onFinish={handleSubmit}
          layout="vertical"
        >
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[{ required: true, message: '请输入新密码' }]}
          >
            <Password prefix={<LockOutlined />} placeholder="请输入新密码" />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label="确认新密码"
            rules={[{ required: true, message: '请确认新密码' }]}
          >
            <Password prefix={<LockOutlined />} placeholder="请确认新密码" />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" className="login-button">
              确认修改
            </Button>
          </Form.Item>
        </Form>
      </Card>
    </div>
  );
}

function userMenu(onLogout: () => void, onProfile: () => void): Array<{ key: string; icon: JSX.Element; label: string; onClick?: () => void }> {
  return [
    {
      key: 'profile',
      icon: <UserOutlined />,
      label: '个人中心',
      onClick: onProfile,
    },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: '退出登录',
      onClick: onLogout,
    },
  ];
}

/** 微应用加载错误边界，防止子应用异常导致整个 Shell 崩溃 */
interface MicroAppErrorBoundaryProps {
  children: ReactNode;
}

interface MicroAppErrorBoundaryState {
  hasError: boolean;
}

class MicroAppErrorBoundary extends Component<MicroAppErrorBoundaryProps, MicroAppErrorBoundaryState> {
  constructor(props: MicroAppErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): MicroAppErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <Result
          status="error"
          title="微应用加载失败"
          subTitle="请检查微应用服务是否正常运行"
          extra={<Button type="primary" onClick={() => window.location.reload()}>刷新重试</Button>}
        />
      );
    }
    return this.props.children;
  }
}


export default App;