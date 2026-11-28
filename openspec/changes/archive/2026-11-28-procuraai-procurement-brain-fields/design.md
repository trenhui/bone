---
comet_change: procuraai-procurement-brain-fields
role: technical-design
canonical_spec: openspec
archived-with: 2026-11-28-procuraai-procurement-brain-fields
status: final
---

# Design：采购大脑关联模型落成 F1⑤ 字段级清单附件

## Context

见 `proposal.md#why`。证据与约束均来自源码实证：

- `采购AI原生能力蓝图.md:113`：F1⑤ 已有"结构化资产清单（报价行 / 合同条款 / 价格基线 / 供应商能力画像四类）"，但缺字段级关联；同行的完成判据是"结构化率 ≥ owner 阈值，不得以『已结构化』自述代替可查询字段级证据"。
- 材料 `产品大学培训…txt:107`：以 PO 为中心关联采购组织、采购员、商品、供应商、价格、类目、科目、公司、需求方、部门、业务线、项目、合同、金额、供应商绩效；支撑费用支出 / 流程效率分析与 Saving 预测、投入预测。
- 报告落点：`采购产品方案提炼与procuraAI完善建议-2026-11-28.md:125`（§3 第 6 项，P1/增量）、`:171`（§5 P1-1）。
- `采购领域架构设计方案.md:272-300`（领域 §5.3）：价格链 Quotation → PriceCondition → 标准成本 → PO 价快照 → 发票价；`PurchaseCost` 不变量 `(vendor_id, item_id, org_id, valid_from, version)` 唯一；`PriceSnapshot` PO 引用后不可变；PPV / Savings / 价格合规率经 `*QueryPort` 只投影。
- `detailed-design/04-…:105,320`：价格链与价值度量、条件技术访问序列首个命中；`:169` 错误码 `31401/31402/31403/31405`。
- `detailed-design/01-…:84-100`：`vendor_profile`（D3 §4.2）是信用画像表，不是 Vendor 主档；`t_proc_vendor` / `t_proc_supplier` 业务列与 INV 不变量。
- `开发基线与开发就绪清单.md:93`：C-2 价格情报与市场基准为 G3 输入，不新增独立卡片。
- 门禁实证：`tools/check_procura_alignment.py` 的 `DESIGN_DOCS` / `DOC_FILES` 是硬编码集合，新增独立附件文件不在 A1/A7 适用范围；A10.27 只管 `outputs/` 下的诊断报告；FULL_GATE_KEYS 锁死三入口判据集合。

## Goals / Non-Goals

**Goals:**
- 以 PO 为中心，把采购大脑关联模型写成字段级清单（组织 / 采购员 / 供应商 / 价格 / 类目 / 科目 / 项目 / 合同等维度），每条可关联可查询。
- 与 04 卷 §5.3 价格链、01 卷 `vendor_profile` 字段逐一对齐，不臆造字段。
- 给出结构化率口径（分子/分母/统计边界），阈值留 owner，标示例值非承诺。
- 新附件不触发门禁转红。

**Non-Goals:**
- 不改 DDL / openapi.yaml / 契约字段，不新增能力码/G 卡。
- 不写死结构化率阈值，不把历史数字写成承诺 SLA。
- 不接门禁、不改 D3-v2 §3 红线、不改 F1⑤ 四类资产名单本身。

## Decisions

**决策 1：附件放在 `doc/ai-product/procuraAI/` 根目录，作为独立文件。**
- 理由：门禁 `DESIGN_DOCS` / `DOC_FILES` / `EXTRA_DOCS` 都是硬编码集合，新增文件不在其内，A1/A7 不要求 12 节模板或 README 登记，规避锚点风险；与第 1 个 change 的"decisions/ 新增草案不触发登记"实证一致。
- 备选：并入 04 卷或蓝图正文 → 放弃（会改动真源文档版本头/锚点，增加转红风险）。

**决策 2：以 PO 为中心组织字段清单，每条给出关联键 + 来源字段 + 查询路径。**
- 8 个核心维度：组织（purchasing_org / legal_entity）、采购员（ buyer / role）、供应商（supplier_id / vendor_status）、价格（price_snapshot_ref / computed_hash / baseline_type）、类目（category）、科目（reconciliation_account）、项目（project）、合同（contract_no / 有效期）。
- 每条字段引用真源已有字段（领域 §5.3 / 04 卷 / 01 卷），材料独有维度（需求方/部门/业务线/供应商绩效）标为"材料证据，落地需 owner 定义字段映射"，不臆造 DDL 字段。
- 验收要求"字段清单可关联可查询，非仅四类资产名单"→ 查询路径列必须写明 `*QueryPort` / 索引 / 关联键。

**决策 3：结构化率口径写清楚、阈值留空。**
- 口径：分维度统计，`结构化率 = 可关联可查询的关键字段数 / 该维度应结构化字段总数`；统计边界、字段清单版本、数据来源由 owner 冻结。
- 阈值：`≥ owner 阈值（留空）`，并标"示例值 / 非承诺"；不写百分比数字、不进 openapi.yaml / 门禁常量 / 对外 SLA。
- 与材料纪律对齐：`产品大学培训…txt:13` "数据稀疏、结构化程度低时规则为主"，附件只描述字段可查询性，不声称模型已可训练。

**决策 4：文案避开 A10.16 黑名单精确串。**
- 用"不在 CI 三入口判据集合内"，不写"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"。

## Risks / Trade-offs

- **[风险] 附件被误读为已落库字段** → 附件头部声明"字段级清单 / 不改 DDL / 不改 openapi.yaml"，材料独有维度标"待 owner 定义映射"，不写成既有契约字段。
- **[风险] 结构化率被当成承诺指标** → 阈值留空、标示例值非承诺，明确"统计边界由 owner 冻结"。
- **[风险] 新增附件破坏 A1/A7 锚点** → 放根目录独立新文件，不进硬编码集合；fresh 门禁实证 10/10 PASS 后再交付。
- **[风险] 误触 A10.16 黑名单精确串** → 文案按决策 4 规避。

## Migration Plan

无代码迁移。落地顺序：新增附件 → 逐条对齐真源字段 → fresh 运行 `python3 tools/check_procura_alignment.py` 确认 10/10 PASS exit=0 → 交 F1 数据 owner 冻结口径与阈值。

## Open Questions

- 结构化率的具体阈值与统计边界由 owner 冻结，附件留空。
- 材料独有维度（需求方 / 部门 / 业务线 / 供应商绩效）是否纳入真源字段由 owner 裁决，附件只标证据与映射需求。
- 是否纳入 G1/G2/G3 评测输入由 owner 裁决；本 change 不接门禁。
