import { useMemo, useState } from 'react';
import {
  AGENT_MODES,
  AGENT_TOOLS,
  APPROVAL_DIFF,
  DEMO_CONTEXT,
  EVT_META,
  RUN_STATE_LABEL,
  type AgentEvent,
  type AgentModeId,
} from './agentStudioData';
import { useAgentRun } from './useAgentRun';
import AgentSubNav from './AgentSubNav';
import './agent-studio.css';

const TONE_COLOR: Record<string, string> = {
  primary: 'var(--as-primary)',
  amber: 'var(--as-amber)',
  teal: 'var(--as-teal)',
  purple: 'var(--as-purple)',
  red: 'var(--as-red)',
};

const TONE_BG: Record<string, string> = {
  primary: 'var(--as-primary-soft)',
  amber: 'var(--as-amber-bg)',
  teal: 'var(--as-teal-bg)',
  purple: 'var(--as-purple-bg)',
  red: 'var(--as-red-bg)',
};

/** 事件详情：刻意列出被排除字段，把「不暴露思维链/凭据」这条安全边界做成可见证据 */
function eventPayload(event: AgentEvent): string {
  return JSON.stringify(
    {
      type: event.type,
      runId: DEMO_CONTEXT.runId,
      timestamp: event.timestamp,
      source: event.source,
      correlationId: DEMO_CONTEXT.correlationId,
      summary: event.summary,
      detail: event.detail,
      ...(event.tool ? { tool: event.tool } : {}),
      ...(event.resolved != null ? { resolved: event.resolved } : {}),
      ...(event.decision ? { decision: event.decision } : {}),
      excluded: ['chain-of-thought', 'raw prompt', 'credentials'],
    },
    null,
    2,
  );
}

