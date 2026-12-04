import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AGENT_SCRIPT,
  AGENT_TAIL,
  DEMO_CONTEXT,
  nowLabel,
  type AgentEvent,
  type AgentModeId,
  type ApprovalDecision,
  type RunState,
} from './agentStudioData';

const STEP_INTERVAL_MS = 780;

interface ScriptStep {
  type: AgentEvent['type'];
  summary: string;
  detail: string;
  tool?: string;
  diff?: AgentEvent['diff'];
  /** 审批处置结论：统计「人工确认数」与事件详情都依赖它，不能只靠前一条事件的 resolved 标记 */
  decision?: ApprovalDecision;
  pause?: boolean;
}

export interface AgentRunApi {
  events: AgentEvent[];
  state: RunState;
  selected: string | null;
  setSelected: (id: string | null) => void;
  /** 发起任务（idle / finished 可用） */
  start: () => void;
  /** 清空事件流回到 idle */
  reset: () => void;
  /** 执行中打断：已完成调用保留，未提交操作不执行 */
  pause: () => void;
  approve: () => void;
  submitEdit: (nextAmount: string) => void;
  reject: () => void;
  handoff: () => void;
}

/**
 * Agent 协作会话状态机。
 *
 * 四态严格单向：idle → running ⇄ awaiting → finished（见设计文档 §3.2）。
 * 关键约束：
 * · 写操作 prepare/commit 分离 —— 确认前只产出 diff 预览，事件流不含 commit 结果。
 * · 三种协作模式只改变**打断时机**，不改变「是否可打断」：delegation 把闸门变异步，事件仍会出现。
 * · 改参不重跑已完成步骤：只把闸门重新置为待确认。
 */
