import { lazy, type ReactElement } from 'react';
import {
  AuditOutlined,
  CalculatorOutlined,
  FileAddOutlined,
  BankOutlined,
  FileProtectOutlined,
  PauseCircleOutlined,
  SafetyCertificateOutlined,
  FormOutlined,
  HistoryOutlined,
  SolutionOutlined,
  ClusterOutlined,
  DeploymentUnitOutlined,
  FileTextOutlined,
  TagsOutlined,
  DatabaseOutlined,
  LinkOutlined,
  DashboardOutlined,
  SettingOutlined,
  SearchOutlined,
} from '@ant-design/icons';

/**
 * 路由级代码分割：每个页面独立 chunk，首屏只加载工作台 + 外壳。
 *
 * <p>此前 21 个页面全部静态导入，生产包是单个 1.8MB chunk（gzip 594KB）——登录后要先下载
 * 「核赔、额度、目录库、AI 治理、盲标」等全部页面代码才能看到工作台。改为 `lazy` 后，
 * 按作业动线访问才下载对应页面；`Suspense` 兜底在 {@link App} 的 `ClaimRoutes` 内，
 * DevNav 不受影响（不会整页闪白）。
 *
 * <p>注意：页面必须保持**具名导出**（`export function XxxPage`），此处用 `.then` 映射为 default；
 * 不要为此改成 default 导出，否则会与全仓其他页面写法分叉。
 */
const ClaimSubmitPage = lazy(() => import('./pages/ClaimSubmitPage').then((m) => ({ default: m.ClaimSubmitPage })));
const ReviewWorkbenchPage = lazy(() => import('./pages/ReviewWorkbenchPage').then((m) => ({ default: m.ReviewWorkbenchPage })));
const PreExamWorkbenchPage = lazy(() => import('./pages/PreExamWorkbenchPage').then((m) => ({ default: m.PreExamWorkbenchPage })));
const ClaimProgressPage = lazy(() => import('./pages/ClaimProgressPage').then((m) => ({ default: m.ClaimProgressPage })));
const AdjustmentAttributionPage = lazy(() => import('./pages/AdjustmentAttributionPage').then((m) => ({ default: m.AdjustmentAttributionPage })));
const EvidenceUploadPage = lazy(() => import('./pages/EvidenceUploadPage').then((m) => ({ default: m.EvidenceUploadPage })));
const FundWorkbenchPage = lazy(() => import('./pages/FundWorkbenchPage').then((m) => ({ default: m.FundWorkbenchPage })));
const AppealPage = lazy(() => import('./pages/AppealPage').then((m) => ({ default: m.AppealPage })));
const SuspendPage = lazy(() => import('./pages/SuspendPage').then((m) => ({ default: m.SuspendPage })));
const InspectionWorkbenchPage = lazy(() => import('./pages/InspectionWorkbenchPage').then((m) => ({ default: m.InspectionWorkbenchPage })));
const PolicyManagementPage = lazy(() => import('./pages/PolicyManagementPage').then((m) => ({ default: m.PolicyManagementPage })));
const PlanConfigPage = lazy(() => import('./pages/PlanConfigPage').then((m) => ({ default: m.PlanConfigPage })));
const QuotaConfigPage = lazy(() => import('./pages/QuotaConfigPage').then((m) => ({ default: m.QuotaConfigPage })));
const LiabilityConfigPage = lazy(() => import('./pages/LiabilityConfigPage').then((m) => ({ default: m.LiabilityConfigPage })));
const LibraryPage = lazy(() => import('./pages/LibraryPage').then((m) => ({ default: m.LibraryPage })));
const InsurerManagementPage = lazy(() => import('./pages/InsurerManagementPage').then((m) => ({ default: m.InsurerManagementPage })));
const MappingPage = lazy(() => import('./pages/MappingPage').then((m) => ({ default: m.MappingPage })));
const AiGovernancePage = lazy(() => import('./pages/AiGovernancePage').then((m) => ({ default: m.AiGovernancePage })));
const AnalyticsDashboardPage = lazy(() => import('./pages/AnalyticsDashboardPage').then((m) => ({ default: m.AnalyticsDashboardPage })));
const BlindLabelWorkbenchPage = lazy(() => import('./pages/BlindLabelWorkbenchPage').then((m) => ({ default: m.BlindLabelWorkbenchPage })));
const WorkbenchPage = lazy(() => import('./pages/WorkbenchPage').then((m) => ({ default: m.WorkbenchPage })));
const Case360Page = lazy(() => import('./pages/Case360Page').then((m) => ({ default: m.Case360Page })));
const DecisionGraphDesignerPage = lazy(() => import('./pages/DecisionGraphDesignerPage').then((m) => ({ default: m.DecisionGraphDesignerPage })));
const CaseQueryPage = lazy(() => import('./pages/CaseQueryPage').then((m) => ({ default: m.CaseQueryPage })));
const CaseSignPage = lazy(() => import('./pages/CaseSignPage').then((m) => ({ default: m.CaseSignPage })));
const AuditTimelinePage = lazy(() => import('./pages/AuditTimelinePage').then((m) => ({ default: m.AuditTimelinePage })));

