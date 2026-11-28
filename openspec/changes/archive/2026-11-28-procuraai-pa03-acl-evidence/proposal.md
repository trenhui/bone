# Proposal：PA-03 ACL 与 Clean Core 论证材料附件（下游边界不清反面佐证）

## Why

报告 §3 第 15 项指出历史培训材料中的「与下游边界不清、做了很多适配下游逻辑」（`产品大学培训…txt:15`）可直接反证「直连 ERP / 把下游逻辑内化到采购域」的代价，支持 Clean Core 与 ACL，建议作为 ADR **论证材料**。当前 `采购总体架构方案.md §11:446` 的 PA-03 已 `Accepted`（跨系统经 ACL 适配器 + 事件、禁止直连 ERP 表），`:194` 已给出跨部署单元写经事件 + ACL、读经 `*QueryPort` 的依赖纪律，但散点材料中的反面佐证尚未成文，不便于 owner 在 ADR 评审时引用。

本 change 只产出**提案态论证材料附件**，不改 PA-03 ACL 真源、不新增架构决策、不改变现有边界。

## What Changes

- 在 `doc/ai-product/procuraAI/` 新增一份论证材料附件（提案态），引用 `产品大学培训…txt:15` 的「与下游边界不清、做了很多适配下游逻辑」作为反面佐证。
- 明确「不直连 ERP / 不把下游逻辑内化到采购域」的边界，与 `采购总体架构方案.md §11:446`（PA-03 ACL `Accepted`）及 `:194`（跨部署单元写经事件 + ACL、读经 `*QueryPort`）显式互引，**不改其真源**。
- **显式声明仅作论证材料、不新增架构决策**：不新设 ADR、不改 PA-03 状态、不新增能力码 / G 卡、不接门禁。

**非目标（明确不做）**：不改 PA-03 ACL 真源；不新增能力码 / G 卡；不接门禁；不改变现有边界；不改 D3-v2 §3 红线与 §1.1 矩阵。

## Capabilities

### New Capabilities
- 无（本 change 为纯文档论证材料，不改变任何运行时行为）

### Modified Capabilities
- 无

> 依据 OpenSpec 规则：纯文档/论证产物无 spec 级行为变更，已在 `.openspec.yaml` 设置 `skip_specs: true`。

## Impact

- **文档族**：`doc/ai-product/procuraAI/` 新增 1 份提案态论证材料附件；不改 `采购总体架构方案.md` PA-03 行与 §4 依赖纪律段。
- **真源契约**：不修改；PA-03 保持 `Accepted`，无新决策。
- **代码/DDL/门禁**：零改动；fresh `python3 tools/check_procura_alignment.py` 10/10 PASS（exit=0）为交付前实证。
