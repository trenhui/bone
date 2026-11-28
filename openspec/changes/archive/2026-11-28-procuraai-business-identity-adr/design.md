---
comet_change: procuraai-business-identity-adr
role: technical-design
canonical_spec: openspec
archived-with: 2026-11-28-procuraai-business-identity-adr
status: final
---

# Design：D-21 业务身份配置挂载方案选型 ADR 草案

## Context

见 `proposal.md#why`。约束如下，均来自源码实证：

- `decisions/DECISION-REGISTER.md:66`：D-21 = `Proposed`，验收 = 两态解析单测 + fail-closed 不改可见性 + ADR 通过 + RA-2 会签 + 矩阵版本 bump。
- `采购总体架构方案.md:405-412`：Frozen-Draft v0.1 四维可见性矩阵，批准前不得变更任一隔离语义，四角色会签栏未签。
- `采购总体架构方案.md:418`：待决补充只承配置不授权；`business_identity` 缺失按租户级默认解析（fail-closed，不放宽可见性）。
- 历史证据 `UC_007_组织业务身份配置 · 语雀.txt:45,102,126,189,143-145,207-208`：对比后否决新建 ID 方案，选共享组织 ID（复用组织树、天然继承、无需新增字段）。
- 门禁实证：`tools/check_procura_alignment.py` 的 A10.27 只扫 `outputs/procuraAI-*.md`；A1 会拦"README 未登记文档族文件"；FULL_GATE_KEYS 锁死三入口判据集合。

## Goals / Non-Goals

**Goals:**
- 把三选一语义方案、历史证据、取舍理由、推荐结论写成 owner 可直接裁决的 ADR 草案。
- 把 D-21 的"只承配置不授权"边界固化进草案，防止实现期越权。
- 新增文档按 A1 登记，procuraAI 门禁保持绿。

**Non-Goals:**
- 不改可见性矩阵、不落字段/DDL、不写解析代码或单测。
- 不新增能力码/G 卡、不接门禁、不改 D3-v2 §3 红线。
- 不替 owner 拍板（裁决栏保持空白）。

## Decisions

**决策 1：ADR 草案放在 `decisions/`，不改既有 DECISION-REGISTER 行。**
- 理由：DECISION-REGISTER 是四态登记真源，D-21 状态保持 `Proposed` 直到 owner 裁决；新增独立草案文件承载论证细节，避免把未裁决内容写进登记表造成状态误读。
- 备选：直接改写 DECISION-REGISTER 的 D-21 行 → 放弃（会把 Proposed 的事实状态与建议混写）。

**决策 2：三选一并列论证，推荐①但不预填裁决。**
- ① 外键引用 HR 组织节点 ID：等价 UC_007 方案一，复用组织树继承、无需新字段、不引发大规模改造。推荐。
- ② 独立业务身份实体：等价 UC_007 方案二，历史已否决（无继承、体系不兼容、失效需手工订正），若采纳须书面推翻历史裁决。
- ③ 仅标签字段：无需新增挂载维度，走 D3-v2 §1.1 码表；但无法表达"继承/隔离两态"，不满足 D-21 验收语义。
- 裁决栏三选一勾选 + 理由 + 会签占位保持空白。

**决策 3：解析 API 草图只给签名与语义。**
- 形如 `resolveBusinessIdentity(tenantId, orgId, employeeNo, roleId) → identityRef | fail-closed`；明确"仅解析配置挂载点，不返回数据可见性范围"，避免与冻结矩阵职责重叠。

**决策 4：门禁合规走"新增文档 + A1 登记"。**
- 新增 ADR 草案文件后，在 `README.md` 文档索引与 `文档资产登记与真源裁决.md` 补登记行；不碰 A10.16 黑名单精确串、不碰 FULL_GATE_KEYS、不新增 `outputs/procuraAI-*.md`。

## Risks / Trade-offs

- **[风险] 草案措辞被误读为已裁决** → 每处推荐结论紧邻"草案/待 owner 裁决/未裁决前不得实现"标注，裁决栏留空。
- **[风险] 三选一之外 owner 提出第四方案** → 裁决栏留"其他（附说明）"选项，草案声明四方案外的裁决需重新走 ADR。
- **[风险] 新增登记行破坏 README 瘦身锚点** → 只追加索引行，不改版本行/六卷登记/旧族状态表/`gateEvidenceManifest` 单行等锚点。
- **[风险] 误触 A10.16 黑名单精确串** → 文案避开"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"，改说"不在 CI 三入口判据集合内"。

## Migration Plan

无代码迁移。落地顺序：新增草案 → 补 README/资产登记 → 运行 `python3 tools/check_procura_alignment.py` 确认门禁不转红 → 交 owner 裁决。

## Open Questions

无（裁决本身属 owner 决定，草案提供选项与推荐，不是本 change 需回答的技术开放项）。
