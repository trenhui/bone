import { useState } from 'react';
import { Drawer } from 'antd';
import { AGENT_TOOLS, type AgentTool } from './agentStudioData';
import { GOVERNANCE_FIELDS, RISK_GUARDS, RISK_TIERS } from './agentNativeData';
import AgentSubNav from './AgentSubNav';
import './agent-studio.css';
import './agent-native.css';

function riskPill(risk: AgentTool['risk']): string {
  if (risk === '高') {
    return 'bad';
  }
  if (risk === '中') {
    return 'warn';
  }
  return 'ok';
}

/** 七要素契约：缺一项即不允许注册（强校验进 CI，不是文档建议） */
function sevenElements(tool: AgentTool): string {
  return JSON.stringify(
    {
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      permissionLevel: tool.permissionLevel,
      hitl: tool.hitl,
      auditBinding: tool.auditBinding,
      idempotencyKey: tool.idempotencyKey,
    },
    null,
    2,
  );
}

export default function ToolRegistryPage(): JSX.Element {
  const [active, setActive] = useState<AgentTool | null>(null);

  return (
    <div className="agent-studio">
      <header className="as-head">
        <div className="as-crumb">Agent 协作台 / 工具注册表</div>
        <h1 className="as-title">
          工具注册表
          <span className="as-demo-tag">演示数据 · 后端零实现</span>
        </h1>
        <p className="as-sub">Tool 七要素契约 · 缺一即 CI 失败 · R0–R4 风险分级 · 构造期降级拦截</p>
      </header>

      <AgentSubNav />

      <div className="as-callout">
        每个注册给 Agent 的 Tool 必须齐备七要素：名称、描述、输入 schema、权限级别、HITL 要求、
        审计绑定、幂等键。<b>写操作（L3）必须声明 HITL 与 prepare/commit</b>；七要素做成注册时的强校验，
        而不是文档里的建议——工具描述与权限声明一旦缺失，模型就可能在错误场景调用它，事后追责又找不到依据。
      </div>

      <section className="as-panel">
        <div className="as-panel-h">
          <strong>已注册工具</strong>
          <span className="as-pill info">{AGENT_TOOLS.length} 项</span>
          <span className="as-grow" />
          <span className="as-note">点击工具名查看七要素</span>
        </div>
        <div className="as-panel-b" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="as-table">
            <thead>
              <tr>
                <th>Tool</th>
                <th>描述 / 输入</th>
                <th>权限级别</th>
                <th>HITL</th>
                <th>审计绑定</th>
                <th>幂等键</th>
                <th>风险</th>
              </tr>
            </thead>
            <tbody>
              {AGENT_TOOLS.map((tool) => (
                // 行本身不绑 onClick：<tr> 不可聚焦，键盘用户会永远打不开抽屉（a11y 违规）。
                // 语义正确的做法是把主要操作放进行内的真实按钮。
                <tr key={tool.name}>
                  <td>
                    <button type="button" className="as-link-btn" onClick={() => setActive(tool)}>
                      {tool.name}
                    </button>
                    <div className="mono">{tool.app}</div>
                  </td>
                  <td>
                    {tool.description}
                    <div className="mono">{tool.inputSchema}</div>
                  </td>
                  <td>{tool.permissionLevel}</td>
                  <td>{tool.hitl}</td>
                  <td className="mono">{tool.auditBinding}</td>
                  <td className="mono">{tool.idempotencyKey}</td>
                  <td>
                    <span className={`as-pill ${riskPill(tool.risk)}`}>{tool.risk}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* R0–R4 风险分级：等级用 ordinal 比较，禁可配映射；R4 永不自动 */}
      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>R0–R4 风险分级</strong>
          <span className="as-pill bad">R4 永不自动</span>
          <span className="as-grow" />
          <span className="as-note">等级顺序固定，禁止配置成「把付款配成 R0」</span>
        </div>
        <div className="as-panel-b">
          <div className="an-tiers">
            {RISK_TIERS.map((t) => (
              <div className={`an-tier tone-${t.tone}`} key={t.level}>
                <div className="an-tier-head">
                  <span className="an-tier-level">{t.level}</span>
                  <b>{t.name}</b>
                  <span className={`as-pill ${t.auto ? 'ok' : 'warn'}`}>
                    {t.auto ? '可自动' : '需人工'}
                  </span>
                </div>
                <div className="an-tier-ex">{t.examples}</div>
                <div className="an-tier-strategy">{t.strategy}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 构造期降级拦截：把「永不自动」从 review 纪律变成编译期事实 */}
      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>构造期降级拦截</strong>
          <span className="as-pill info">注册即校验</span>
          <span className="as-grow" />
          <span className="as-note">只看工具名最后一段动词，不受前缀影响</span>
        </div>
        <div className="as-panel-b" style={{ padding: 0, overflowX: 'auto' }}>
          <div className="an-guard-rules" role="list">
            {RISK_GUARDS.map((g) => (
              <div className="an-guard-rule" role="listitem" key={g.rule}>
                <div className="an-guard-rule-name mono">{g.rule}</div>
                <div className="an-guard-rule-actions mono">{g.actions}</div>
                <div className="an-guard-rule-effect">{g.effect}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Drawer
        title={active ? `${active.name} · 七要素契约` : '七要素契约'}
        placement="right"
        width={520}
        open={active !== null}
        onClose={() => setActive(null)}
        destroyOnClose
      >
        {active && (
          <>
            <div className="as-note" style={{ marginBottom: 10 }}>
              {active.permissionLevel} · 风险 {active.risk} · 归属 {active.app}
            </div>
            <pre className="as-code">{sevenElements(active)}</pre>
            <div className="as-note" style={{ marginTop: 10 }}>
              CI 校验：缺任一要素即失败；L3 写操作必须 HITL + prepare/commit，否则禁止注册。
            </div>
            {/* O3 · 生产治理五项：方案原只说「再补」，此处定义为必填 Schema（演示） */}
            <div className="ao-gov-title" style={{ marginTop: 16 }}>
              生产治理五项（O3 · 必填元数据）
            </div>
            <div className="ao-gov-fields">
              {GOVERNANCE_FIELDS.map((f) => (
                <div className="ao-gov-field" key={f.key}>
                  <div className="ao-gov-head">
                    <b className="mono">{f.key}</b>
                    <span>{f.label}</span>
                    {f.required && <span className="as-pill bad">必填</span>}
                  </div>
                  <div className="ao-gov-example mono">{f.example}</div>
                </div>
              ))}
            </div>
            <div className="as-note" style={{ marginTop: 10 }}>
              七要素统一为 name / version / inputSchema / outputSchema / riskLevel / idempotent / timeoutMs，
              加上以上五项治理字段；缺字段或 R4 声明 autoApprovable 时构造期抛异常。
            </div>
          </>
        )}
      </Drawer>
    </div>
  );
}
