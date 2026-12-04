/**
 * Agent 协作台数据模型（v5 · C4 Agent↔UI 事件契约 / AG-UI）
 *
 * 设计边界（见《BONE 平台外壳 v5 升级与 Agent 交互设计》）：
 * · 事件是**结构化**的，不是聊天文本：工具调用、审批、工件各自是一等事件。
 * · 每条事件必须携带 runId / timestamp / source / summary 四字段。
 * · 思维链、原始 prompt、凭据**刻意不下发**到前端（excluded 显式声明，用于把安全边界可视化）。
 *
 * ⚠ 本文件是前端演示模型：仓库现状 Agent 能力为零实现（工具调用 / MCP 全仓零命中）。
 *   UI 标注「演示数据」，不得据此宣称能力已上线。
 */

/** 九类事件 —— 覆盖生命周期、文本、工具、审批、工件五个方面 */
export type AgentEventType =
  | 'agent.started'
  | 'text.message'
  | 'tool.started'
  | 'tool.progress'
  | 'tool.completed'
  | 'approval.requested'
  | 'approval.resolved'
  | 'artifact.created'
  | 'agent.completed';

export type AgentEventKind = 'lifecycle' | 'message' | 'tool' | 'approval' | 'artifact';

/** 会话状态：四种，不允许跳跃（设计文档 §3.2 会话状态模型） */
export type RunState = 'idle' | 'running' | 'awaiting' | 'finished';

/** 协作模式：不是权限等级，而是**打断时机**的选择 */
export type AgentModeId = 'hitl' | 'hotl' | 'delegation';

/** 写操作闸门的四种处置 */
export type ApprovalDecision = 'approved' | 'edited' | 'rejected' | 'handoff';

export interface DiffLine {
  kind: 'ctx' | 'del' | 'add';
  text: string;
}

export interface AgentEvent {
  /** 稳定标识：一次任务内不变，用于把分散事件串成一条链 */
  id: string;
  type: AgentEventType;
  /** 可展示摘要（脱敏后的可读文本） */
  summary: string;
  detail: string;
  /** 来源服务 */
  source: string;
  /** 展示用时间戳 */
  timestamp: string;
  tool?: string;
  /** prepare 阶段产出的变更预览；确认前零副作用 */
  diff?: DiffLine[];
  /** 审批事件是否已被处置 */
  resolved?: boolean;
  decision?: ApprovalDecision;
}

export interface AgentTool {
  name: string;
  description: string;
  inputSchema: string;
  /** L1 公开 / L2 受控 / L3 敏感 */
  permissionLevel: string;
  /** HITL 要求：不需要 / 建议确认 / 必须（prepare-commit 分离） */
  hitl: string;
  /** 审计绑定：记录到哪张证据表、关联哪些标识 */
  auditBinding: string;
  /** 幂等键：重复调用的去重依据 */
  idempotencyKey: string;
  risk: '低' | '中' | '高';
  app: string;
}

export interface AgentMode {
  id: AgentModeId;
  name: string;
  short: string;
  description: string;
  behavior: string;
  humanRole: string;
  scenario: string;
}

export const EVT_META: Record<AgentEventType, { kind: AgentEventKind; tone: 'primary' | 'amber' | 'teal' | 'purple' | 'red' }> = {
  'agent.started': { kind: 'lifecycle', tone: 'primary' },
  'text.message': { kind: 'message', tone: 'primary' },
  'tool.started': { kind: 'tool', tone: 'amber' },
  'tool.progress': { kind: 'tool', tone: 'amber' },
  'tool.completed': { kind: 'tool', tone: 'teal' },
  'approval.requested': { kind: 'approval', tone: 'amber' },
  'approval.resolved': { kind: 'approval', tone: 'teal' },
  'artifact.created': { kind: 'artifact', tone: 'purple' },
  'agent.completed': { kind: 'lifecycle', tone: 'teal' },
};

