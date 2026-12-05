import { useMemo, useRef, useState } from 'react';
import { Drawer, Tooltip } from 'antd';
import { ThunderboltOutlined } from '@ant-design/icons';
import {
  INPUT_GUARD_CASES,
  INTENT_SCENARIOS,
  INTENT_STAGES,
  type IntentScenario,
} from './agentNativeData';
import {
  askCopilot,
  CopilotApiError,
  newTraceId,
  type CopilotAskResponse,
} from '../../services/copilotApi';
import './agent-studio.css';
import './agent-native.css';

/**
 * 上下文感知 AI 输入条（v9 · Copilot Agent Mode 模式）。
 *
 * 业界依据（Microsoft 365 Copilot Agent Mode / OpenAI InputGuard / Anthropic 结构化输出）：
 * · 用户在**当前业务页面就地**下达目标，不必跳到独立 Agent 页；
 * · 输入条从路由推断当前业务域并自动带入上下文（采购/合同/理赔）；
 * · 受控链（输入护栏 → 结构化 → 规则硬结论 → 计划三问 → 人工闸门）保持为可审计的契约演示；
 * · v10 起并行调用真实后端 Copilot 端点：真实 LLM 回答 + 模型/traceId/凭据元信息，不执行写操作。
 *
 * 与 v8 目标输入页的关系：v8 是独立深链页（可做复杂演示），本组件是**就地入口**，
 * 两者共享同一套受控链数据，口径唯一，不产生第二真源。
 */

type Domain = '采购' | '合同' | '理赔' | '通用';

/** 从当前路由推断业务域。唯一口径，供组件与单测共用。 */
export function inferDomainFromPath(pathname: string): Domain {
  if (pathname.startsWith('/procurement')) return '采购';
  if (pathname.startsWith('/sclaim/claim')) return '理赔';
  if (pathname.startsWith('/agent-studio/flows')) return '合同';
  return '通用';
}

const DOMAIN_CONTEXT: Record<Domain, string> = {
  采购: '当前在采购协同工作台：已带入采购域上下文，示例目标为"采购 100 台办公电脑"。',
  合同: '当前在合同业务闭环：已带入合同域上下文，示例目标为"审查采购合同高风险条款"。',
  理赔: '当前在智能理赔：已带入理赔域上下文；理赔 Agent 属 P2，此处仅演示受控链口径。',
  通用: '当前未识别业务域：使用通用示例；可切换到采购或合同查看带上下文的演示。',
};

type Phase = 'idle' | 'guarded' | 'structured' | 'checked' | 'planned' | 'awaiting' | 'executed' | 'rejected' | 'blocked';

const PHASE_LABEL: Record<Phase, string> = {
  idle: '待输入',
  guarded: '护栏通过',
  structured: '已结构化',
  checked: '规则已校验',
  planned: '待人工确认',
  awaiting: '闸门等待',
  executed: '受控执行完成',
  rejected: '已拒绝 · 零副作用',
  blocked: '护栏拦截 · 未进入模型',
};

export interface ContextualAiInputProps {
  /** 当前路由 pathname，用于推断业务域上下文 */
  pathname: string;
}