export default function AgentStudioPage(): JSX.Element {
  const [mode, setMode] = useState<AgentModeId>('hitl');
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState('¥46,800');

  const runner = useAgentRun(mode);
  const { events, state, selected, setSelected } = runner;

  const pendingApproval = useMemo(
    () => events.find((e) => e.type === 'approval.requested' && !e.resolved),
    [events],
  );
  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selected) ?? null,
    [events, selected],
  );

  const toolCalls = events.filter((e) => e.type === 'tool.started').length;
  const confirmations = events.filter(
    (e) => e.type === 'approval.resolved' && e.decision === 'approved',
  ).length;
  const activeMode = AGENT_MODES.find((m) => m.id === mode) ?? AGENT_MODES[0];
  const stateInfo = RUN_STATE_LABEL[state];
  const latest = events.length > 0 ? events[events.length - 1] : null;

  const handleEdit = () => {
    setEditing(true);
  };
  const submitEdit = () => {
    const next = amount.trim() || '¥46,800';
    setEditing(false);
    runner.submitEdit(next.includes('¥') ? next : `¥${next}`);
  };

  return (
    <div className="agent-studio">
      <header className="as-head">
        <div className="as-crumb">Agent 协作台 / 协作会话</div>
        <h1 className="as-title">
          Agent 协作会话
          <span className="as-demo-tag">演示数据 · 后端零实现</span>
        </h1>
        <p className="as-sub">
          AG-UI 事件流 · 工具调用作为一等事件 · prepare/commit 分离 · A2UI 声明式工件
        </p>
      </header>

      <AgentSubNav />

      <div className="as-protocol">
        <span>
          工具调用 <b>MCP</b>
        </span>
        <span>
          Agent 协作 <b>A2A · 暂缓</b>
        </span>
        <span>
          Agent↔前端 <b>AG-UI 事件流</b>
        </span>
        <span>
          声明式 UI <b>A2UI</b>
        </span>
        <span>
          前端 SDK <b>不手写 wire format</b>
        </span>
      </div>

      {/* 屏幕阅读器播报：事件推进与闸门出现都必须可被听见 */}
      <div className="as-sr-only" aria-live="polite">
        {latest ? `${latest.type}：${latest.summary}` : '协作会话尚未开始'}
        {state === 'awaiting' ? '。已停在写操作闸门，等待人工确认。' : ''}
      </div>

      <div className="as-shell">
        {/* ── 左：Agent 与协作模式 ── */}
        <aside className="as-aside">
          <section className="as-panel">
            <div className="as-panel-h">
              <strong>协作 Agent</strong>
            </div>
            <div className="as-panel-b tight">
              <div className="as-agent-card on">
                <span className="as-agent-ico" style={{ background: 'var(--as-purple-bg)', color: 'var(--as-purple)' }}>
                  赔
                </span>
                <span>
                  <span className="as-agent-t" style={{ display: 'block' }}>
                    理赔 / 采购编排 Agent
                  </span>
                  <span className="as-agent-s">可调用 {AGENT_TOOLS.length} 个已注册 Tool · L1–L3</span>
                </span>
              </div>
              <div className="as-agent-card" style={{ opacity: 0.62, cursor: 'not-allowed' }}>
                <span className="as-agent-ico" style={{ background: 'var(--as-teal-bg)', color: 'var(--as-teal)' }}>
                  报
                </span>
                <span>
                  <span className="as-agent-t" style={{ display: 'block' }}>
                    报表分析 Agent
                  </span>
                  <span className="as-agent-s">只读 · 2 个 Tool（本期未接入）</span>
                </span>
              </div>
            </div>
          </section>

          <section className="as-panel">
            <div className="as-panel-h">
              <strong>协作模式</strong>
            </div>
            <div className="as-panel-b tight">
              <div className="as-modes" role="radiogroup" aria-label="协作模式">
                {AGENT_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={mode === m.id}
                    className={`as-mode-btn${mode === m.id ? ' on' : ''}`}
                    onClick={() => setMode(m.id)}
                    disabled={state === 'running' || state === 'awaiting'}
                  >
                    {m.short}
                  </button>
                ))}
              </div>
              <div className="as-note">{activeMode.description}</div>
            </div>
          </section>
        </aside>

        {/* ── 中：事件流 + 详情 ── */}
        <div style={{ minWidth: 0 }}>
          <section className="as-panel">
            <div className="as-panel-h">
              <strong>结构化事件流</strong>
              <span className="as-pill info">{events.length} 事件</span>
              <span className={`as-pill${state === 'awaiting' ? ' warn' : state === 'finished' ? ' ok' : ''}`}>
                {stateInfo.text}
              </span>
              <span className="as-grow" />
              <button
                type="button"
                className="as-btn sm primary"
                onClick={runner.start}
                disabled={state === 'running' || state === 'awaiting'}
              >
                发起任务
              </button>
              <button
                type="button"
                className="as-btn sm"
                onClick={runner.pause}
                disabled={state !== 'running'}
              >
                暂停 / 打断
              </button>
              <button type="button" className="as-btn sm" onClick={runner.reset}>
                重置
              </button>
            </div>
            <div className="as-panel-b tight">
              {state === 'idle' && events.length === 0 ? (
                <div className="as-empty">
                  尚未开始协作。
                  <br />
                  选择协作模式后点「发起任务」，观察结构化事件流。
                  <div className="as-note" style={{ marginTop: 8 }}>
                    工具调用、审批、工件都是一等事件，不是聊天文本。
                  </div>
                </div>
              ) : (
                <div className="as-stream">
                  {events.map((event) => {
                    const meta = EVT_META[event.type];
                    return (
                      <button
                        key={event.id}
                        type="button"
                        className={`as-evt${selected === event.id ? ' sel' : ''}`}
                        onClick={() => setSelected(event.id)}
                        aria-pressed={selected === event.id}
                      >
                        <span className="as-rail">
                          <span
                            className="as-dot"
                            style={{
                              background: TONE_COLOR[meta.tone],
                              boxShadow: `0 0 0 3px ${TONE_BG[meta.tone]}`,
                            }}
                          />
                          <span className="as-line" />
                        </span>
                        <span className="as-evt-body">
                          <span className="as-evt-type" style={{ color: TONE_COLOR[meta.tone] }}>
                            {event.type}
                          </span>
                          <span className="as-evt-sum">{event.summary}</span>
                          <span className="as-evt-meta">
                            {event.timestamp} · source={event.source}
                            {event.tool ? ` · tool=${event.tool}` : ''}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                  {state === 'running' && (
                    <div className="as-streaming">
                      <span className="as-pulse" />
                      事件实时下发中，token 流不阻塞结构化状态更新
                    </div>
                  )}
                </div>
              )}

              {/* 写操作闸门：只有停在 await 且存在未处置审批时出现 */}
              {pendingApproval && !editing && (
                <div className="as-approval" role="group" aria-label="写操作人工确认闸门">
                  <div className="as-approval-title">人工确认 · prepare / commit 分离</div>
                  <div className="as-approval-line">
                    即将执行：<b>purchase.approve</b> · PO-2026-0888
                  </div>
                  <div className="as-diff">
                    {/* 必须读事件自身的 diff：改参后闸门要显示「新参数 vs 原值」，
                        写死 APPROVAL_DIFF 会让用户以为参数没改成功却仍被要求确认。 */}
                    {(pendingApproval.diff ?? APPROVAL_DIFF).map((line, i) => (
                      <div className={line.kind} key={`${line.kind}-${i}`}>
                        {line.text}
                      </div>
                    ))}
                  </div>
                  <div className="as-note">
                    确认前不产生副作用；人工接手将保留会话、计划、已执行调用与部分产物，不丢上下文。
                    权限继承当前用户，Agent 不提权。
                  </div>
                  <div className="as-approval-acts">
                    <button type="button" className="as-btn primary" onClick={runner.approve}>
                      确认执行 commit
                    </button>
                    <button type="button" className="as-btn" onClick={handleEdit}>
                      修改参数
                    </button>
                    <button type="button" className="as-btn danger" onClick={runner.reject}>
                      拒绝
                    </button>
                    <button type="button" className="as-btn" onClick={runner.handoff}>
                      交由人工接手
                    </button>
                  </div>
                </div>
              )}

              {pendingApproval && editing && (
                <div className="as-approval" role="group" aria-label="修改参数">
                  <div className="as-approval-title">修改参数 · 重新走闸门</div>
                  <div className="as-note">
                    只调整本次调用参数，已完成的检索与 prepare 结果复用；不重跑已完成步骤。
                  </div>
                  <div className="as-edit-row">
                    <label htmlFor="as-amount">审批金额</label>
                    <input
                      id="as-amount"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      aria-label="审批金额"
                    />
                    <button type="button" className="as-btn primary" onClick={submitEdit}>
                      重新请求确认
                    </button>
                    <button type="button" className="as-btn" onClick={() => setEditing(false)}>
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="as-panel" style={{ marginTop: 12 }}>
            <div className="as-panel-h">
              <strong>事件详情</strong>
              <span className="as-pill purple">display-safe summary</span>
            </div>
            <div className="as-panel-b">
              {selectedEvent ? (
                <pre className="as-code">{eventPayload(selectedEvent)}</pre>
              ) : (
                <div className="as-note">
                  点击任一事件查看字段。所有事件携带稳定 runId、时间戳、来源与可展示摘要；
                  原始思维链、完整 prompt 与凭据刻意不下发到前端。
                </div>
              )}
            </div>
          </section>
        </div>

        {/* ── 右：会话状态与实时护栏 ── */}
        <aside className="as-aside">
          <section className="as-panel">
            <div className="as-panel-h">
              <strong>会话状态</strong>
            </div>
            <div className="as-panel-b">
              <div className="as-stats">
                <div className="as-stat">
                  <div className="n">{toolCalls}</div>
                  <div className="l">工具调用</div>
                </div>
                <div className="as-stat">
                  <div className="n">{confirmations}</div>
                  <div className="l">人工确认</div>
                </div>
                <div className="as-stat">
                  <div className="n">{activeMode.short}</div>
                  <div className="l">协作模式</div>
                </div>
                <div className="as-stat">
                  <div className="n">L3</div>
                  <div className="l">最高风险级</div>
                </div>
              </div>
              <div className="as-note" style={{ marginTop: 8 }}>
                {stateInfo.text}：{stateInfo.hint}
              </div>
            </div>
          </section>

          <section className="as-panel">
            <div className="as-panel-h">
              <strong>实时护栏</strong>
            </div>
            <div className="as-panel-b tight">
              <div className="as-guard">
                <span className="as-guard-ico">✓</span>
                <span>权限继承当前用户 token，Agent 永不提权</span>
              </div>
              <div className="as-guard">
                <span className="as-guard-ico">✓</span>
                <span>写操作 prepare/commit 分离，确认前零副作用</span>
              </div>
              <div className="as-guard">
                <span className="as-guard-ico">✓</span>
                <span>幂等键防重复提交（poNo + decision）</span>
              </div>
              <div className="as-guard">
                <span className="as-guard-ico">✓</span>
                <span>correlationId 贯穿网关与工具审计</span>
              </div>
              <div className={`as-guard${mode === 'delegation' ? ' off' : ''}`}>
                <span className="as-guard-ico">{mode === 'delegation' ? '!' : '✓'}</span>
                <span>
                  {mode === 'delegation'
                    ? '委托模式：写操作转异步审批，闸门不被绕过'
                    : '中途可暂停 / 改参 / 取消 / 转人工'}
                </span>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
