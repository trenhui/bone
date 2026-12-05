import { useCallback, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Progress, Spin } from 'antd';
import {
  UserOutlined,
  UserAddOutlined,
  DatabaseOutlined,
  LinkOutlined,
  SettingOutlined,
  AppstoreOutlined,
  CodeOutlined,
  ShoppingOutlined,
  DollarOutlined,
  ReloadOutlined,
  ApartmentOutlined,
  TeamOutlined,
  ApiOutlined,
  ThunderboltOutlined,
  CloudServerOutlined,
  BellOutlined,
  RocketOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons';
import {
  fetchConsoleOverview,
  fetchQuickActions,
  type ConsoleOverview,
  type QuickAction,
} from '../services/consoleApi';
import { formatDate, formatNumber } from '@bone/shared-utils';
import BrandMark from '../components/BrandMark';
import { ThemeContext, type ShellMenuItem } from '../shellContext';
import { buildPersonaSpaces } from '../utils/personaSpaces';
import { buildWorkbenchGroups } from '../utils/homeWorkbench';
import { flattenLeaves } from '../utils/menuItems';
import { reconcile, togglePin, useNavRefs } from '../utils/navPreferences';

const OVERVIEW_REFRESH_MS = 30_000;

const QUICK_ACTION_ICONS: Record<string, ReactNode> = {
  UserOutlined: <UserAddOutlined />,
  DatabaseOutlined: <DatabaseOutlined />,
  LinkOutlined: <LinkOutlined />,
  SettingOutlined: <SettingOutlined />,
  AppstoreOutlined: <AppstoreOutlined />,
  CodeOutlined: <CodeOutlined />,
};

/** 快捷操作按业务域差异化配色，便于视觉分区快速定位 */
const QUICK_ACTION_ACCENTS: Record<string, string> = {
  iam: 'linear-gradient(135deg,#1677ff,#69b1ff)',
  metadata: 'linear-gradient(135deg,#52c41a,#95de64)',
  masterdata: 'linear-gradient(135deg,#13c2c2,#5cdbd3)',
  integration: 'linear-gradient(135deg,#fa8c16,#ffc069)',
  system: 'linear-gradient(135deg,#722ed1,#b37feb)',
  extension: 'linear-gradient(135deg,#eb2f96,#ff85c0)',
  commerce: 'linear-gradient(135deg,#faad14,#ffd666)',
  generator: 'linear-gradient(135deg,#2f54eb,#85a5ff)',
};
const DEFAULT_QUICK_ACCENT = 'linear-gradient(135deg,#1677ff,#4096ff)';

/** BONE 平台真实架构能力 —— 用于"架构能力墙"展示框架专业度 */
const CAPABILITIES: { icon: ReactNode; title: string; desc: string }[] = [
  {
    icon: <DatabaseOutlined />,
    title: '元数据驱动引擎',
    desc: '基于 bone-metadata-sdk 的元数据建模，实体 / 字段可视化配置即生效。',
  },
  {
    icon: <ApartmentOutlined />,
    title: 'DDD + CQRS 架构',
    desc: '领域驱动分层 + 命令 / 查询职责分离，复杂业务可持续演进。',
  },
  {
    icon: <TeamOutlined />,
    title: '多租户隔离',
    desc: '租户级数据隔离与上下文传播，原生支撑 SaaS 化部署。',
  },
  {
    icon: <AppstoreOutlined />,
    title: '微前端架构',
    desc: 'Qiankun 微前端，多团队独立开发、独立部署、运行时集成。',
  },
  {
    icon: <ApiOutlined />,
    title: '统一 SDK 持久层',
    desc: '自研 SDK 收敛持久化，禁用异构 ORM，契约单一真源。',
  },
  {
    icon: <LinkOutlined />,
    title: '开放集成网关',
    desc: '统一 API 网关 + 集成流程编排，内外部系统低代码打通。',
  },
];

function serviceState(status?: string): { cls: string; text: string } {
  const normalized = (status ?? '').toLowerCase();
  if (normalized === 'up' || normalized === 'running') {
    return { cls: 'up', text: '运行中' };
  }
  if (normalized === 'down' || normalized === 'out_of_service') {
    return { cls: 'down', text: '异常' };
  }
  return { cls: 'unknown', text: '未知' };
}

function alertStyle(level?: string): { bg: string; color: string; dot: string } {
  const l = (level ?? 'info').toLowerCase();
  if (l === 'error' || l === 'critical') {
    return { bg: 'var(--bone-color-error-bg)', color: 'var(--bone-color-error)', dot: 'var(--bone-color-error)' };
  }
  if (l === 'warning') {
    return { bg: 'var(--bone-color-warning-bg)', color: 'var(--bone-color-warning)', dot: 'var(--bone-color-warning)' };
  }
  return { bg: 'var(--bone-color-info-bg)', color: 'var(--bone-color-info)', dot: 'var(--bone-color-info)' };
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) {
    return '0 MB';
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

/** 后端 Long 以 JSON string 返回（平台约定），数值字段须归一后再参与计算 */
function toNum(v: number | string | undefined | null): number {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : 0;
}

const fmtNum = (v?: number | string): string =>
  v === undefined || v === null || v === '' ? '—' : formatNumber(toNum(v));
const fmtMoney = (v?: number | string): string =>
  v === undefined || v === null || v === '' ? '—' : `¥${formatNumber(toNum(v))}`;

function ResourceRing({
  percent,
  label,
  sub,
  from,
  to,
}: {
  /** null = 该指标无有效基准（如 JVM 未设 -Xmx），显示「—」而非误导性的 0% */
  percent: number | null;
  label: string;
  sub?: string;
  from: string;
  to: string;
}): JSX.Element {
  const hasValue = percent !== null;
  return (
    <div className="db-ring">
      <Progress
        type="dashboard"
        percent={hasValue ? Math.min(100, Math.max(0, Math.round(percent))) : 0}
        size={118}
        strokeColor={hasValue ? { '0%': from, '100%': to } : 'var(--bone-color-border)'}
        trailColor="var(--bone-color-border-secondary)"
        format={() => (
          <span
            className={hasValue ? 'db-ring-pct' : 'db-ring-pct db-ring-pct-na'}
            style={{ color: hasValue ? 'var(--bone-color-text)' : 'var(--bone-color-text-tertiary)' }}
          >
            {hasValue ? `${Math.min(100, Math.max(0, Math.round(percent)))}%` : '—'}
          </span>
        )}
      />
      <div className="db-ring-label">{label}</div>
      {sub && <div className="db-ring-sub">{sub}</div>}
    </div>
  );
}

export default function DashboardPage({ menuConfig = [] }: { menuConfig?: ShellMenuItem[] }): JSX.Element {
  const { resolvedTheme } = useContext(ThemeContext);
  // P3 角色化工作台：卡片只来自 IAM 已授权菜单（用户看不到无权的业务域）。
  const personaSpaces = useMemo(() => buildPersonaSpaces(menuConfig), [menuConfig]);

  // Workday/Oracle 式首页：置顶 + 最近 + 应用磁贴网格。与侧栏共用同一份 localStorage 偏好。
  const workbenchGroups = useMemo(() => buildWorkbenchGroups(menuConfig), [menuConfig]);
  const leaves = useMemo(() => flattenLeaves(menuConfig), [menuConfig]);
  const { rawPins, setRawPins, rawRecent } = useNavRefs();
  const pinnedLeaves = useMemo(() => reconcile(rawPins, leaves), [rawPins, leaves]);
  const recentLeaves = useMemo(
    () => reconcile(rawRecent, leaves).filter((leaf) => !pinnedLeaves.some((p) => p.key === leaf.key)),
    [rawRecent, leaves, pinnedLeaves],
  );
  const onTogglePin = useCallback(
    (leaf: (typeof leaves)[number]) => setRawPins((prev) => togglePin(prev, leaf, leaves)),
    [leaves, setRawPins],
  );

  const [overview, setOverview] = useState<ConsoleOverview | null>(null);
  const [quickActions, setQuickActions] = useState<QuickAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [overviewData, actions] = await Promise.all([
        fetchConsoleOverview(),
        fetchQuickActions(),
      ]);
      setOverview(overviewData);
      setQuickActions(actions);
      setError(overviewData ? null : '无法加载系统概览，请确认 bone-system 已启动（端口 8083）');
    } catch {
      setError('加载控制台数据失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, OVERVIEW_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const stats = useMemo(() => {
    const km = overview?.keyMetrics ?? {};
    // color 驱动每张卡的图标芯片与 hover 描边（CSS 变量 --kpi-color），一色一卡、克制不花
    return [
      {
        title: '用户数量',
        desc: '注册账户',
        value: fmtNum(km.userCount),
        icon: <UserOutlined />,
        color: '#1677ff',
      },
      {
        title: '实体数量',
        desc: '建模实体',
        value: fmtNum(km.entityCount),
        icon: <DatabaseOutlined />,
        color: '#52c41a',
      },
      {
        title: '集成流程',
        desc: '活动集成',
        value: fmtNum(km.integrationFlowCount),
        icon: <LinkOutlined />,
        color: '#fa8c16',
      },
      {
        title: '扩展插件',
        desc: '已安装',
        value: fmtNum(km.extensionPluginCount),
        icon: <AppstoreOutlined />,
        color: '#722ed1',
      },
      {
        title: '订单数量',
        desc: '累计订单',
        value: fmtNum(km.orderCount),
        icon: <ShoppingOutlined />,
        color: '#13c2c2',
      },
      {
        title: '交易总额',
        desc: '累计成交',
        value: fmtMoney(km.transactionAmount),
        icon: <DollarOutlined />,
        color: '#faad14',
      },
    ];
  }, [overview]);

  const resourceUsage = overview?.resourceUsage;
  const keyMetrics = overview?.keyMetrics ?? {};
  const memUsed = toNum(resourceUsage?.memoryUsedBytes);
  const memMax = toNum(resourceUsage?.memoryMaxBytes);
  // JVM 未显式配置 -Xmx 时后端返回 -1：此时没有分母，不能算百分比（否则恒为 0% 且误导）
  const memoryPercent = memMax > 0 ? (memUsed / memMax) * 100 : null;
  const memorySub =
    memMax > 0
      ? `${formatBytes(memUsed)} / ${formatBytes(memMax)}`
      : `已用 ${formatBytes(memUsed)} · 未设上限`;

  const services = overview?.services ?? [];
  const upCount = services.filter((s) => {
    const n = (s.status ?? '').toLowerCase();
    return n === 'up' || n === 'running';
  }).length;

  const alerts = overview?.alerts;

  if (loading) {
    return (
      <div className={`dashboard ${resolvedTheme}`}>
        <div className="db-loading">
          <Spin size="large" />
          <span>加载控制台数据…</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`dashboard ${resolvedTheme}`}>
      {/* ── Hero 横幅 ── */}
      <section className="db-hero">
        <div className="db-hero-left">
          <div className="db-hero-logo">
            <BrandMark size={30} />
          </div>
          <div>
            <h1 className="db-hero-title">BONE 平台控制台</h1>
            <p className="db-hero-sub">元数据驱动 · DDD + CQRS · 微前端开发平台</p>
            <span className="db-hero-chip">
              <span className="db-live-dot" />
              系统运行中 · 实时数据
            </span>
          </div>
        </div>
        <div className="db-hero-right">
          {overview?.updatedAt && <span className="db-hero-time">数据更新于 {formatDate(overview.updatedAt)}</span>}
          <button className="db-refresh" onClick={onRefresh} disabled={refreshing}>
            <ReloadOutlined spin={refreshing} />
            {refreshing ? '刷新中…' : '刷新数据'}
          </button>
        </div>
      </section>

      {/* ── 角色化工作台（置顶 + 最近 + 应用磁贴网格）：Workday / Oracle / SAP Fiori 共识 ── */}
      <section className="db-workbench" aria-label="我的工作台">
        <div className="db-wb-head">
          <div>
            <h2 className="db-wb-title">我的工作台</h2>
            <span className="db-wb-sub">常用置顶 · 最近访问 · 应用磁贴 — 按你的角色聚合，一屏可达</span>
          </div>
        </div>

        {(pinnedLeaves.length > 0 || recentLeaves.length > 0) && (
          <div className="db-wb-quick">
            {pinnedLeaves.length > 0 && (
              <div className="db-wb-strip">
                <div className="db-wb-strip-head">
                  <span className="db-wb-strip-title">📌 常用置顶</span>
                  <span className="db-wb-strip-count">{pinnedLeaves.length}</span>
                </div>
                <div className="db-wb-chips">
                  {pinnedLeaves.map((leaf) => (
                    <span className="db-wb-chip" key={leaf.key}>
                      <Link to={`${leaf.path}${leaf.hash ? `#${leaf.hash}` : ''}`} className="db-wb-chip-link">
                        <span className="db-wb-chip-ico">{leaf.icon}</span>{leaf.label}
                      </Link>
                      <button
                        type="button"
                        className="db-wb-chip-x"
                        aria-label={`取消置顶 ${leaf.label}`}
                        onClick={() => onTogglePin(leaf)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
            {recentLeaves.length > 0 && (
              <div className="db-wb-strip">
                <div className="db-wb-strip-head">
                  <span className="db-wb-strip-title">🕘 最近访问</span>
                </div>
                <div className="db-wb-chips">
                  {recentLeaves.map((leaf) => (
                    <Link
                      key={leaf.key}
                      to={`${leaf.path}${leaf.hash ? `#${leaf.hash}` : ''}`}
                      className="db-wb-chip db-wb-chip-link"
                    >
                      <span className="db-wb-chip-ico">{leaf.icon}</span>{leaf.label}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="db-wb-groups">
          {workbenchGroups.map((group) => (
            <div className="db-wb-group" key={group.layer}>
              <div className="db-wb-group-head">
                <span className={`db-wb-layer db-wb-layer-${group.layer}`}>{group.label}</span>
                <span className="db-wb-group-count">{group.tiles.length} 个应用</span>
              </div>
              <div className="db-wb-tiles">
                {group.tiles.map((tile) => (
                  <Link
                    key={tile.id}
                    to={tile.path}
                    className="db-wb-tile"
                    aria-label={`进入${tile.name}`}
                  >
                    <span className="db-wb-tile-ico">{tile.icon}</span>
                    <span className="db-wb-tile-name">{tile.name}</span>
                    <span className="db-wb-tile-desc">{tile.desc}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {error && (
        <Alert type="warning" message={error} showIcon style={{ borderRadius: 12 }} />
      )}

      {/* ── KPI 指标 ── */}
      <section className="db-kpis">
        {stats.map((stat, i) => (
          <div
            className="db-kpi"
            style={{ animationDelay: `${i * 70}ms`, '--kpi-color': stat.color } as CSSProperties}
            key={stat.title}
          >
            <div className="db-kpi-icon">{stat.icon}</div>
            <div className="db-kpi-body">
              <div className="db-kpi-value">{stat.value}</div>
              <div className="db-kpi-title">{stat.title}</div>
              <div className="db-kpi-desc">{stat.desc}</div>
            </div>
          </div>
        ))}
      </section>

      {/* ── Agent 协作台入口（v5 三处入口之一：控制台总览 · 治理视角） ── */}
      <section className="db-agent-strip">
        <div className="db-agent-main">
          <div className="db-agent-kicker">AI Agent 协作</div>
          <h2 className="db-agent-title">Agent 协作台</h2>
          <p className="db-agent-desc">
            结构化事件流 · 工具七要素 · 写操作 prepare/commit 闸门 · 全链可回放
          </p>
        </div>
        <div className="db-agent-links">
          <Link className="db-agent-link" to="/agent-studio/studio">
            <span className="db-agent-link-t">协作会话</span>
            <span className="db-agent-link-d">事件流与审批闸门</span>
          </Link>
          <Link className="db-agent-link" to="/agent-studio/tools">
            <span className="db-agent-link-t">工具注册表</span>
            <span className="db-agent-link-d">5 个工具 × 七要素</span>
          </Link>
          <Link className="db-agent-link" to="/agent-studio/guard">
            <span className="db-agent-link-t">权限与护栏</span>
            <span className="db-agent-link-d">信任边界与模式</span>
          </Link>
        </div>
      </section>

      {/* ── 系统资源 | 服务健康 ── */}
      <div className="db-grid-2">
        <section className="db-section">
          <div className="db-section-head">
            <h2 className="db-section-title">
              <ThunderboltOutlined className="db-section-icon" />
              系统资源
            </h2>
            <span className="db-section-extra">实时占用</span>
          </div>
          <div className="db-rings">
            <ResourceRing
              percent={resourceUsage ? toNum(resourceUsage.cpuPercent) : null}
              label="CPU 使用率"
              sub={resourceUsage ? `${toNum(resourceUsage.cpuPercent)}%` : undefined}
              from="#1677ff"
              to="#69b1ff"
            />
            <ResourceRing
              percent={memoryPercent}
              label="JVM 内存"
              sub={memorySub}
              from="#13c2c2"
              to="#5cdbd3"
            />
            <ResourceRing
              percent={resourceUsage ? toNum(resourceUsage.diskUsedPercent) : null}
              label="磁盘占用"
              sub={resourceUsage ? `${toNum(resourceUsage.diskUsedPercent)}%` : undefined}
              from="#fa8c16"
              to="#ffc069"
            />
          </div>
          <div className="db-jvm">
            <div className="db-jvm-item">
              <div className="db-jvm-val">{fmtNum(keyMetrics.jvmThreadsLive)}</div>
              <div className="db-jvm-lbl">活跃线程</div>
            </div>
            <div className="db-jvm-item">
              <div className="db-jvm-val">{fmtNum(keyMetrics.jvmThreadsDaemon)}</div>
              <div className="db-jvm-lbl">守护线程</div>
            </div>
          </div>
        </section>

        <section className="db-section">
          <div className="db-section-head">
            <h2 className="db-section-title">
              <CloudServerOutlined className="db-section-icon" />
              服务健康
            </h2>
            <span className="db-section-extra">
              {upCount}/{services.length} 正常
            </span>
          </div>
          {services.length === 0 ? (
            <div className="db-empty">暂无服务状态数据</div>
          ) : (
            services.map((item) => {
              const st = serviceState(item.status);
              return (
                <div key={item.serviceCode ?? item.name} className="db-svc">
                  <span className="db-svc-name">
                    <span className={`db-dot ${st.cls}`} />
                    {item.name ?? item.serviceCode}
                    {item.port && <span className="db-svc-port">:{item.port}</span>}
                  </span>
                  {item.latencyMs != null && item.latencyMs !== '' && (
                    <span className="db-svc-latency">{toNum(item.latencyMs)} ms</span>
                  )}
                  <span className="db-svc-status" style={{ color: 'var(--bone-color-text-secondary)' }}>
                    {st.text}
                  </span>
                </div>
              );
            })
          )}
        </section>
      </div>

      {/* ── 架构能力 | 系统告警 ── */}
      <div className="db-grid-2">
        <section className="db-section">
          <div className="db-section-head">
            <h2 className="db-section-title">
              <ApartmentOutlined className="db-section-icon" />
              BONE 架构能力
            </h2>
          </div>
          <div className="db-arch-grid">
            {CAPABILITIES.map((cap) => (
              <div className="db-arch" key={cap.title}>
                <div className="db-arch-ico">{cap.icon}</div>
                <div>
                  <div className="db-arch-title">{cap.title}</div>
                  <div className="db-arch-desc">{cap.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="db-section">
          <div className="db-section-head">
            <h2 className="db-section-title">
              <BellOutlined className="db-section-icon" />
              系统告警
            </h2>
            {alerts && alerts.length > 0 && (
              <span className="db-section-extra db-badge-count">{alerts.length} 条</span>
            )}
          </div>
          {!alerts || alerts.length === 0 ? (
            <div className="db-empty-panel">
              <CheckCircleOutlined />
              <span>暂无告警，系统运行平稳</span>
            </div>
          ) : (
            alerts.map((alert, index) => {
              const as = alertStyle(alert.level);
              return (
                <div key={index} className="db-alert">
                  <span className="db-alert-badge" style={{ background: as.dot }} />
                  <span className="db-alert-msg">{alert.message ?? '告警'}</span>
                  <span
                    className="db-alert-level"
                    style={{ background: as.bg, color: as.color }}
                  >
                    {alert.level ?? 'info'}
                  </span>
                </div>
              );
            })
          )}
        </section>
      </div>

      {/* ── 我的工作区（P3 / Fiori Space 语义：随角色变化，入口来自 IAM 授权菜单） ── */}
      {personaSpaces.length > 0 && (
        <section className="db-section">
          <div className="db-section-head">
            <h2 className="db-section-title">
              <AppstoreOutlined className="db-section-icon" />
              我的工作区
            </h2>
            <span className="db-section-hint">按你的角色聚合 · 仅显示已授权业务域</span>
          </div>
          <div className="db-spaces">
            {personaSpaces.map((space) => (
              <Link
                key={space.workspace}
                to={space.entryPath ?? '/'}
                className="db-space-card"
                aria-label={`进入${space.workspace}`}
              >
                <div className="db-space-top">
                  <span className="db-space-name">{space.workspace}</span>
                  {space.layer && <span className="db-space-layer">{space.layer}</span>}
                </div>
                <div className="db-space-meta">{space.leafCount} 个可用功能</div>
                <div className="db-space-go">进入工作区 →</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── 快捷操作 ── */}
      <section className="db-section">
        <div className="db-section-head">
          <h2 className="db-section-title">
            <RocketOutlined className="db-section-icon" />
            快捷操作
          </h2>
        </div>
        {quickActions.length === 0 ? (
          <div className="db-empty">暂无快捷操作配置</div>
        ) : (
          <div className="db-quick">
            {quickActions.map((action) => (
              <Link key={action.id} to={action.path} className="db-quick-item">
                <div
                  className="db-quick-ico"
                  style={{ background: QUICK_ACTION_ACCENTS[action.id] ?? DEFAULT_QUICK_ACCENT }}
                >
                  {QUICK_ACTION_ICONS[action.icon ?? ''] ?? <AppstoreOutlined />}
                </div>
                <span>{action.title}</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