export function useAgentRun(mode: AgentModeId): AgentRunApi {
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [state, setState] = useState<RunState>('idle');
  const [selected, setSelected] = useState<string | null>(null);

  const timer = useRef<number | null>(null);
  const queue = useRef<ScriptStep[]>([]);
  const seq = useRef(0);
  const modeRef = useRef(mode);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const clearTimer = useCallback(() => {
    if (timer.current != null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const decorate = useCallback((step: ScriptStep): string => {
    // 委托模式不是取消闸门，而是把它变成异步审批——摘要必须显式说明，否则会被误读为自动放行。
    if (step.type === 'approval.requested' && modeRef.current === 'delegation') {
      return `${step.summary} · 已进入异步审批闸门`;
    }
    return step.summary;
  }, []);

  const append = useCallback(
    (step: ScriptStep) => {
      seq.current += 1;
      const event: AgentEvent = {
        id: `${DEMO_CONTEXT.runId}-${seq.current}`,
        type: step.type,
        summary: decorate(step),
        detail: step.detail,
        source: DEMO_CONTEXT.source,
        timestamp: nowLabel(),
        tool: step.tool,
        diff: step.diff,
        decision: step.decision,
      };
      setEvents((prev) => [...prev, event]);
    },
    [decorate],
  );

  const pump = useCallback(() => {
    const next = queue.current.shift();
    if (!next) {
      setState('finished');
      return;
    }
    append(next);
    if (next.pause) {
      // 写操作闸门：停在这里，直到人工处置
      setState('awaiting');
      return;
    }
    // 终态立即收敛：agent.completed 落流后就是「已结束」，不必再空转一轮定时器
    if (next.type === 'agent.completed') {
      setState('finished');
      return;
    }
    timer.current = window.setTimeout(pump, STEP_INTERVAL_MS);
  }, [append]);

  const start = useCallback(() => {
    clearTimer();
    seq.current = 0;
    setSelected(null);
    setEvents([]);
    setState('running');
    queue.current = [...AGENT_SCRIPT];
    timer.current = window.setTimeout(pump, 260);
  }, [clearTimer, pump]);

  const reset = useCallback(() => {
    clearTimer();
    queue.current = [];
    seq.current = 0;
    setSelected(null);
    setEvents([]);
    setState('idle');
  }, [clearTimer]);

  const pause = useCallback(() => {
    if (state !== 'running') {
      return;
    }
    clearTimer();
    queue.current = [];
    append({
      type: 'text.message',
      summary: '已打断：已完成调用保留，未提交操作不执行',
      detail: '可修改参数或转人工接手，上下文不丢失；这不同于「取消整次任务」。',
    });
    setState('finished');
  }, [append, clearTimer, state]);

  const resolvePending = useCallback((decision: ApprovalDecision) => {
    setEvents((prev) =>
      prev.map((e) =>
        e.type === 'approval.requested' && !e.resolved ? { ...e, resolved: true, decision } : e,
      ),
    );
  }, []);

  const continueTail = useCallback(
    (leadStep: ScriptStep) => {
      append(leadStep);
      setState('running');
      queue.current = [...AGENT_TAIL];
      timer.current = window.setTimeout(pump, 620);
    },
    [append, pump],
  );

  /** 确认执行：进入 commit 阶段，写证据链 */
  const approve = useCallback(() => {
    if (state !== 'awaiting') {
      return;
    }
    resolvePending('approved');
    continueTail({
      type: 'approval.resolved',
      summary: '人工已批准 · confirmBy=当前用户',
      detail: '决定写入证据链，与 correlationId 绑定；commit 阶段开始执行。',
      decision: 'approved',
    });
  }, [continueTail, resolvePending, state]);

  /** 修改参数：只重走闸门，不重跑已完成的检索与 prepare */
  const submitEdit = useCallback(
    (nextAmount: string) => {
      if (state !== 'awaiting') {
        return;
      }
      resolvePending('edited');
      clearTimer();
      append({
        type: 'approval.resolved',
        summary: `人工已修改参数 · 金额调整为 ${nextAmount}，重新走闸门`,
        detail: 'steering：仅调整本次调用参数，已完成的检索与 prepare 结果复用，不重跑。',
        decision: 'edited',
      });
      append({
        type: 'approval.requested',
        summary: `请求人工确认：审批 PO-2026-0888（${nextAmount}）`,
        detail: '修改参数后重新进入写操作闸门；确认前仍为零副作用。',
        tool: 'purchase.approve',
        diff: [
          { kind: 'ctx', text: 'poNo: PO-2026-0888' },
          { kind: 'del', text: 'amount: ¥46,800（原值）' },
          { kind: 'add', text: `amount: ${nextAmount}（已改参）` },
          { kind: 'ctx', text: 'confirmBy: 当前用户 · idem: PO-2026-0888+approve' },
        ],
        pause: true,
      });
      setState('awaiting');
    },
    [append, clearTimer, resolvePending, state],
  );

  /** 拒绝：终止任务，零副作用，记录拒绝原因 */
  const reject = useCallback(() => {
    if (state !== 'awaiting') {
      return;
    }
    clearTimer();
    resolvePending('rejected');
    append({
      type: 'approval.resolved',
      summary: '人工已拒绝 · 未提交',
      detail: '拒绝原因写入审计；prepare 阶段无任何副作用，可随时重新发起。',
      decision: 'rejected',
    });
    append({
      type: 'agent.completed',
      summary: '任务终止：人工拒绝，未产生任何副作用',
      detail: '事件流完整保留，可按 correlationId 回放决策过程。',
    });
    setState('finished');
  }, [append, clearTimer, resolvePending, state]);

  /** 转人工接手：连同上下文一起移交，而不是丢一句「已转人工」 */
  const handoff = useCallback(() => {
    if (state !== 'awaiting') {
      return;
    }
    clearTimer();
    resolvePending('handoff');
    append({
      type: 'approval.resolved',
      // 摘要必须点明「移交了什么」——只写「已转人工」会把重新翻记录的成本转移给人
      summary: '已转人工接手 · 移交物：会话 + 计划 + 已执行调用 + 部分产物',
      detail: '连同升级原因一并移交，人从中断处继续；不重跑已完成步骤，不丢上下文。',
      decision: 'handoff',
    });
    append({
      type: 'agent.completed',
      summary: '任务移交：Agent 停止执行，等待人工接管',
      detail: '不重跑已完成步骤；交接记录进入审计。',
    });
    setState('finished');
  }, [append, clearTimer, resolvePending, state]);

  return {
    events,
    state,
    selected,
    setSelected,
    start,
    reset,
    pause,
    approve,
    submitEdit,
    reject,
    handoff,
  };
}