/** 七要素契约：缺一项即不允许注册（CI 强校验，不是文档建议） */
export const AGENT_TOOLS: AgentTool[] = [
  {
    name: 'claim.query',
    description: '只读检索案件，返回 display-safe 摘要',
    inputSchema: '{ claimId, fields[] }',
    permissionLevel: 'L1 公开',
    hitl: '不需要',
    auditBinding: 'traceId + promptVersion',
    idempotencyKey: 'query + 参数 hash',
    risk: '低',
    app: '智能理赔',
  },
  {
    name: 'claim.adjudicate',
    description: '生成理赔理算建议（AiSuggestion，不落库）',
    inputSchema: '{ claimId, evidenceRefs[] }',
    permissionLevel: 'L2 受控',
    hitl: '建议免确认，采纳需确认',
    auditBinding: 'suggestionId → evidenceChain',
    idempotencyKey: 'suggestionId',
    risk: '中',
    app: '智能理赔',
  },
  {
    name: 'purchase.approve',
    description: '审批采购单（写操作，有副作用）',
    inputSchema: '{ poNo, decision, reason }',
    permissionLevel: 'L3 敏感',
    hitl: '必须 · prepare/commit 分离',
    auditBinding: 'confirmBy + traceId',
    idempotencyKey: 'poNo + decision',
    risk: '高',
    app: '采购协同',
  },
  {
    name: 'report.generate',
    description: '生成理赔时效报表（生成式工件）',
    inputSchema: '{ type, range }',
    permissionLevel: 'L2 受控',
    hitl: '生成前确认',
    auditBinding: 'artifactId + promptVersion',
    idempotencyKey: 'type + range',
    risk: '中',
    app: 'AI 能力',
  },
  {
    name: 'nav.intent',
    description: '发起跨应用意图导航（C2 Intent）',
    inputSchema: '{ object, action, params }',
    permissionLevel: 'L1 公开',
    hitl: '不需要',
    auditBinding: 'correlationId',
    idempotencyKey: 'object + action',
    risk: '低',
    app: '智能理赔',
  },
];

export const AGENT_MODES: AgentMode[] = [
  {
    id: 'hitl',
    name: '人在环内 HITL',
    short: 'HITL',
    description: '每个写操作暂停等待人工确认，确认前不产生副作用',
    behavior: '每个写操作暂停等待确认',
    humanRole: '逐步批准、改参、拒绝',
    scenario: '资金、审批、生产变更',
  },
  {
    id: 'hotl',
    name: '人在环上 HOTL',
    short: 'HOTL',
    description: 'Agent 自动推进，事件实时可见，可随时暂停 / 改参 / 打断',
    behavior: '自动推进，事件实时可见',
    humanRole: '看仪表盘监督，随时打断',
    scenario: '批量处理、日常运维',
  },
  {
    id: 'delegation',
    name: '目标委托 Delegation',
    short: 'Delegation',
    description: '给目标后台执行，仅在关键节点与完成时通知；写操作转异步审批',
    behavior: '后台执行，关键节点通知',
    humanRole: '给目标，完成后复核',
    scenario: '长任务、报表生成',
  },
];

export const RUN_STATE_LABEL: Record<RunState, { text: string; hint: string }> = {
  idle: { text: '待发起', hint: '已选 Agent 与协作模式，尚未执行' },
  running: { text: '执行中', hint: '事件流持续推进' },
  awaiting: { text: '待确认', hint: '停在写操作闸门前，等待人工处置' },
  finished: { text: '已结束', hint: '完成或终止，可重置或回放' },
};

export const DEMO_CONTEXT = {
  runId: 'run-20261204-8f31',
  correlationId: 'demo-trace-8f31',
  source: 'bone-ai-app',
  target: '审批采购单 PO-2026-0888（¥46,800）并核对关联案件',
} as const;

