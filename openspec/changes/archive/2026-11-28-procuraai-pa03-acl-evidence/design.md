---
comet_change: procuraai-pa03-acl-evidence
role: technical-design
canonical_spec: openspec
archived-with: 2026-11-28-procuraai-pa03-acl-evidence
status: final
---

# Design：PA-03 ACL 与 Clean Core 论证材料附件

## Context

见 `proposal.md#why`。约束如下，均来自源码/材料实证：

- `采购总体架构方案.md §11:446`：PA-03「跨系统经 ACL 适配器 + 事件，禁止直连 ERP 表」`Accepted`；备选「直连集成」被否；理由 Clean Core、边界清晰、可替换（SAP side-by-side 实践）。
- `采购总体架构方案.md:194`：跨部署单元写经领域事件 + ACL，读经按 CORE-05 自定义业务侧 `*QueryPort`（框架无该接口，能力基线 §1.4）；持久化唯一走 metadata-sdk（HC-006）；同一部署单元同一库走本地事务 + 应用服务编排，不强行引入 Outbox/MQ/Saga。
- 材料证据：报告 §3 第 15 项，源 `产品大学培训…txt:15`「与下游边界不清、做了很多适配下游逻辑」。
- 门禁实证：`tools/check_procura_alignment.py` A10.16 只拦硬编码陈旧表述；新增独立附件不在 `ALL_DOCS` 硬编码集合，不触发 A1/A10 登记要求（模板 change 已验证）。

## Goals / Non-Goals

**Goals:**
- 新增提案态论证材料附件，把「下游边界不清 / 适配下游逻辑」写成 PA-03 ACL 与 Clean Core 的反面佐证。
- 与 `总体 §11:446`、`:194` 显式互引，但只引用不改真源。
- 显式声明"仅作论证材料、不新增架构决策、不改变现有边界"。

**Non-Goals:**
- 不改 PA-03 ACL 真源与状态、不新增 ADR、不改变任何现有边界。
- 不新增能力码 / G 卡、不接门禁、不改 D3-v2 §3 红线与 §1.1 矩阵。

## Decisions

**决策 1：新增独立论证材料附件，不改 §11 ADR 表与 §4 依赖纪律段。**
- 理由：PA-03 是 `Accepted` 真源，论证材料是"佐证"不是"决策"；独立附件可让 owner 在评审中引用反面证据而不触碰真源锚点。
- 备选：在 §11 PA-03 行补"证据"列 → 放弃（改真源，且会把佐证与决策混写）。

**决策 2：论证结构按"材料证据 → 代价分析 → 边界对照 → 不新增决策声明"四段写。**
- 材料证据：`产品大学培训…txt:15` 原文语义（不臆造具体系统名或字段）。
- 代价分析：下游边界不清 → 采购域内化下游逻辑 → 直连 / 适配扩散 → 边界不可替换、Clean Core 失效（与 PA-03 备选"直连集成"被否的理由对齐）。
- 边界对照：写经事件 + ACL、读经 `*QueryPort`、禁止直连 ERP 表，全部引用 `:446` 与 `:194`，不新增语义。
- 不新增决策声明：仅佐证既有 PA-03，不新设 ADR、不改状态。

**决策 3：负向约束显式化。**
- 明确本附件不得被解读为"允许直连 ERP""允许把下游逻辑内化到采购域""可借佐证之名调整现有边界"；任何此类解读均属越界。

## Risks / Trade-offs

- **[风险] 论证材料被误读为新决策** → 标题、边界声明、结论三处标注"提案态 / 仅作论证材料 / 不新增架构决策"。
- **[风险] 被误用为放宽边界的依据** → §负向约束显式列出三种越界解读并否定。
- **[风险] 误触 A10.16 黑名单精确串** → 文案避开"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"，改说"不在 CI 三入口判据集合内"。

## Migration Plan

无代码迁移。落地顺序：新增提案态论证材料附件 → 核对与 `总体 §11:446` / `:194` 的引用一致性 → fresh 运行 `python3 tools/check_procura_alignment.py` 确认 10/10 PASS（exit=0）→ 交 owner 在 ADR 评审中按需引用。

## Open Questions

- 是否将该材料正式并入某份 ADR 的"证据"章节：属 owner 决定，附件提供可选佐证，不是本 change 需回答的技术开放项。