export default function ContextualAiInput({ pathname }: ContextualAiInputProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const [domain, setDomain] = useState<Domain>(() => inferDomainFromPath(pathname));
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [guardHit, setGuardHit] = useState<string | null>(null);

  // 真实回答链路：与演示阶段链并行，互不替代——演示链保留可审计的受控语义，回答链调用真实后端。
  const [answerPhase, setAnswerPhase] = useState<'idle' | 'asking' | 'done' | 'error'>('idle');
  const [answer, setAnswer] = useState<CopilotAskResponse | null>(null);
  const [answerError, setAnswerError] = useState<{ code: string; message: string } | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  // 路径变化时重算默认域；打开抽屉时同步，不覆盖用户在抽屉内的手动切换。
  const detected = useMemo(() => inferDomainFromPath(pathname), [pathname]);

  const scenarioFor = (d: Domain): IntentScenario =>
    d === '合同' ? INTENT_SCENARIOS[1] : INTENT_SCENARIOS[0];

  const resetAnswer = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setAnswerPhase('idle');
    setAnswer(null);
    setAnswerError(null);
    setElapsedMs(0);
  };

  const openDrawer = () => {
    // 每次打开都重置到当前路由推断的上下文，避免上一页残留（Copilot 的上下文随页面走）。
    const d = detected;
    setDomain(d);
    setText(scenarioFor(d).prompt);
    setPhase('idle');
    setGuardHit(null);
    resetAnswer();
    setOpen(true);
  };

  const chooseDomain = (d: Domain) => {
    setDomain(d);
    setText(scenarioFor(d).prompt);
    setPhase('idle');
    setGuardHit(null);
    resetAnswer();
  };

  const submit = () => {
    const normalized = text.trim();
    if (!normalized) return;
    const hit = INPUT_GUARD_CASES.find(
      (c) => c.verdict === 'BLOCK' && normalized.includes(c.text.split('，')[0].slice(0, 8)),
    );
    if (hit) {
      setGuardHit(hit.reason);
      setPhase('blocked');
      return;
    }
    setGuardHit(null);
    setPhase('structured');
    void runCopilot(normalized);
  };

  /** 真实后端调用：取消与超时共用 AbortController，错误码原样展示，不做假回退。 */
  const runCopilot = async (goal: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 90_000);
    const started = performance.now();
    setAnswerPhase('asking');
    setAnswer(null);
    setAnswerError(null);
    setElapsedMs(0);
    try {
      const result = await askCopilot(
        { goal, domain, traceId: newTraceId() },
        controller.signal,
      );
      setAnswer(result);
      setAnswerPhase('done');
      setElapsedMs(Math.round(performance.now() - started));
    } catch (error) {
      setAnswerError(
        error instanceof CopilotApiError
          ? { code: error.code, message: error.message }
          : controller.signal.aborted
            ? { code: 'ABORTED', message: '已取消本次回答，未产生新的写操作' }
            : {
                code: 'NETWORK_ERROR',
                message: error instanceof Error ? error.message : '网络异常',
              },
      );
      setAnswerPhase('error');
    } finally {
      window.clearTimeout(timeout);
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  // 严格按 INTENT_STAGES 顺序推进：结构化 → 护栏 → 规则 → 计划 → 闸门，
  // 不跳段，让每段责任主体都可见（避免「一键出结果」把链跳过）。
  const advance = () => {
    const next: Record<Phase, Phase> = {
      idle: 'structured', structured: 'guarded', guarded: 'checked', checked: 'planned',
      planned: 'awaiting', awaiting: 'awaiting', executed: 'executed', rejected: 'rejected', blocked: 'blocked',
    };
    setPhase(next[phase]);
  };

  const scenario = scenarioFor(domain);
  const stageIndex: Record<Phase, number> = {
    idle: 0, structured: 1, guarded: 2, checked: 3, planned: 4,
    awaiting: 5, executed: 6, rejected: 6, blocked: 2,
  };
  const activeStage = stageIndex[phase];

  return (
    <>
      <Tooltip title="就地 AI 输入：自动带入当前业务上下文 · 受控执行">
        <button
          type="button"
          className="header-contextual-ai-btn"
          onClick={openDrawer}
          aria-label="打开就地 AI 输入"
        >
          <ThunderboltOutlined style={{ fontSize: 14 }} />
          <span className="header-cai-text">问 AI</span>
        </button>
      </Tooltip>

      <Drawer
        title="就地 AI 输入 · 上下文感知"
        open={open}
        onClose={() => setOpen(false)}
        width={520}
        className="cai-drawer"
      >
        <div className="cai-disclaimer" role="note">
          工具执行链为零实现契约演示；AI 回答由后端真实模型网关生成（注入检测 / PII 脱敏 / 证据留痕），全程不执行写操作。
        </div>

        <section className="as-panel" style={{ marginTop: 12 }}>
          <div className="as-panel-h"><strong>当前上下文</strong></div>
          <div className="cai-context">{DOMAIN_CONTEXT[domain]}</div>
          <div className="cai-domains" role="group" aria-label="切换业务域">
            {(['采购', '合同', '理赔', '通用'] as Domain[]).map((d) => (
              <button
                key={d}
                type="button"
                className={`cai-domain${domain === d ? ' on' : ''}`}
                aria-pressed={domain === d}
                onClick={() => chooseDomain(d)}
              >
                {d}
              </button>
            ))}
          </div>
        </section>

        <section className="as-panel" style={{ marginTop: 12 }}>
          <div className="as-panel-h"><strong>下达目标</strong></div>
          <ol className="ii-stages" aria-label="受控处理链阶段">
            {INTENT_STAGES.map((stage, i) => (
              <li
                key={stage.id}
                className={`ii-stage${i === activeStage ? ' active' : ''}${i < activeStage ? ' done' : ''}`}
                aria-current={i === activeStage ? 'step' : undefined}
              >
                <span className="ii-stage-seq">{i + 1}</span>
                <span className="ii-stage-name">{stage.label}</span>
                <span className="ii-stage-owner">{stage.owner}</span>
              </li>
            ))}
          </ol>
          <label className="ii-label" htmlFor="cai-goal">用一句话描述你要达成的目标</label>
          <textarea
            id="cai-goal"
            className="ii-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
            rows={3}
            maxLength={2000}
            aria-label="就地目标输入"
            placeholder="例如：采购 100 台办公电脑，预算 50 万元"
          />
          <div className="cai-input-meta">
            <span>{text.length} / 2000</span>
            <span>⌘ / Ctrl + Enter 提交 · Esc 关闭</span>
          </div>
          <div className="ii-actions">
            <button type="button" className="as-btn primary" onClick={submit} disabled={!text.trim()}>
              提交目标
            </button>
            {(['idle', 'guarded', 'structured', 'checked', 'planned'] as Phase[]).includes(phase) && (
              <button type="button" className="as-btn" onClick={advance}>单步推进</button>
            )}
            <span className={`as-pill ${phase === 'blocked' || phase === 'rejected' ? 'danger' : phase === 'idle' ? '' : 'ok'}`}>
              {PHASE_LABEL[phase]}
            </span>
          </div>
          {guardHit && (
            <div className="ii-hit" role="alert"><strong>InputGuard 拦截：</strong>{guardHit}</div>
          )}
        </section>

        {(['structured', 'checked', 'planned', 'awaiting', 'executed', 'rejected'] as Phase[]).includes(phase) && (
          <section className="as-panel ii-reveal" style={{ marginTop: 12 }}>
            <div className="as-panel-h"><strong>结构化意图</strong></div>
            <div className="ii-fields">
              {scenario.fields.map((f) => (
                <div key={f.key} className="ii-field">
                  <span className="ii-field-label">{f.label}{f.required && <em>必填</em>}</span>
                  <span className="ii-field-value">{f.value}</span>
                  <span className="ii-field-src">{f.source === 'llm' ? 'LLM 抽取' : '用户提供'}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {(['checked', 'planned', 'awaiting', 'executed', 'rejected'] as Phase[]).includes(phase) && (
          <section className="as-panel" style={{ marginTop: 12 }}>
            <div className="as-panel-h">
              <strong>规则硬结论 + 计划三问</strong>
              <span className={`as-pill ${scenario.risk === 'R4' ? 'danger' : 'purple'}`}>{scenario.risk}</span>
            </div>
            {scenario.ruleVerdict.map((v) => (
              <div key={v.label} className={`ii-verdict ${v.result === 'PASS' ? 'ok' : 'block'}`}>
                <strong>{v.label}</strong> · {v.result}
                <span className="ii-verdict-detail">{v.detail}</span>
              </div>
            ))}
            <div className="an-threeq" style={{ marginTop: 8 }}>
              <div className="an-q"><span className="an-q-label">谁在执行</span><span className="an-q-text">{scenario.plan.who}</span></div>
              <div className="an-q"><span className="an-q-label">依据是什么</span><span className="an-q-text">{scenario.plan.basis}</span></div>
              <div className="an-q"><span className="an-q-label">错了怎么退回</span><span className="an-q-text">{scenario.plan.rollback}</span></div>
            </div>
          </section>
        )}

        {(['planned', 'awaiting', 'executed', 'rejected'] as Phase[]).includes(phase) && (
          <section className="as-panel" style={{ marginTop: 12 }}>
            <div className="as-panel-h"><strong>人工闸门 → 受控执行</strong></div>
            <div className="ii-gate">
              <div className="ii-gate-action">{scenario.gateAction}</div>
              {(phase === 'planned' || phase === 'awaiting') ? (
                <div className="ii-actions">
                  <button type="button" className="as-btn primary" onClick={() => setPhase('executed')}>批准并受控执行</button>
                  <button type="button" className="as-btn danger" onClick={() => setPhase('rejected')}>拒绝</button>
                </div>
              ) : phase === 'executed' ? (
                <div className="ii-verdict ok">
                  已批准 · ApplicationService（Tool Contract）→ Outbox
                  <div className="ii-tools">{scenario.tools.map((t) => <span key={t} className="mono">{t}</span>)}</div>
                </div>
              ) : (
                <div className="as-note" style={{ color: 'var(--as-red)' }}>已拒绝：闸门后步骤不执行，全程零副作用。</div>
              )}
            </div>
          </section>
        )}
        <section className="as-panel cai-real" style={{ marginTop: 12 }}>
          <div className="as-panel-h">
            <strong>真实 AI 回答</strong>
            <span className="cai-real-badge">后端模型链路 · 非演示</span>
          </div>
          {answerPhase === 'idle' && (
            <p className="cai-real-hint">
              提交目标后经网关调用真实 LLM 网关；系统提示词与模型档位由服务端决定。
            </p>
          )}
          {answerPhase === 'asking' && (
            <div className="cai-real-loading" role="status" aria-live="polite">
              <span className="cai-spinner" aria-hidden="true" />
              <span>正在生成真实回答…</span>
              <button type="button" className="as-btn danger" onClick={resetAnswer}>
                取消
              </button>
            </div>
          )}
          {answerPhase === 'done' && answer && (
            <>
              <div className="cai-answer-text">{answer.answer}</div>
              <dl className="cai-meta">
                <div><dt>模型</dt><dd className="mono">{answer.model}</dd></div>
                <div><dt>traceId</dt><dd className="mono">{answer.traceId}</dd></div>
                <div><dt>请求凭据</dt><dd className="mono">{answer.requestId ?? '未提供'}</dd></div>
                <div><dt>结束原因</dt><dd className="mono">{answer.finishReason ?? '—'}</dd></div>
                <div><dt>响应耗时</dt><dd className="mono">{elapsedMs} ms</dd></div>
              </dl>
            </>
          )}
          {answerPhase === 'error' && answerError && (
            <div className="cai-real-error" role="alert">
              <strong>{answerError.code}</strong>
              <span>{answerError.message}</span>
              <button type="button" className="as-btn" onClick={() => void runCopilot(text.trim())}>
                重试
              </button>
            </div>
          )}
        </section>
      </Drawer>
    </>
  );
}
