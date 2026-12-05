import { useState } from 'react';
import AgentSubNav from './AgentSubNav';
import {
  EVAL_CRITERIA,
  EVIDENCE_ITEMS,
  EVAL_DISCLAIMER,
  EVAL_METRICS,
  VERSION_TRIPLE,
  type EvidenceItem,
} from './agentNativeData';
import './agent-studio.css';
import './agent-native.css';

/** 把命中片段在原文里高亮：拆成前缀 / 命中 / 后缀三段，不用 innerHTML（避免 XSS） */
function highlightSnippet(ev: EvidenceItem): JSX.Element {
  const at = ev.snippet.indexOf(ev.highlight);
  if (at < 0) {
    return <>{ev.snippet}</>;
  }
  return (
    <>
      {ev.snippet.slice(0, at)}
      <mark className="an-mark">{ev.highlight}</mark>
      {ev.snippet.slice(at + ev.highlight.length)}
    </>
  );
}

/**
 * 证据链与评测可视化。
 * · 证据 ≠ 审计，分表：工具审计每次尝试一条，证据一次调用一条（ADR-0048）。
 * · 每条证据带原文偏移 + 版本三元组（规则 / 知识库 / 模型），可回答「依据是什么」。
 * · 评测指标标注合成样本，不冒充真实盲标基线。
 */
export default function EvidencePage(): JSX.Element {
  const [selected, setSelected] = useState<string | null>(EVIDENCE_ITEMS[0].id);
  const active = EVIDENCE_ITEMS.find((e) => e.id === selected) ?? EVIDENCE_ITEMS[0];

  return (
    <div className="agent-studio">
      <header className="as-head">
        <div className="as-crumb">Agent 协作台 / 证据与评测</div>
        <h1 className="as-title">
          证据链与评测
          <span className="as-demo-tag">演示数据 · 指标为合成样本</span>
        </h1>
        <p className="as-sub">
          原文定位 + 偏移 · 置信度 · 版本三元组（规则 / 知识库 / 模型）· 评测闭环
        </p>
      </header>

      <AgentSubNav />

      <section className="as-panel">
        <div className="as-panel-h">
          <strong>评测看板</strong>
          <span className="as-pill amber">90 天验收指标</span>
          <span className="as-grow" />
          <span className="as-note">高风险条款召回率 / 证据定位准确率 / 可追溯率 / 越权执行</span>
        </div>
        <div className="as-panel-b">
          <div className="an-metrics">
            {EVAL_METRICS.map((m) => (
              <div className={`an-metric${m.pass ? ' pass' : ' fail'}`} key={m.key}>
                <div className="an-metric-name">{m.name}</div>
                <div className="an-metric-nums">
                  <span className="an-metric-current">{m.current}</span>
                  <span className="an-metric-target">目标 {m.target}</span>
                </div>
                <div className="an-metric-bar">
                  <span style={{ width: m.pass ? '100%' : '60%' }} />
                </div>
                <div className="an-metric-sample">{m.sample}</div>
              </div>
            ))}
          </div>
          <div className="an-disclaimer" role="note">
            <b>基线诚实声明：</b>
            {EVAL_DISCLAIMER}
          </div>
        </div>
      </section>

      {/* O7 · 评测口径：让 ≥95% 可被验证（分母/判定/数据来源/标注一致性） */}
      <section className="as-panel" style={{ marginTop: 12 }}>
        <div className="as-panel-h">
          <strong>评测口径定义</strong>
          <span className="as-pill info">可证伪</span>
          <span className="as-grow" />
          <span className="as-note">没有口径的指标无法判定达标</span>
        </div>
        <div className="as-panel-b" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="as-table ao-criteria" style={{ cursor: 'default' }}>
            <thead>
              <tr>
                <th scope="col">指标</th>
                <th scope="col">分母</th>
                <th scope="col">判定规则</th>
                <th scope="col">数据来源 / 一致性</th>
              </tr>
            </thead>
            <tbody>
              {EVAL_CRITERIA.map((c) => (
                <tr key={c.key} style={{ cursor: 'default' }}>
                  <td><b>{EVAL_METRICS.find((m) => m.key === c.key)?.name ?? c.key}</b></td>
                  <td>{c.denominator}</td>
                  <td>{c.verdict}</td>
                  <td className="ao-criteria-src">{c.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="an-grid" style={{ marginTop: 12 }}>
        {/* ── 左：证据条目 ── */}
        <section className="as-panel">
          <div className="as-panel-h">
            <strong>证据条目</strong>
            <span className="as-pill info">{EVIDENCE_ITEMS.length} 条</span>
            <span className="as-grow" />
            <span className="as-note">证据 ≠ 审计，分表存储</span>
          </div>
          <div className="as-panel-b tight">
            {EVIDENCE_ITEMS.map((ev) => (
              <button
                type="button"
                key={ev.id}
                className={`an-evidence${selected === ev.id ? ' sel' : ''}`}
                onClick={() => setSelected(ev.id)}
                aria-pressed={selected === ev.id}
              >
                <div className="an-evidence-head">
                  <span className="as-pill purple">{ev.type}</span>
                  <span className="an-evidence-conf">置信度 {(ev.confidence * 100).toFixed(0)}%</span>
                </div>
                <div className="an-evidence-claim">{ev.claim}</div>
                <div className="an-evidence-ref mono">{ev.docRef}</div>
              </button>
            ))}
          </div>
        </section>

        {/* ── 右：证据详情 ── */}
        <section className="as-panel">
          <div className="as-panel-h">
            <strong>证据详情</strong>
            <span className="as-pill purple">原文定位 + 版本三元组</span>
          </div>
          <div className="as-panel-b">
            <div className="an-k">AI 结论</div>
            <div className="an-v">{active.claim}</div>

            <div className="an-k" style={{ marginTop: 12 }}>原文片段（高亮命中）</div>
            <blockquote className="an-quote">
              {highlightSnippet(active)}
              <footer className="mono">
                {active.docRef} · chars [{active.charStart}, {active.charEnd}]
              </footer>
            </blockquote>

            <div className="an-k" style={{ marginTop: 12 }}>版本三元组</div>
            <div className="an-versions">
              {VERSION_TRIPLE.map((v) => (
                <div className="an-version" key={v.key}>
                  <span className="an-version-k">{v.label}</span>
                  <span className="an-version-v mono">{v.value}</span>
                  <span className="an-version-note">{v.note}</span>
                </div>
              ))}
            </div>

            <div className="an-k" style={{ marginTop: 12 }}>置信度</div>
            <div className="an-conf-row">
              <div className="an-conf-bar"><span style={{ width: `${active.confidence * 100}%` }} /></div>
              <span className="mono">{active.confidence.toFixed(2)}</span>
            </div>
            <div className="as-note" style={{ marginTop: 10 }}>
              置信度仅用于排序与提示，不作为自动放行的依据；R3/R4 写操作始终保留人工闸门。
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
