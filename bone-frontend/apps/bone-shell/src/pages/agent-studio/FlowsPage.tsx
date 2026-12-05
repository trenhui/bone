import { useMemo, useState } from 'react';
import AgentSubNav from './AgentSubNav';
import {
  CONTRACT_FLOW,
  FLOW_LEGEND,
  PROCUREMENT_FLOW,
  RISK_TIERS,
  type FlowStep,
} from './agentNativeData';
import './agent-studio.css';
import './agent-native.css';

type FlowId = 'procurement' | 'contract';

const ACTOR_LABEL: Record<FlowStep['actor'], string> = {
  LLM: '模型',
  RULE: '规则',
  HUMAN: '人工',
  APP: '系统',
};

const STATE_LABEL: Record<FlowStep['state'], string> = {
  done: '已执行',
  current: '执行中',
  gate: '人工闸门',
  pending: '待执行',
};

/**
 * 两个业务闭环（采购目标执行 / 合同智能审查）。
 * 每一步显式回答第一性原理三问：谁在执行？依据是什么？错了怎么退回？
 * 人工闸门是模型绕不过的路径：未批准则零副作用。
 */
export default function FlowsPage(): JSX.Element {
  const [flow, setFlow] = useState<FlowId>('procurement');
  const [gatePassed, setGatePassed] = useState(false);
  const [rejected, setRejected] = useState(false);

  const steps = flow === 'procurement' ? PROCUREMENT_FLOW : CONTRACT_FLOW;
  const gateIndex = useMemo(() => steps.findIndex((s) => s.state === 'gate'), [steps]);

  const switchFlow = (next: FlowId) => {
    setFlow(next);
    setGatePassed(false);
    setRejected(false);
  };

  return (
    <div className="agent-studio">
      <header className="as-head">
        <div className="as-crumb">Agent 协作台 / 业务闭环</div>
        <h1 className="as-title">
          业务闭环
          <span className="as-demo-tag">演示数据 · 不落业务状态</span>
        </h1>
        <p className="as-sub">
          采购目标执行 + 合同智能审查 · 每步回答「谁执行 / 依据 / 怎么退回」· 高风险闸门 100% 人工
        </p>
      </header>

      <AgentSubNav />

      <div className="as-modes" role="tablist" aria-label="业务闭环选择" style={{ marginBottom: 12 }}>
        <button
          type="button"
          role="tab"
          aria-selected={flow === 'procurement'}
          className={`as-mode-btn${flow === 'procurement' ? ' on' : ''}`}
          onClick={() => switchFlow('procurement')}
        >
          采购目标执行
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={flow === 'contract'}
          className={`as-mode-btn${flow === 'contract' ? ' on' : ''}`}
          onClick={() => switchFlow('contract')}
        >
          合同智能审查
        </button>
      </div>

      <div className="an-callout">
        {flow === 'procurement'
          ? '用户一句「采购 100 台电脑，预算 50 万，下月 10 日前交付」→ Agent 只推进到「待批准」；金额、税率、总价由确定性系统计算，授标 / 付款 / 银行账户变更永不自动。'
          : '合同不是采购的子功能，而是独立限界上下文。风险分析（AI 建议 + 原文定位）与政策校验（规则硬结论）必须分开——否则无法回答「这条风险是模型觉得有，还是制度规定有」。'}
      </div>

      <section className="as-panel">
        <div className="as-panel-h">
          <strong>
            {flow === 'procurement' ? '采购目标执行' : '合同智能审查'} · 六步闭环
          </strong>
          <span className="as-pill info">{steps.length} 步</span>
          <span className="as-grow" />
          <span className="as-note">角色：模型给建议 / 规则给结论 / 人工守闸门 / 系统落事务</span>
        </div>
        <div className="as-panel-b">
          <div className="an-legend">
            {FLOW_LEGEND.map((l) => (
              <span className={`an-legend-chip an-actor-${l.actor.toLowerCase()}`} key={l.actor} title={l.hint}>
                <b>{ACTOR_LABEL[l.actor]}</b> {l.actor}
              </span>
            ))}
          </div>

          <ol className="an-flow">
            {steps.map((s, i) => {
              const isGate = s.state === 'gate';
              const gateDone = isGate && gatePassed;
              const gateRejected = isGate && rejected;
              const beforeGate = isGate && !gatePassed && !rejected;
              const afterGate = gateIndex >= 0 && i > gateIndex;
              // 闸门被拒后，其后步骤不可执行
              const blocked = rejected && afterGate;
              const stateLabel = gateDone
                ? '已批准'
                : gateRejected
                  ? '已拒绝'
                  : STATE_LABEL[s.state];
              const tone = gateDone
                ? 'ok'
                : gateRejected
                  ? 'bad'
                  : isGate
                    ? 'warn'
                    : s.state === 'done'
                      ? 'ok'
                      : '';
              return (
                <li key={s.seq} className={`an-flow-item${blocked ? ' blocked' : ''}`}>
                  <div className="an-flow-rail">
                    <span className={`an-flow-dot an-actor-${s.actor.toLowerCase()}`}>{s.seq}</span>
                    <span className="an-flow-line" />
                  </div>
                  <div className="an-flow-body">
                    <div className="an-flow-head">
                      <b>{s.phase}</b>
                      <span className="as-pill purple">{s.risk}</span>
                      <span className={`as-pill ${tone}`}>{stateLabel}</span>
                      <span className="an-flow-actor">{ACTOR_LABEL[s.actor]} · {s.who}</span>
                    </div>
                    <div className="an-flow-detail">{s.detail}</div>
                    <div className="an-threeq">
                      <div><span className="an-q">谁执行</span><span>{s.who}</span></div>
                      <div><span className="an-q">依据</span><span>{s.basis}</span></div>
                      <div><span className="an-q">怎么退回</span><span>{s.rollback}</span></div>
                    </div>
                    {beforeGate && (
                      <div className="an-gate" role="group" aria-label="人工批准闸门">
                        <div className="an-gate-title">
                          {flow === 'procurement' ? '人工批准：Agent 到此为止，不替人签字' : '法务 / 业务复核：高风险 100% 人工'}
                        </div>
                        <div className="as-note">
                          {flow === 'procurement'
                            ? '展示方案 + 报价依据 + 风险报告 + 预算占用后，由采购负责人显式批准；未批准零副作用。'
                            : '法务确认风险、业务确认商务条件，各自留痕；高风险条款不可由模型直接放行。'}
                        </div>
                        <div className="an-gate-acts">
                          <button type="button" className="as-btn primary" onClick={() => setGatePassed(true)}>
                            批准并继续
                          </button>
                          <button type="button" className="as-btn danger" onClick={() => setRejected(true)}>
                            拒绝（零副作用）
                          </button>
                        </div>
                      </div>
                    )}
                    {gateRejected && (
                      <div className="as-note" style={{ color: 'var(--as-red)' }}>
                        已拒绝：闸门后步骤不执行，全程零副作用；事件流保留决策过程可回放。
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>风险等级与执行策略</strong>
          <span className="as-pill bad">R4 永不自动</span>
        </div>
        <div className="as-panel-b" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="as-table" style={{ cursor: 'default' }}>
            <thead>
              <tr>
                <th scope="col">等级</th>
                <th scope="col">名称</th>
                <th scope="col">示例</th>
                <th scope="col">执行策略</th>
                <th scope="col">可自动</th>
              </tr>
            </thead>
            <tbody>
              {RISK_TIERS.map((t) => (
                <tr key={t.level} style={{ cursor: 'default' }}>
                  <td><span className="as-pill purple">{t.level}</span></td>
                  <td>{t.name}</td>
                  <td className="mono" style={{ fontFamily: 'inherit', fontSize: 12 }}>{t.examples}</td>
                  <td>{t.strategy}</td>
                  <td>{t.auto ? '是' : '否'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
