# Proposal：采购大脑关联模型落成 F1⑤ 字段级清单附件

## Why

`采购AI原生能力蓝图.md:113` 的 F1⑤ 目前只登记了"结构化资产清单（报价行 / 合同条款 / 价格基线 / 供应商能力画像四类）"，是**资产名单**而不是**字段级关联模型**；同一行已明确"结构化率 ≥ owner 阈值，不得以『已结构化』自述代替可查询字段级证据"。历史材料 `产品大学培训…txt:107` 给出以 PO 为中心的采购大脑关联模型（采购组织、采购员、商品、供应商、价格、类目、科目、公司、需求方、部门、业务线、项目、合同、金额、供应商绩效），可把四类资产从"有没有字段"推进到"字段可关联可查询"。

报告 §3 第 6 项（`采购产品方案提炼与procuraAI完善建议-2026-11-28.md:125`）把该模型列为 P1 增量；§5 P1-1（`:171`）要求"把采购大脑关联模型落成 F1⑤ 的字段级清单附件，与 `04 卷 §5.3` 价格链、`01 卷` `vendor_profile` 字段对齐，字段清单 + 结构化率口径（owner 阈值）"。当前缺一份逐字段、可查询、且与既有契约字段对齐的附件，F1⑤ 的结构化率无法用字段级证据表达。

本 change 只产**字段级清单附件**，不改 DDL / openapi.yaml、不写死阈值、不接门禁。

## What Changes

- 在 `doc/ai-product/procuraAI/` 新增一份 F1⑤ 附件文件（`采购大脑字段级关联清单-F1⑤附件.md`），以 **PO 为中心**逐条列出与组织 / 采购员 / 供应商 / 价格 / 类目 / 科目 / 项目 / 合同等维度的字段级关联清单，每条写明：关联键、来源字段、查询路径（可关联可查询）、证据出处（`产品大学培训…txt:107`）。
- 与 `04 卷 §5.3` 价格链字段对齐：Quotation → PriceCondition → 标准成本 → PO 价快照 → 发票价的链路上，逐字段引用 `vendor_id / item_id / org_id / valid_from / version / price_snapshot_ref / computed_hash / baseline_type / fiscal_period`（领域 §5.3 `采购领域架构设计方案.md:272-300`、04 卷 `detailed-design/04-…:105,320`）。
- 与 `01 卷` `vendor_profile` 字段对齐：`t_proc_vendor` 的 `supplier_id / legal_entity_id / company_code / payment_terms / payment_blocked / duplicate_invoice_check / vendor_status` 与 `t_proc_supplier` 的 `supplier_code / supplier_version / golden_hash`（01 卷 `detailed-design/01-…:84-100`），明确 `vendor_profile` 是信用画像表、不是 Vendor 主档。
- 补**结构化率口径**：分子 = 可关联可查询的关键字段数，分母 = 该维度应结构化字段总数（口径由 owner 冻结）；阈值留空由 owner 配置，标"示例值 / 非承诺"，不进 openapi.yaml / 门禁常量 / 对外 SLA。
- 声明该附件只做字段与查询路径描述，不改 DDL、不改 openapi.yaml、不新增能力码、不接门禁。

**非目标（明确不做）**：不改 DDL / openapi.yaml / 契约字段；不写死结构化率阈值；不接门禁；不新增能力码/G 卡；不改 D3-v2 §3 红线；不把历史数字写成承诺值。

## Capabilities

### New Capabilities
- 无（本 change 为纯文档字段清单附件，不改变任何运行时行为）

### Modified Capabilities
- 无

> 依据 OpenSpec 规则：纯文档产物无 spec 级行为变更，已在 `.openspec.yaml` 设置 `skip_specs: true`。

## Impact

- **文档族**：`doc/ai-product/procuraAI/` 新增 1 份字段级清单附件；不改 README 锚点（实测新增文件不触发 A1/A10 登记要求，规避锚点风险）。
- **真源契约**：不修改。F1⑤ 四类资产名单保持原状，附件作为字段级补充，不改 DDL / openapi.yaml。
- **代码/DDL/门禁**：零改动。结构化率阈值为 owner 可配置示例值，不进门禁常量。

## 关联

- 前置：`procuraai-quote-approval-hints`（已完成，本地提交 `89bbdabe`）——沿用其"纯文档 / 不接门禁 / 历史数字阈值化"纪律。
- 后续：`procuraai-tiering-config-rubric`、`procuraai-resilience-metrics` 依赖本 change。
