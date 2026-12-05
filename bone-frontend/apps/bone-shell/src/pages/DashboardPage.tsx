import { useCallback, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Spin } from 'antd';
import {
  UserOutlined,
  DatabaseOutlined,
  LinkOutlined,
  AppstoreOutlined,
  ReloadOutlined,
  ApartmentOutlined,
  TeamOutlined,
  ApiOutlined,
  CloudServerOutlined,
  BellOutlined,
  CheckCircleOutlined,
  AuditOutlined,
  SafetyCertificateOutlined,
  DownOutlined,
} from '@ant-design/icons';
import {
  fetchConsoleOverview,
  fetchMyClaimTaskCount,
  fetchPendingApprovalCount,
  type ConsoleOverview,
  type TaskCount,
} from '../services/consoleApi';
import { formatDate, formatNumber } from '@bone/shared-utils';
import { ThemeContext, type ShellMenuItem } from '../shellContext';
import { buildPersonaSpaces } from '../utils/personaSpaces';
import { buildWorkbenchGroups } from '../utils/homeWorkbench';
import { flattenLeaves, menuTarget } from '../utils/menuItems';
import { reconcile, togglePin, useNavRefs } from '../utils/navPreferences';

const OVERVIEW_REFRESH_MS = 30_000;

/** 健康探测延迟的"偏高"阈值（ms）。
 *  健康探测 = 网关跳一次服务，正常应在 100–200ms；超过 200ms 说明链路或实例有压力，
 *  此时把延迟染成警示色，而不是让 119ms 与 400ms 一个颜色——判断不该留给读者自己记阈值。
 *  未上报（null / ''）显示「—」，与「0ms」区分。 */
const LATENCY_WARN_MS = 200;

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

/**
 * 运行时指标行：细进度条 + 右对齐数值。
 * percent=null 表示「无有效采样/基准」，必须显示「未采样」而不是 0%——假 0 会误导运维判断。
 */
