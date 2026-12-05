import { AGENT_MODES } from './agentStudioData';
import {
  DELEGATION_CHAIN,
  GUARD_LAYERS,
  R4_HARD_RULES,
  TOKEN_EXCHANGE,
} from './agentNativeData';
import AgentSubNav from './AgentSubNav';
import './agent-studio.css';
import './agent-native.css';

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
        <p className="as-sub">Agent 不提权 · 副作用必确认 · 全链可回放 · 委托授权链</p>
      </header>

      <AgentSubNav />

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

      {/* 委托授权链：Agent 权限不得大于委托用户，用户权限变更后旧授权失效 */}
      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>委托授权链</strong>
          <span className="as-pill purple">每次调用重新校验</span>
          <span className="as-grow" />
          <span className="as-note">User → Agent → DelegationContext → ApplicationService</span>
        </div>
        <div className="as-panel-b">
          <ol className="an-delegation">
            {DELEGATION_CHAIN.map((d) => (
              <li key={d.n}>
                <span className="an-deleg-n">{d.n}</span>
                <span className="an-deleg-body">
                  <b>{d.name}</b>
                  <span>{d.detail}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="as-note" style={{ marginTop: 8 }}>
            连接器真实地址与密钥由服务端管理，禁止 Agent 访问任意 URL / DB；R4 操作在授权上限处恒拒。
          </div>
        </div>
      </section>

      {/* O1/O2 · 四位置护栏：OpenAI defense in depth，把「分级」扩成纵深防御 */}
      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>护栏四位置分层</strong>
          <span className="as-pill info">defense in depth</span>
          <span className="as-grow" />
          <span className="as-note">OWASP LLM01 注入 / LLM05 输出处理 · 五态输出</span>
        </div>
        <div className="as-panel-b">
          <div className="ao-layers">
            {GUARD_LAYERS.map((layer) => (
              <div className={`ao-layer tone-${layer.tone}`} key={layer.guard}>
                <div className="ao-layer-head">
                  <span className="ao-layer-pos">{layer.position}</span>
                  <b className="mono">{layer.guard}</b>
                </div>
                <div className="ao-layer-checks">{layer.checks}</div>
                <div className="ao-layer-out">输出：{layer.outputs}</div>
              </div>
            ))}
          </div>
          <div className="as-note" style={{ marginTop: 8 }}>
            来自业界实践：不可信数据（合同正文 / RAG 检索结果）绝不直接驱动工具行为，只抽取结构化字段；
            结构化输出限制注入在节点间传导。真实检测在 gateway 前置过滤器实现，此处为契约演示。
          </div>
        </div>
      </section>

      {/* O4 · R4 四条硬约束：把「永不自动」精确为「永不无人工批准地自动」 */}
      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>R4 四条硬约束</strong>
          <span className="as-pill bad">永不无人工批准地自动</span>
        </div>
        <div className="as-panel-b">
          <ol className="ao-r4-rules">
            {R4_HARD_RULES.map((rule) => (
              <li key={rule.id}>
                <span className="ao-r4-id mono">{rule.id}</span>
                <span className="ao-r4-body">
                  <b>{rule.rule}</b>
                  <span>{rule.detail}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* O5 · 委托 token exchange：让「Agent 不提权」成为可验证的密码学事实 */}
      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>委托 token exchange</strong>
          <span className="as-pill purple">需 bone-iam 实现</span>
        </div>
        <div className="as-panel-b">
          <ol className="ao-exchange">
            {TOKEN_EXCHANGE.map((t) => (
              <li key={t.step}>
                <span className="ao-ex-step mono">{t.step}</span>
                <span className="ao-ex-flow mono">{t.from} → {t.to}</span>
                <span className="ao-ex-note">{t.note}</span>
              </li>
            ))}
          </ol>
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