/** 审批卡片上的 prepare 变更预览 —— 确认前数据库无任何改动 */
export const APPROVAL_DIFF: DiffLine[] = [
  { kind: 'ctx', text: 'poNo: PO-2026-0888' },
  { kind: 'del', text: 'status: 待审批' },
  { kind: 'add', text: 'status: 已通过' },
  { kind: 'ctx', text: 'confirmBy: 当前用户 · idem: PO-2026-0888+approve' },
];

interface ScriptStep {
  type: AgentEventType;
  summary: string;
  detail: string;
  tool?: string;
  diff?: DiffLine[];
  /** 该步之后需要等待人工闸门 */
  pause?: boolean;
}

/**
 * 标准事件剧本：三次工具调用、一次人工确认。
 * 与设计文档 §4.2 一致：启动 → 目标 → 检索 → 检索完成 → prepare 写操作 →
 * 审批请求（暂停）→ commit → 生成工件 → 完成。
 */
export const AGENT_SCRIPT: ScriptStep[] = [
  {
    type: 'agent.started',
    summary: 'Agent 会话启动 · runId 已分配',
    detail: `runId=${DEMO_CONTEXT.runId} · correlationId 复用网关 X-Trace-Id · promptVersion=p2026-12`,
  },
  {
    type: 'text.message',
    summary: `理解目标：${DEMO_CONTEXT.target}`,
    detail: 'display-safe 摘要；原始 prompt 与 chain-of-thought 不下发到前端。',
  },
  {
    type: 'tool.started',
    summary: '调用 claim.query 只读检索关联案件',
    detail: 'tool=claim.query · level=L1 公开 · 无副作用 · 权限继承当前用户 token',
    tool: 'claim.query',
  },
  {
    type: 'tool.completed',
    summary: '检索完成：命中 1 起关联案件，返回摘要',
    detail: '输入/输出以结构化事件呈现，不渲染原始 JSON；来源：t_claim_case',
    tool: 'claim.query',
  },
  {
    type: 'tool.started',
    summary: '准备 purchase.approve（预演草稿，未提交）',
    detail: 'tool=purchase.approve · level=L3 敏感 · prepare 阶段只生成 diff 预览，零副作用',
    tool: 'purchase.approve',
    diff: APPROVAL_DIFF,
  },
  {
    type: 'approval.requested',
    summary: '请求人工确认：审批 PO-2026-0888（¥46,800）',
    detail: '高风险写操作必须显式批准；prepare 与 commit 分离；可改参 / 拒绝 / 转人工接手并保留上下文',
    tool: 'purchase.approve',
    diff: APPROVAL_DIFF,
    pause: true,
  },
  {
    type: 'tool.completed',
    summary: '已提交：采购单状态 待审批 → 已通过',
    detail: 'commit 阶段 · confirmBy=当前用户 · idem=PO-2026-0888+approve · 写入证据链',
    tool: 'purchase.approve',
  },
];

/** 确认后继续的剩余事件（commit 之后） */
export const AGENT_TAIL: ScriptStep[] = [
  {
    type: 'tool.started',
    summary: '调用 report.generate 生成审批回执',
    detail: 'tool=report.generate · level=L2 受控 · 生成前已确认',
    tool: 'report.generate',
  },
  {
    type: 'tool.completed',
    summary: '工件生成完成：审批回执卡片',
    detail: 'artifactId=art-20261204-01 · promptVersion=p2026-12',
    tool: 'report.generate',
  },
  {
    type: 'artifact.created',
    summary: '生成式工件：审批回执卡片（A2UI 声明式组件）',
    detail: 'Agent 只声明 UI 组件（card），外壳用已注册组件渲染，不生成可执行代码',
  },
  {
    type: 'agent.completed',
    summary: '任务完成 · 3 次工具调用 · 1 次人工确认',
    detail: '全程事件带稳定 runId / timestamp / source / summary；可在 Trace 面板按 correlationId 回放',
  },
];

export function nowLabel(): string {
  return new Date().toLocaleTimeString('zh-CN', { hour12: false });
}