function VitalRow({
  label,
  percent,
  text,
}: {
  percent: number | null;
  label: string;
  text: string;
}): JSX.Element {
  const hasValue = percent !== null;
  return (
    <div className={hasValue ? 'db-vital' : 'db-vital db-vital-na'}>
      <div className="db-vital-top">
        <span className="db-vital-label">
          <span className={`db-dot ${hasValue ? 'up' : 'idle'}`} />
          {label}
        </span>
        <span className="db-vital-val">{hasValue ? `${Math.round(percent)}%` : text}</span>
      </div>
      <span className="db-vital-bar">
        <span
          className="db-vital-fill"
          style={{ width: hasValue ? `${Math.min(100, Math.max(0, percent))}%` : '0%' }}
        />
      </span>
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
  // 首屏待办计数来自既有真源，接口不可用时 available=false，不伪造 0
  const [tasks, setTasks] = useState<{ claim: TaskCount; approval: TaskCount }>({
    claim: { total: 0, available: false },
    approval: { total: 0, available: false },
  });
  // 平台内核磁贴默认收起：首屏优先展示业务应用，与侧栏入口去重
  const [kernelExpanded, setKernelExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [overviewData, claim, approval] = await Promise.all([
        fetchConsoleOverview(),
        fetchMyClaimTaskCount(),
        fetchPendingApprovalCount(),
      ]);
      setOverview(overviewData);
      setTasks({ claim, approval });
      setError(overviewData ? null : '无法加载系统概览，请确认 bone-system 已启动（端口 8083）');
    } catch {
      setError('加载控制台数据失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // 页面隐藏时暂停轮询，回到前台立即补一次：避免多微应用同屏时后台持续请求
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, OVERVIEW_REFRESH_MS);
    const onVisibilityChange = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  // 只保留「平台运行」口径的真值指标：扩展插件 / 订单 / 交易额长期为 0，
  // 在平台控制台首页属噪音（会把平台误读为业务看板），已从首屏移除。
  const stats = useMemo(() => {
    const km = overview?.keyMetrics ?? {};
    const svc = overview?.services ?? [];
    const up = svc.filter((s) => {
      const n = (s.status ?? '').toLowerCase();
      return n === 'up' || n === 'running';
    }).length;
    return [
      { title: '用户数量', desc: '注册账户', value: fmtNum(km.userCount), icon: <UserOutlined /> },
      { title: '实体数量', desc: '元数据建模实体', value: fmtNum(km.entityCount), icon: <DatabaseOutlined /> },
      { title: '集成流程', desc: '活动集成流程', value: fmtNum(km.integrationFlowCount), icon: <LinkOutlined /> },
      {
        title: '服务健康',
        desc: svc.length > 0 ? `已监控 ${svc.length} 个服务` : '健康注册表未就绪',
        value: svc.length > 0 ? `${up}/${svc.length}` : '—',
        icon: <CloudServerOutlined />,
      },
    ];
  }, [overview]);

  const resourceUsage = overview?.resourceUsage;
  const memUsed = toNum(resourceUsage?.memoryUsedBytes);
  const memMax = toNum(resourceUsage?.memoryMaxBytes);
  // JVM 未显式配置 -Xmx 时后端返回 -1：此时没有分母，不能算百分比（否则恒为 0% 且误导）
  const memoryPercent = memMax > 0 ? (memUsed / memMax) * 100 : null;

  // JvmResourceUsageGatewayAdapter 目前把 cpuPercent / diskUsedPercent 硬编码为 0（未采样）。
  // 0 在这里不是「占用 0%」而是「没有采集器」，不能当真值展示，否则是假绿。
  const sampledPercent = (v: number | string | undefined): number | null => {
    const n = toNum(v);
    return n > 0 ? Math.min(100, n) : null;
  };
  const cpuPercent = sampledPercent(resourceUsage?.cpuPercent);
  const diskPercent = sampledPercent(resourceUsage?.diskUsedPercent);

  const services = overview?.services ?? [];
  const upCount = services.filter((s) => {
    const n = (s.status ?? '').toLowerCase();
    return n === 'up' || n === 'running';
  }).length;

  const alerts = overview?.alerts;

  // 平台内核组默认收起：它承载的是平台自身管理入口，与侧栏高度重叠，属次要信息。
  // 收起态不再占一整行空白，改为页头右侧的「展开平台内核（N）」按钮。
  const kernelGroup = workbenchGroups.find((group) => group.layer === 'kernel');
  const visibleGroups = workbenchGroups.filter(
    (group) => group.layer !== 'kernel' || kernelExpanded,
  );
  const allUp = services.length > 0 && upCount === services.length;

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
      {/* ── 页头：只保留一个页面级信息源（标题 / 新鲜度 / 刷新），
             原深色品牌横幅与侧栏 Logo 重复且宣称「实时」而实际 30s 轮询，已移除。 ── */}
      <header className="db-page-head">
        <div className="db-page-head-main">
          {/* 眉标位原来只放英文 kicker（纯装饰）；改成面包屑后同一个位置承担"我在哪一层"
              —— 从侧栏、全局搜索、深链进来的人不用回看左侧菜单就能定位。 */}
          <nav className="db-crumb" aria-label="面包屑">
            <span className="db-crumb-node">平台控制台</span>
            <span className="db-crumb-sep" aria-hidden="true">/</span>
            {/* 末段用「导航名」而不是 h1 文案：h1 是页面内容标题（平台运行总览），
                面包屑回答的是「我在导航树的哪一格」。两者字面相同会读成重复。 */}
            <span className="db-crumb-current" aria-current="page">首页仪表盘</span>
          </nav>
          <h1 className="db-page-title">平台运行总览</h1>
          <p className="db-page-sub">
            <span className={`db-page-state ${allUp ? 'is-ok' : 'is-warn'}`}>
              <span className="db-page-state-dot" aria-hidden="true" />
              {services.length === 0 ? '状态未知' : allUp ? '系统运行中' : '存在异常服务'}
            </span>
            <span className="db-page-sep" aria-hidden="true">·</span>
            <span aria-live="polite">
              {overview?.updatedAt ? `更新于 ${formatDate(overview.updatedAt)}` : '读取中…'}
            </span>
            <span className="db-page-sep" aria-hidden="true">·</span>
            <span>每 30 秒自动刷新</span>
          </p>
        </div>
        <div className="db-page-actions">
          <button className="db-refresh" onClick={onRefresh} disabled={refreshing}>
            <ReloadOutlined spin={refreshing} />
            {refreshing ? '刷新中…' : '刷新数据'}
          </button>
        </div>
      </header>

      {/* ── 今日待办：跨业务域真实任务计数，首屏第一优先级 ── */}
      <section className="db-todo" aria-label="今日待办">
        <div className="db-todo-head">
          <div>
            <h2 className="db-todo-title">需要你处理的任务</h2>
            <span className="db-todo-hint">按当前账号权限聚合 · 来自理赔任务与审批中心</span>
          </div>
        </div>
        <div className="db-todo-grid">
          <Link
            to="/sclaim/claim/workbench"
            className={`db-todo-card db-todo-claim${
              tasks.claim.available && tasks.claim.total === 0 ? ' db-todo-quiet' : ''
            }`}
          >
            <span className="db-todo-card-glow" aria-hidden="true" />
            <span className="db-todo-ico"><AuditOutlined /></span>
            <span className="db-todo-body">
              <span className="db-todo-num">{tasks.claim.available ? tasks.claim.total : '—'}</span>
              <span className="db-todo-name">理赔待办</span>
              <span className="db-todo-desc">
                {!tasks.claim.available
                  ? '任务服务暂不可用'
                  : tasks.claim.total > 0
                    ? '初审 · 理算 · 复评任务'
                    : '暂无待处理任务'}
              </span>
            </span>
            <span className="db-todo-go" aria-hidden="true">→</span>
          </Link>
          <Link
            to="/metadata/approval-center"
            className={`db-todo-card db-todo-approval${
              tasks.approval.available && tasks.approval.total === 0 ? ' db-todo-quiet' : ''
            }`}
          >
            <span className="db-todo-card-glow" aria-hidden="true" />
            <span className="db-todo-ico"><SafetyCertificateOutlined /></span>
            <span className="db-todo-body">
              <span className="db-todo-num">
                {tasks.approval.available ? tasks.approval.total : '—'}
              </span>
              <span className="db-todo-name">流程审批</span>
              <span className="db-todo-desc">
                {!tasks.approval.available
                  ? '审批服务暂不可用'
                  : tasks.approval.total > 0
                    ? '跨单据待办 · 可直接办理'
                    : '暂无待处理审批'}
              </span>
            </span>
            <span className="db-todo-go" aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      {/* ── 角色化工作台（置顶 + 最近 + 应用磁贴网格）：Workday / Oracle / SAP Fiori 共识 ── */}
      <section className="db-workbench" aria-label="我的工作台">
        <div className="db-wb-head">
          <div className="db-wb-head-main">
            <h2 className="db-wb-title">我的工作台</h2>
          </div>
          {kernelGroup && (
            <button
              type="button"
              className="db-wb-more"
              aria-expanded={kernelExpanded}
              aria-label={
                kernelExpanded
                  ? '收起平台内核'
                  : `展开平台内核，共 ${kernelGroup.tiles.length} 个应用`
              }
              onClick={() => setKernelExpanded((v) => !v)}
            >
              {kernelExpanded ? '收起平台内核' : `平台内核 ${kernelGroup.tiles.length}`}
              <DownOutlined className="db-wb-more-ico" rotate={kernelExpanded ? 180 : 0} />
            </button>
          )}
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
                      <Link to={menuTarget(leaf)} className="db-wb-chip-link">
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
                      to={menuTarget(leaf)}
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
          {visibleGroups.map((group) => (
            <div className="db-wb-group" key={group.layer}>
              <div className="db-wb-group-head">
                <span className="db-wb-layer">{group.label}</span>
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

        {/* 角色空间：同一批授权入口只在这里再收一次，替代原独立的「我的工作区」区块 */}
        {personaSpaces.length > 0 && (
          <div className="db-wb-spaces">
            <span className="db-wb-spaces-label">按角色进入</span>
            {personaSpaces.map((space) => (
              <Link
                key={space.workspace}
                to={space.entryPath ?? '/'}
                className="db-wb-space"
                aria-label={`进入${space.workspace}`}
              >
                {space.workspace}
                <span className="db-wb-space-count">{space.leafCount}</span>
              </Link>
            ))}
            <span className="db-wb-spaces-hint">仅显示已授权业务域</span>
          </div>
        )}
      </section>

      {error && (
        <Alert type="warning" message={error} showIcon style={{ borderRadius: 12 }} />
      )}

      {/* ── 平台运行指标：4 项真值口径，单色克制，不做彩虹卡 ── */}
      <section className="db-kpi-block" aria-label="平台运行指标">
        <div className="db-kpi-head">
          <div>
            <h2 className="db-kpi-title-line">平台运行指标</h2>
          </div>
          <span className="db-kpi-hint">平台运行口径 · 不含业务经营指标</span>
        </div>
        <div className="db-kpis">
          {stats.map((stat, i) => (
            <div
              className="db-kpi"
              style={{ animationDelay: `${i * 60}ms` } as CSSProperties}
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
        </div>
      </section>

      {/* ── 平台状态：运行时指标 + 服务健康 + 告警合并为一张高密度卡 ──
          原「系统资源 / 服务健康 / 系统告警」三块各占半屏，其中三环全部无采样、
          告警区整块空白，零信息却占首屏以下最大版面，故合并为一行一条的真实状态。 */}
      <section className="db-section db-status" aria-label="平台状态">
        <div className="db-section-head">
          <h2 className="db-section-title">
            <CloudServerOutlined className="db-section-icon" />
            平台状态
          </h2>
          <span className="db-section-extra">
            {services.length > 0 ? `${services.length} 个已登记服务 · 30s 探测` : '健康注册表未就绪'}
          </span>
        </div>

        <div className="db-vitals">
          <VitalRow label="CPU 使用率" percent={cpuPercent} text="未采样" />
          <VitalRow label="JVM 内存" percent={memoryPercent} text={`已用 ${formatBytes(memUsed)}`} />
          <VitalRow label="磁盘占用" percent={diskPercent} text="未采样" />
        </div>
        <p className="db-vitals-note">
          {overview?.updatedAt ? `采样于 ${formatDate(overview.updatedAt)} · ` : ''}
          CPU / 磁盘采样器未接入，JVM 未设堆上限；未采样指标显示「未采样」，不按 0% 计。
        </p>

        {/* 图例把"颜色什么意思"显式写出来：不用读者猜橙色是慢还是挂了；
            阈值也写在旁边，避免界面里藏一个只有作者记得的魔法数字。 */}
        <div className="db-svc-legend">
          <span className="db-svc-legend-rule">延迟 ≥ {LATENCY_WARN_MS}ms 记为偏高</span>
          <span className="db-svc-legend-items">
            <span className="db-svc-legend-item">
              <i className="db-dot up" aria-hidden="true" />
              正常
            </span>
            <span className="db-svc-legend-item">
              <i className="db-dot warn" aria-hidden="true" />
              延迟偏高
            </span>
            <span className="db-svc-legend-item">
              <i className="db-dot down" aria-hidden="true" />
              异常
            </span>
          </span>
        </div>

        <div className="db-svcs">
          {services.length === 0 ? (
            <div className="db-empty">暂无服务状态数据</div>
          ) : (
            services.map((item) => {
              const st = serviceState(item.status);
              const latency = toNum(item.latencyMs);
              const hasLatency = item.latencyMs != null && item.latencyMs !== '';
              const latencyWarn = hasLatency && latency >= LATENCY_WARN_MS;
              return (
                <div
                  key={item.serviceCode ?? item.name}
                  className="db-svc"
                  title={`${item.name ?? item.serviceCode} · ${st.text}${hasLatency ? ` · ${latency} ms` : ' · 延迟未上报'}`}
                >
                  <span className="db-svc-name">
                    <span className={`db-dot ${st.cls}`} aria-hidden="true" />
                    <span className="db-svc-label">{item.name ?? item.serviceCode}</span>
                    {item.port && <span className="db-svc-port">:{item.port}</span>}
                  </span>
                  {/* 延迟列始终占位：缺值显示「—」，8 行数字才能继续纵向对齐。
                      偏高时同时给颜色 + 文字标记：窄屏隐去图例后，颜色不单独承担语义。 */}
                  <span className={`db-svc-latency${latencyWarn ? ' is-warn' : ''}`}>
                    {hasLatency ? `${latency} ms` : '—'}
                    {latencyWarn && (
                      <>
                        {' '}
                        <span className="db-svc-lat-tag">偏高</span>
                      </>
                    )}
                  </span>
                  {st.cls !== 'up' ? (
                    <span className="db-svc-state" style={{ color: 'var(--bone-color-error)' }}>
                      {st.text}
                    </span>
                  ) : (
                    /* 正常态视觉上只用绿点（省掉 8 次「运行中」），但读屏需要显式状态 */
                    <span className="db-sr-only">{st.text}</span>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="db-alertbar">
          <span className="db-alertbar-label">
            <BellOutlined /> 系统告警
            {alerts && alerts.length > 0 && (
              <span className="db-badge-count">{alerts.length} 条</span>
            )}
          </span>
          {!alerts || alerts.length === 0 ? (
            <span className="db-alertbar-empty">
              <CheckCircleOutlined /> 暂无告警数据（告警源尚未接入）
            </span>
          ) : (
            <span className="db-alertbar-list">
              {alerts.map((alert, index) => {
                const as = alertStyle(alert.level);
                return (
                  <span key={index} className="db-alert-pill" style={{ background: as.bg, color: as.color }}>
                    <span className="db-alert-badge" style={{ background: as.dot }} />
                    {alert.message ?? '告警'}
                  </span>
                );
              })}
            </span>
          )}
        </div>
      </section>

      {/* ── Agent 协作台：治理类入口，属平台运维范畴，放在「平台状态」之后，
             不再插在运行指标与平台状态之间打断「平台脉搏」的阅读节奏。 ── */}
      <section className="db-agent-strip" aria-label="Agent 协作台">
        <div className="db-agent-main">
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

      {/* ── 平台能力：营销式 6 卡墙降级为一行 chips，保留专业度、不再占半屏 ── */}
      <section className="db-caps" aria-label="平台架构能力">
        <span className="db-caps-kicker">PLATFORM CAPABILITY</span>
        <div className="db-caps-list">
          {CAPABILITIES.map((cap) => (
            <span className="db-cap" key={cap.title} title={cap.desc}>
              <span className="db-cap-ico">{cap.icon}</span>
              {cap.title}
            </span>
          ))}
        </div>
      </section>

      {/* 原「我的工作区」大卡网格已合并进上方「我的工作台」的角色空间行：
          同一批入口出现第三遍（侧栏 + 磁贴 + 工作区卡）属重复导航，故不再单列区块。 */}

      {/* 环境标注：截图、投屏、演示稿最容易丢掉的上下文。不标环境，
          读者无法判断 8/8 是真绿还是本地 mock 的绿。 */}
      <p className="db-env-note">
        <span className="db-env-dot" aria-hidden="true" />
        {import.meta.env.PROD ? '生产环境' : '本地开发环境（非生产）'}
        <span className="db-env-sep" aria-hidden="true">·</span>
        指标与状态实时读取自 bone 服务，每 30 秒自动刷新
      </p>

    </div>
  );
}