/**
 * 智能理赔 · 路由与页面名的**唯一真源**（单导航架构的前端侧锚点）。
 *
 * 为什么需要这张表
 * ----------------
 * 2026-10-28 之前的形态是「两层菜单」：shell 侧边栏渲染 IAM 菜单（`/claim#/*` 8 条），
 * 而微应用内部又自绘了一条 Sider（9 条，名字还不一样：证据上传/材料上传、申诉处理/申诉复议、
 * 暂停案件/挂起·恢复，且 `后督抽检` 只在子应用侧存在）。同一份信息维护两处 ⇒ 必然漂移，
 * 用户看到的就是「两层菜单、子菜单还不一样」。
 *
 * 现在的架构约定（业界通行的微前端单一导航）：
 *   1. **导航只有一处**：登录后由 shell 依据 IAM 菜单渲染，微应用内不再出现侧边栏；
 *   2. 微应用只负责「pathname 路由 → 页面」的映射（SynapClaim 规范 `/sclaim/claim/<hash>`，
 *      经 BrowserRouter basename=/sclaim/claim 剥离后落到本表短路径），本表就是这份映射；
 *   3. `name` 必须与 IAM 菜单名逐字一致 —— shell 顶栏标题取的就是菜单名，
 *      这样「菜单名 / 顶栏标题 / 页面语义」天然同一，页面内不再重复写标题（一页一标题）；
 *   4. 本表与 IAM 菜单的一致性由 `scripts/e2e/ui/claim-single-nav-probe.mjs` 在真实环境里双向断言
 *      （菜单有页面无 ⇒ 幽灵菜单；页面有菜单无 ⇒ 功能不可达）。
 *
 * 顺序 = 作业链路顺序：初审 → 核赔 → 理算 → 材料 → 资金 → 申诉 → 挂起 → 后督，
 * 其后是员工自助两端与案件查询（2026-11-29 从 hidden 提升为正式菜单，落在进度之后）。
 * 与迁移脚本 `scripts/migration/0078_seed_claim_preexam_menu.sql` 的 order_no 一一对应（1..10；
 * 该脚本在 0071 的 9 条基础上补齐「初审工作台」并整体重排）。
 *
 * 末尾两个菜单（11 保单管理、13 额度管理）是<b>运营配置面</b>。
 * 放在作业链路之后而非之前，是因为它们的**变更节奏与风险面不同**：作业面逐单流转（改一次影响一件赔案），
 * 配置面批量编辑（改一次影响该保单所有未来赔案），把它放在链路末尾可让"日常作业"与"偶发配置"
 * 在侧栏上天然分组。计划配置(12)/责任配置(14) 曾是独立菜单，2026-11-01 迁移 0093 撤下——
 * 计划/险种/责任强依附保单，从保单管理「配置」逐级下钻（hidden 路由）。
 *
 * 能力编号对照（synapClaim 工程落地版 A1–A9；**只做代码内追溯，不上屏**——页面上出现
 * 「材料上传（A2）」这类编号是给研发看的，业务用户看不懂）：
 *   /pre-exam 初审 A3 前段 · /review 核赔工作台 A3 · /adjust 理算归因 A6 · /fund 资金工作台 A7
 *   /evidence 材料上传 A2 · /progress 理赔进度 A5 · /appeal 申诉复议 A8
 *   /inspection 后督抽检 A9 · /suspend 挂起/恢复 正交机制 · /submit 理赔申请 A1
 *   /policy 保单管理 · /quota 额度管理（运营配置面，不属 A1–A9 能力编号体系；
 *   /plan /liability 为保单下钻页，hidden）
 *
 * 2026-11-12 追加两条**不进菜单的 hidden 路由**：`/workbench`（我的工作台，默认落点）与
 * `/case`（案件 360）。它们不是「第 16、17 个菜单」，而是 Fiori Launchpad 形态的 My Home 与
 * case record：由工作台卡片 / 深链 / 命令面板进入，**不占 IAM 菜单、不改 permission、不改迁移**。
 * 故 `visibleRoutes` 的顺序与条数完全不变，单导航探针的「菜单顺序 = 声明顺序」断言不受影响；
 * 探针在 `claim-single-nav-probe.mjs:98-101` 对 hidden 路由豁免「功能不可达」断言。
 */
