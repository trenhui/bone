import { AGENT_MODES } from './agentStudioData';
import './agent-studio.css';

const TRUST_CHAIN = [
  {
    n: '01',
    t: '身份继承',
    d: '使用发起用户的 JWT（tenant / app / scopes），不共享 API Key，不提权',
  },
  {
    n: '02',
    t: '工具授权',
    d: 'Tool 权限级别 L1–L3；L3 写操作除工具授权外还需目标应用 scope',
  },
  {
    n: '03',
    t: '副作用闸门',
    d: 'prepare/commit 分离；HITL 确认写证据链；幂等键防重复提交',
  },
  {
    n: '04',
    t: '审计回放',
    d: 'AG-UI 事件 + 网关 X-Trace-Id 共用同一 correlationId，可按一个标识回放全链',
  },
];

const ANTI_PATTERNS = [
  ['把工具调用渲染成一段 JSON 文本', '用户无法判断风险，也无法在中途干预'],
  ['Agent 直接写业务库', '绕过应用权限与领域校验，无法追责'],
  ['只给「取消整次任务」一个按钮', '前序已完成的工作全部浪费，实际等于逼用户硬扛'],
  ['用同一个超级账号代所有用户执行', '权限被抹平，单点越权放大成平台事故'],
  ['把思维链直接展示给用户', '既不可读，也可能泄露内部提示与策略'],
  ['在委托模式下自动放行写操作', '等同于无人值守的批量变更，合规上不可接受'],
];

export default function GuardrailsPage(): JSX.Element {
  return (
    <div className="agent-studio">
      <header className="as-head">
        <div className="as-crumb">Agent 协作台 / 权限与护栏</div>
        <h1 className="as-title">权限与护栏</h1>
        <p className="as-sub">Agent 不提权 · 副作用必确认 · 全链可回放</p>
      </header>

      <section className="as-panel">
        <div className="as-panel-h">
          <strong>信任边界</strong>
          <span className="as-pill purple">四段链路 · 三层授权沿用 SaaS 应用</span>
        </div>
        <div className="as-panel-b">
          <div className="as-chain">
            {TRUST_CHAIN.map((step) => (
              <div className="as-chain-step ok" key={step.n}>
                <div className="as-chain-n">{step.n}</div>
                <div className="as-chain-t">{step.t}</div>
                <div className="as-chain-d">{step.d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>三种协作模式对照</strong>
          <span className="as-pill info">模式只改变「何时打断」</span>
        </div>
        <div className="as-panel-b" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="as-table" style={{ cursor: 'default' }}>
            <thead>
              <tr>
                <th>模式</th>
                <th>Agent 行为</th>
                <th>人的角色</th>
                <th>适用场景</th>
              </tr>
            </thead>
            <tbody>
              {AGENT_MODES.map((mode) => (
                <tr key={mode.id} style={{ cursor: 'default' }}>
                  <td>
                    <b>{mode.short}</b>
                  </td>
                  <td>{mode.behavior}</td>
                  <td>{mode.humanRole}</td>
                  <td>{mode.scenario}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="as-panel-b" style={{ paddingTop: 0 }}>
          <div className="as-note">
            不论哪种模式，<b>写操作始终保留人工闸门</b>；模式只改变「何时打断」，不改变「是否可打断」。
            委托模式不是取消闸门，而是把它变成异步审批——任务先在后台跑，跑到写操作时挂起并通知。
          </div>
        </div>
      </section>

      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>明确不做的反模式</strong>
          <span className="as-pill bad">设计边界</span>
        </div>
        <div className="as-panel-b" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="as-table" style={{ cursor: 'default' }}>
            <thead>
              <tr>
                <th style={{ width: '42%' }}>反模式</th>
                <th>为什么禁止</th>
              </tr>
            </thead>
            <tbody>
              {ANTI_PATTERNS.map(([bad, why]) => (
                <tr key={bad} style={{ cursor: 'default' }}>
                  <td>{bad}</td>
                  <td className="mono" style={{ fontFamily: 'inherit', fontSize: 12, color: 'var(--as-text2)' }}>
                    {why}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
