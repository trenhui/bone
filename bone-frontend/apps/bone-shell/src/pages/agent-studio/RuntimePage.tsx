import { useMemo, useState } from 'react';
import AgentSubNav from './AgentSubNav';
import {
  HITL_SLA_TIMELINE,
  IDEMPOTENCY_MATRIX,
  RECOVERY_PHASES,
  RISK_TIERS,
  RUNTIME_CONTRACTS,
  RUNTIME_RUN,
  type RuntimeStep,
} from './agentNativeData';
import './agent-studio.css';
import './agent-native.css';

const STEP_STATUS_LABEL: Record<RuntimeStep['status'], string> = {
  pending: '待执行',
  running: '在途（写前记账）',
  succeeded: '已收敛',
  failed: '失败',
  skipped: '跳过',
};

const RISK_LABEL: Record<string, string> = {
  R0: '只读',
  R1: '分析',
  R2: '草稿',
  R3: '提交',
  R4: '不可逆',
};

/**
 * 运行态持久化可视化（AgentRun / AgentStep / Checkpoint）。
 * 交互重点：崩溃恢复是「续跑非重放」——从最近的 checkpoint 恢复，
 * 已收敛的 step 不重跑，在途 step 重新进入闸门，全程 @Version 乐观锁。
 */
export default function RuntimePage(): JSX.Element {
  const [phase, setPhase] = useState(0);
  const [selectedStep, setSelectedStep] = useState<string | null>(null);

  const stepById = useMemo(
    () => new Map(RUNTIME_RUN.steps.map((s) => [s.id, s])),
    [],
  );
  const selected = selectedStep ? stepById.get(selectedStep) ?? null : null;

  // 恢复演练分三态：0 中断 → 1 从 cp-03 续跑 → 2 续跑完成
  const resumed = phase >= 1;
  const finished = phase >= 2;

  return (
    <div className="agent-studio">
      <header className="as-head">
        <div className="as-crumb">Agent 协作台 / 运行态</div>
        <h1 className="as-title">
          运行态持久化
          <span className="as-demo-tag">演示数据 · 三表设计待 L3 审批</span>
        </h1>
        <p className="as-sub">
          AgentRun / AgentStep / Checkpoint · 写前记账 · 崩溃续跑非重放 · @Version 乐观锁（禁 FOR UPDATE）
        </p>
      </header>

      <AgentSubNav />

      <div className="an-runbar" role="group" aria-label="运行态概览">
        <div className="an-runbar-item">
          <span className="an-runbar-k">runId</span>
          <span className="an-runbar-v mono">{RUNTIME_RUN.runId}</span>
        </div>
        <div className="an-runbar-item">
          <span className="an-runbar-k">correlationId</span>
          <span className="an-runbar-v mono">{RUNTIME_RUN.correlationId}</span>
        </div>
        <div className="an-runbar-item">
          <span className="an-runbar-k">乐观锁版本</span>
          <span className="an-runbar-v">@Version = {RUNTIME_RUN.version}</span>
        </div>
        <div className="an-runbar-item">
          <span className="an-runbar-k">当前状态</span>
          <span className={`as-pill ${finished ? 'ok' : resumed ? 'warn' : 'bad'}`}>
            {finished ? '续跑完成' : resumed ? '续跑中' : '进程中断'}
          </span>
        </div>
      </div>

      <div className="an-grid">
        {/* ── 左：Step 时间线 ── */}
        <section className="as-panel">
          <div className="as-panel-h">
            <strong>执行步骤（append-only）</strong>
            <span className="as-pill info">{RUNTIME_RUN.steps.length} 步</span>
            <span className="as-grow" />
            <span className="as-note">点步骤看写前记账与检查点</span>
          </div>
          <div className="as-panel-b tight">
            <div className="an-plan">目标：{RUNTIME_RUN.plan}</div>
            <ol className="an-steps">
              {RUNTIME_RUN.steps.map((s) => {
                const tone =
                  s.status === 'succeeded' ? 'ok' : s.status === 'running' ? 'warn' : '';
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      className={`an-step${selectedStep === s.id ? ' sel' : ''}`}
                      onClick={() => setSelectedStep(s.id)}
                      aria-pressed={selectedStep === s.id}
                    >
                      <span className="an-step-seq">{s.seq}</span>
                      <span className="an-step-main">
                        <span className="an-step-name">{s.name}</span>
                        <span className="an-step-tool mono">{s.tool ?? '—'}</span>
                      </span>
                      <span className="an-step-tags">
                        <span className={`as-pill ${tone}`}>{STEP_STATUS_LABEL[s.status]}</span>
                        <span className="as-pill purple">{s.risk}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="as-note" style={{ marginTop: 8 }}>
              单 run 同时只有一个活跃 step ⇒ 用 @Version 乐观锁即可，无需 SELECT ... FOR UPDATE。
              Step 表 append-only，状态只允许一次收敛；重复收敛直接丢弃。
            </div>
          </div>
        </section>

        {/* ── 右：检查点 + 恢复演练 ── */}
        <div>
          <section className="as-panel">
            <div className="as-panel-h">
              <strong>检查点（state_hash）</strong>
              <span className="as-pill info">{RUNTIME_RUN.checkpoints.length} 个</span>
            </div>
            <div className="as-panel-b tight">
              {RUNTIME_RUN.checkpoints.map((cp) => (
                <div className="an-cp" key={cp.id}>
                  <div className="an-cp-head">
                    <span className="mono">{cp.id}</span>
                    <span className="an-cp-hash mono">{cp.stateHash}</span>
                  </div>
                  <div className="an-cp-note">{cp.note}</div>
                  <div className="an-cp-meta">
                    step={cp.stepRef} · {cp.createdAt}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="as-panel" style={{ marginTop: 12 }}>
            <div className="as-panel-h">
              <strong>崩溃恢复演练</strong>
              <span className="as-pill amber">续跑非重放</span>
            </div>
            <div className="as-panel-b">
              <ol className="an-recovery">
                {RECOVERY_PHASES.map((p, i) => (
                  <li key={p.id} className={i < phase ? 'done' : i === phase ? 'current' : ''}>
                    <b>{p.label}</b>
                    <div>{p.detail}</div>
                  </li>
                ))}
              </ol>
              <div className="an-recovery-acts">
                <button
                  type="button"
                  className="as-btn primary"
                  onClick={() => setPhase((v) => Math.min(v + 1, RECOVERY_PHASES.length - 1))}
                  disabled={finished}
                >
                  {phase === 0 ? '模拟从检查点续跑' : phase === 1 ? '完成续跑' : '已完成'}
                </button>
                <button type="button" className="as-btn" onClick={() => setPhase(0)}>
                  重置演练
                </button>
              </div>
              <div className="as-note" style={{ marginTop: 8 }}>
                恢复 = 续跑，不是重放：不重复已收敛步骤的副作用，不重新生成已确认的工件。
              </div>
            </div>
          </section>
        </div>
      </div>

      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>幂等去重矩阵</strong>
          <span className="as-pill info">重复事件不重复落库</span>
        </div>
        <div className="as-panel-b" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="as-table" style={{ cursor: 'default' }}>
            <thead>
              <tr>
                <th scope="col">场景</th>
                <th scope="col">去重键</th>
                <th scope="col">保证</th>
              </tr>
            </thead>
            <tbody>
              {IDEMPOTENCY_MATRIX.map(([scene, key, guarantee]) => (
                <tr key={scene} style={{ cursor: 'default' }}>
                  <td>{scene}</td>
                  <td className="mono">{key}</td>
                  <td>{guarantee}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* O6 · 运行态三条契约：写持久化代码前必须定稿（幂等/确定性/HITL 超时） */}
      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>运行态三条契约</strong>
          <span className="as-pill amber">写持久化代码前定稿</span>
          <span className="as-grow" />
          <span className="as-note">手写 checkpoint/replay 最易翻车的三处</span>
        </div>
        <div className="as-panel-b">
          <div className="ao-contracts">
            {RUNTIME_CONTRACTS.map((c) => (
              <div className="ao-contract" key={c.id}>
                <div className="ao-contract-head">
                  <span className="as-pill purple">{c.id}</span>
                  <b>{c.name}</b>
                </div>
                <div className="ao-contract-rule mono">{c.rule}</div>
                <div className="ao-contract-guard">{c.guard}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* O6 · 审批超时升级：复用 workflow-engine SLA Timer，R4 不因超时自动放行 */}
      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>审批超时升级时间线</strong>
          <span className="as-pill warn">复用 SLA Timer</span>
        </div>
        <div className="as-panel-b">
          <ol className="ao-sla">
            {HITL_SLA_TIMELINE.map((s) => (
              <li key={s.at} className={`state-${s.state}`}>
                <span className="ao-sla-at mono">{s.at}</span>
                <span className="ao-sla-body">
                  <b>{s.event}</b>
                  <span>{s.detail}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="as-note" style={{ marginTop: 8 }}>
            等待必须持久化：审批可能过夜或过周，同步挂起线程是灾难；超时只触发提醒/升级，不自动放行高风险。
          </div>
        </div>
      </section>

      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>步骤 / 检查点详情</strong>
          <span className="as-pill purple">display-safe</span>
        </div>
        <div className="as-panel-b">
          {selected ? (
            <div className="an-detail-grid">
              <div>
                <div className="an-k">写前记账</div>
                <div className="an-v">{selected.writeAhead ? '是 · 动作前先落 RUNNING 行' : '否 · 尚未执行'}</div>
              </div>
              <div>
                <div className="an-k">关联检查点</div>
                <div className="an-v mono">{selected.checkpoint ?? '—'}</div>
              </div>
              <div>
                <div className="an-k">耗时</div>
                <div className="an-v">{selected.durationMs != null ? `${selected.durationMs} ms` : '—'}</div>
              </div>
              <div>
                <div className="an-k">风险等级</div>
                <div className="an-v">
                  {selected.risk} · {RISK_LABEL[selected.risk]} ·{' '}
                  {RISK_TIERS.find((t) => t.level === selected.risk)?.strategy ?? ''}
                </div>
              </div>
              {selected.error && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <div className="an-k">中断原因</div>
                  <div className="an-v" style={{ color: 'var(--as-red)' }}>
                    {selected.error}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="as-note">点击左侧任一执行步骤，查看写前记账、检查点、风险等级与中断原因。</div>
          )}
        </div>
      </section>
    </div>
  );
}