export interface ClaimRoute {
  /** 微应用内部路由短路径（浏览器地址栏为 `/sclaim/claim` + 本值；见 sclaimRoutes.ts）。 */
  path: string;
  /** 菜单名 = 顶栏标题 = 本页唯一标题（与 IAM 菜单 `name` 逐字一致）。 */
  name: string;
  /** 菜单/页面图标（IAM 菜单存的是同名 antd 组件名字符串）。 */
  icon: ReactElement;
  /** 页面组件。 */
  element: ReactElement;
  /** 进入 `/claim` 时的落点（内勤主入口）。 */
  isDefault?: boolean;
  /**
   * 不进导航菜单（路由仍然可达）。
   *
   * <p>计划/险种/责任是<b>强依附保单的下钻页</b>而非独立工作台：计划挂在保单下、
   * 责任挂在计划下，独立菜单会强迫用户"先点菜单、再补保单上下文"——多一次无意义的选择。
   * 业界形态（含参考站 policyRuleConfig）：这类页面有独立路由，但从对象列表
   * （保单管理 → 配置 → 计划行 → 责任配置）逐级深链进入，不占顶级菜单。
   *
   * <p>侧栏配置面收敛为两个入口（2026-11-01 迁移 0093）：
   *   · 保单管理 —— 「配置」按钮下钻 计划/险种（/plan）→ 责任（/liability）；
   *   · 额度管理 —— 个人额度/公账巡检是跨保单动线，独立入口成立。
   * 曾短暂存在过的 `/policy-config` 单页聚合（三页能力并集）已删除——同一功能两套界面
   * 必然漂移。探针（claim-single-nav-probe）对 hidden 路由豁免菜单全等，
   * 其可达性由「配置」按钮深链保证。
   */
  hidden?: boolean;
}

