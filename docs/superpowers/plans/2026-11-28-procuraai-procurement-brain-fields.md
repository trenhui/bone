---
status: draft
archived-with: 2026-11-28-procuraai-procurement-brain-fields
---
# 采购大脑关联模型落成 F1⑤ 字段级清单附件 Implementation Plan

<!-- comet-task-authority: openspec/changes/procuraai-procurement-brain-fields/tasks.md -->

> 执行方式：direct（用户已确认 direct_override=true / tdd direct / review off）。纯文档产物，逐项按任务验证。

**Goal:** 以 PO 为中心把采购大脑关联模型写成 F1⑤ 字段级清单附件，覆盖八维且逐条可关联可查询；与 04 卷 §5.3 价格链、01 卷 `vendor_profile` 字段对齐；结构化率口径明确、阈值留 owner，不改 DDL/openapi/门禁。

**Design:** `openspec/changes/procuraai-procurement-brain-fields/design.md`

## Global Constraints

- 不改 DDL / openapi.yaml / 契约字段，不新增能力码/G 卡。
- 不写死结构化率阈值，不把历史数字写为承诺；不进门禁常量 / 对外 SLA。
- 不放 detailed-design/ 新增卷（避免误读为第 7 卷 LLD），放根目录独立附件。
- 文案避开 A10.16 黑名单精确串，fresh 门禁须 10/10 PASS exit=0。

---

<!-- comet-task-ref:2a7277fd-0be5-4bfb-af8f-1cb837ed6a5b -->
### Task 1.1 新增附件骨架
- 新建 `doc/ai-product/procuraAI/采购大脑字段级关联清单-F1⑤附件.md`，头部声明"字段级清单 / 不改 DDL / 不改 openapi.yaml / 不接门禁"，引用蓝图 `:113` 与 `产品大学培训…txt:107`。
- 验证：文件存在、声明齐全。

<!-- comet-task-ref:3d679484-355c-4a66-8eda-94452c43e14e -->
### Task 1.2 PO 中心八维字段级清单
- 覆盖组织 / 采购员 / 供应商 / 价格 / 类目 / 科目 / 项目 / 合同八维，每条含关联键、来源字段、查询路径、证据出处。
- 验证：八维齐全且每条可关联可查询，非仅四类资产名单。

<!-- comet-task-ref:5a125d93-3621-46f2-aa83-20d1d28758ca -->
### Task 1.3 对齐 04 卷 §5.3 价格链
- 引用 Quotation → PriceCondition → 标准成本 → PO 价快照 → 发票价，对齐 `vendor_id / item_id / org_id / valid_from / version / price_snapshot_ref / computed_hash / baseline_type / fiscal_period`。
- 验证：字段引用与领域 §5.3 / 04 卷 `:105,320` 一致。

<!-- comet-task-ref:cb1f9a25-28c6-40b8-9999-fa107168302e -->
### Task 1.4 对齐 01 卷 vendor_profile
- 对齐 `t_proc_vendor` / `t_proc_supplier` 字段，声明 `vendor_profile` 是信用画像表不是 Vendor 主档（01 卷 `:84-100`）。
- 验证：字段引用与真源一致，无臆造字段。

<!-- comet-task-ref:12619109-6cdb-4dba-b905-3c3ae0761ccd -->
### Task 1.5 材料独有维度标注
- 需求方 / 部门 / 业务线 / 供应商绩效标为"材料证据，落地需 owner 定义字段映射"。
- 验证：未新增 DDL / 契约字段。

<!-- comet-task-ref:f4e1dfc6-812c-4b9c-8cc0-9aedb674cfdd -->
### Task 2.1 结构化率口径
- 写分子（可关联可查询关键字段数）/ 分母（该维度应结构化字段总数）、统计边界与字段清单版本由 owner 冻结。
- 验证：口径明确、不引用不存在的字段。

<!-- comet-task-ref:6022eb23-18a6-4213-a4de-d89d565b99ad -->
### Task 2.2 阈值留空
- 阈值写"owner 可配置示例值（留空）/ 非承诺"。
- 验证：未写死百分比、未进 openapi.yaml / 门禁常量 / 对外 SLA。

<!-- comet-task-ref:d35d6b43-f8ae-486e-9f26-d18b627ca345 -->
### Task 2.3 黑名单规避
- 避开 A10.16 精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"）。
- 验证：全族扫描零命中。

<!-- comet-task-ref:687a04ac-06aa-436c-b389-60e58cf10a7f -->
### Task 2.4 门禁复验
- fresh 运行 `python3 tools/check_procura_alignment.py`。
- 验证：10/10 PASS exit=0、门禁不转红，记录实际输出。

## Workflow follow-up

- 交 F1 数据 owner 冻结阈值与统计边界；材料独有维度字段映射待 owner 裁决。
- 是否纳入 G1/G2/G3 评测输入由 owner 裁决。
