# Proposal：D-21 业务身份配置挂载方案选型 ADR 草案

## Why

`decisions/DECISION-REGISTER.md:66` 的 D-21 已登记"拟引入正交配置挂载维度 `business_identity_id`"作为 `Proposed`，验收要求"隔离/共享两态解析有单测、缺失时 fail-closed 且不改变可见性"（`采购总体架构方案.md:418`）。但历史材料 `UC_007_组织业务身份配置 · 语雀.txt:189,102,126` 在对比两方案后**明确否决了"新建业务身份 ID"**，结论是复用组织树（共享组织 ID）。若不先裁决 ID 语义就实现，等于把已否决方案换名复活。当前缺一份把三选一方案、历史证据、推荐与裁决栏写清楚的 ADR 草案，这是 D-21 从 `Proposed` 推进到可会签的前置。

本 change 只产出**决策草案**，不落任何代码/字段，不替 owner 拍板。

## What Changes

- 在 `doc/ai-product/procuraAI/decisions/` 新增一份 ADR 草案文件（`business-identity-mounting-adr-draft.md`），逐条论证 `business_identity_id` 的三种语义：
  - ① 外键引用 HR 组织节点 ID（等价 UC_007 方案一，**推荐**）；
  - ② 独立于组织的业务身份实体（等价方案二，须书面说明为何推翻历史结论）；
  - ③ 仅是配置项上的标签字段（无需新增维度，走 D3-v2 §1.1 码表）。
-写入 UC_007 历史裁决证据（否决新建 ID 的理由）与本报告 §4.1 的 push back 原文引用。
- 明确"只承配置不授权"约束：不改 `采购总体架构方案.md §9.1` 的 Frozen-Draft v0.1 四维可见性矩阵（`:405-412`），任何隔离/共享解析都不得放宽数据可见性。
- 给出按工号/角色解析身份的 API 草图（仅签名与语义，不含实现）。
- 提供 owner 裁决栏（三选一勾选 + 理由 + 会签占位），保持空白待裁决。
- 按 README 的 A1 登记要求，把新文件补入文档索引与资产登记清单。

**非目标（明确不做）**：不改可见性矩阵一个字符；不落 `business_identity_id` 字段/DDL；不写解析代码或单测；不新增能力码/G 卡；不接 CI 门禁；不替 owner 拍板；不改 D3-v2 §3 红线。

## Capabilities

### New Capabilities
- 无（本 change 为纯文档决策草案，不改变任何运行时行为）

### Modified Capabilities
- 无

> 依据 OpenSpec 规则：纯文档/决策产物无 spec 级行为变更，已在 `.openspec.yaml` 设置 `skip_specs: true`。

## Impact

- **文档族**：`doc/ai-product/procuraAI/decisions/` 新增 1 份 ADR 草案；`README.md`、`文档资产登记与真源裁决.md` 各补 1 行登记。
- **真源契约**：不修改。D-21 状态保持 `Proposed`，仅在草案中给出裁决建议与前置条件。
- **代码/DDL/门禁**：零改动。