export const CLAIM_ROUTES: ClaimRoute[] = [
  { path: '/pre-exam', name: '初审工作台', icon: <SolutionOutlined />, element: <PreExamWorkbenchPage /> },
  { path: '/review', name: '核赔工作台', icon: <AuditOutlined />, element: <ReviewWorkbenchPage /> },
  { path: '/adjust', name: '理算归因', icon: <CalculatorOutlined />, element: <AdjustmentAttributionPage /> },
  { path: '/evidence', name: '材料上传', icon: <FileAddOutlined />, element: <EvidenceUploadPage /> },
  { path: '/fund', name: '资金工作台', icon: <BankOutlined />, element: <FundWorkbenchPage /> },
  { path: '/appeal', name: '申诉复议', icon: <FileProtectOutlined />, element: <AppealPage /> },
  { path: '/suspend', name: '挂起/恢复', icon: <PauseCircleOutlined />, element: <SuspendPage /> },
  { path: '/inspection', name: '后督抽检', icon: <SafetyCertificateOutlined />, element: <InspectionWorkbenchPage /> },
  { path: '/submit', name: '理赔申请', icon: <FormOutlined />, element: <ClaimSubmitPage /> },
  { path: '/progress', name: '理赔进度', icon: <HistoryOutlined />, element: <ClaimProgressPage /> },
  // 案件查询：2026-11-29 从 hidden 速查页提升为正式侧栏菜单项（查询组）。
  // IAM 菜单 order_no=11（接在 /progress=10 之后，/policy 让位到空槽 12），
  // 见 scripts/migration/0152_seed_claim_case_query_menu.sql；读写码 claim:claims:read。
  // 右下角「案件速查」常驻按钮仍保留在其它菜单页；本页自身由 GlobalCaseFinder 隐藏该按钮。
  { path: '/case-query', name: '案件查询', icon: <SearchOutlined />, element: <CaseQueryPage /> },
  { path: '/policy', name: '保单管理', icon: <FileTextOutlined />, element: <PolicyManagementPage /> },
  { path: '/plan', name: '计划配置', icon: <DeploymentUnitOutlined />, element: <PlanConfigPage />, hidden: true },
  { path: '/quota', name: '额度管理', icon: <ClusterOutlined />, element: <QuotaConfigPage /> },
  { path: '/liability', name: '责任配置', icon: <TagsOutlined />, element: <LiabilityConfigPage />, hidden: true },
  { path: '/library', name: '基础目录库', icon: <DatabaseOutlined />, element: <LibraryPage /> },
  // 多保司主数据映射链路（承保主体 + 保司码→标准码 crosswalk）。
  // 侧栏入口由 IAM 菜单提供（见 scripts/migration/0102_seed_claim_mapping_menus.sql，与 routes.tsx 同提交），
  // 菜单名 / 顺序 / 图标必须与本文件逐字一致，否则 scripts/e2e/ui/claim-single-nav-probe.mjs 判红。
  { path: '/insurers', name: '承保主体', icon: <SafetyCertificateOutlined />, element: <InsurerManagementPage /> },
  { path: '/mappings', name: '主数据映射', icon: <LinkOutlined />, element: <MappingPage /> },
  // AI 治理 / 运营分析看板：2026-11-22 从工作台深链提升为正式侧栏菜单项（治理空间）。
  // 二者消费的后端读码都是 claim:claims:read，IAM 菜单与顺序见 0136_seed_claim_governance_menus.sql；
  // App.tsx 的 HIDDEN_ROUTE_REQUIRED 仍保留其 Auth 守卫（按 path 查表，与 hidden 无关）——
  // 直接输 hash 绕过侧栏时依然 fail-closed，不能因为进了菜单就去掉鉴权。
  { path: '/ai-governance', name: 'AI 治理', icon: <SafetyCertificateOutlined />, element: <AiGovernancePage /> },
  { path: '/analytics', name: '运营分析看板', icon: <DashboardOutlined />, element: <AnalyticsDashboardPage /> },
  // 案件签收：线上自动签收与线下人工签收（IAM 菜单 order_no=20，接在治理组之后，避免重排既有菜单）。
  { path: '/sign', name: '案件签收', icon: <SafetyCertificateOutlined />, element: <CaseSignPage /> },
  // 盲标工作台：防反馈环金标准闸门的标注面，hidden 路由，从核赔工作台「盲标」深链进入（同 /ai-governance 形态）。
  { path: '/blind-labels', name: '盲标工作台', icon: <FormOutlined />, element: <BlindLabelWorkbenchPage />, hidden: true },
  // My Home：登录后默认落点。hidden 且 isDefault —— 不占菜单，但空 hash / 未知 hash 都落到这里。
  { path: '/workbench', name: '我的工作台', icon: <SolutionOutlined />, element: <WorkbenchPage />, hidden: true, isDefault: true },
  // 案件 360：单一 case record，URL 契约 /case?claimId=...&tab=...（见 workbench/caseDeepLinks.ts）。
  { path: '/case', name: '案件 360', icon: <AuditOutlined />, element: <Case360Page />, hidden: true },
  // 决策图编排：hidden 配置页，无 IAM 菜单（不新增菜单迁移脚本）；从保单管理「决策图编排」下钻进入。
  // 单导航探针对 hidden 路由豁免「功能不可达」断言，visibleRoutes 顺序与条数不受影响。
  { path: '/decision-graph', name: '决策图编排', icon: <SettingOutlined />, element: <DecisionGraphDesignerPage />, hidden: true },
  // 统一审计时间线：hidden 案件级下钻页，从案件 360 进入；只读聚合既有留痕，不占 IAM 菜单。
  { path: '/audit', name: '审计时间线', icon: <HistoryOutlined />, element: <AuditTimelinePage />, hidden: true },
];

/** shell（qiankun activeRule）侧的路由前缀；菜单 path 形如 `/sclaim/claim/<hash>`（无 hash）。 */
export const CLAIM_MENU_PREFIX = '/sclaim/claim';

/** 默认落点（无 hash 时重定向目标）。 */
export const CLAIM_DEFAULT_PATH = CLAIM_ROUTES.find((r) => r.isDefault)?.path ?? CLAIM_ROUTES[0].path;
