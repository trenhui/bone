# Tasks

## 1. F1⑤ 字段级关联清单附件
- [x] 1.1 在 `doc/ai-product/procuraAI/` 新增 `采购大脑字段级关联清单-F1⑤附件.md`，头部声明"字段级清单 / 不改 DDL / 不改 openapi.yaml / 不接门禁"，引用 F1⑤ 蓝图 `:113` 与材料 `产品大学培训…txt:107`；验证文件存在且声明齐全。 <!-- comet-task:2a7277fd-0be5-4bfb-af8f-1cb837ed6a5b -->
- [x] 1.2 以 PO 为中心写字段级关联清单，覆盖组织 / 采购员 / 供应商 / 价格 / 类目 / 科目 / 项目 / 合同 8 个维度，每条含关联键、来源字段、查询路径、证据出处；验证八维齐全且每条可关联可查询（非仅四类资产名单）。 <!-- comet-task:3d679484-355c-4a66-8eda-94452c43e14e -->
- [x] 1.3 与 `04 卷 §5.3` 价格链对齐：引用 Quotation → PriceCondition → 标准成本 → PO 价快照 → 发票价，逐字段对齐 `vendor_id / item_id / org_id / valid_from / version / price_snapshot_ref / computed_hash / baseline_type / fiscal_period`（领域 §5.3、04 卷 `:105,320`）；验证字段引用与真源一致。 <!-- comet-task:5a125d93-3621-46f2-aa83-20d1d28758ca -->
- [x] 1.4 与 `01 卷` `vendor_profile` 字段对齐：`t_proc_vendor` / `t_proc_supplier` 字段，并声明 `vendor_profile` 是信用画像表不是 Vendor 主档（01 卷 `:84-100`）；验证字段引用与真源一致。 <!-- comet-task:cb1f9a25-28c6-40b8-9999-fa107168302e -->
- [x] 1.5 材料独有维度（需求方 / 部门 / 业务线 / 供应商绩效）标为"材料证据，落地需 owner 定义字段映射"，不臆造 DDL 字段；验证未新增契约字段。 <!-- comet-task:12619109-6cdb-4dba-b905-3c3ae0761ccd -->

## 2. 结构化率口径与门禁复验
- [x] 2.1 写结构化率口径：分子（可关联可查询的关键字段数）/ 分母（该维度应结构化字段总数）、统计边界与字段清单版本由 owner 冻结；验证口径明确。 <!-- comet-task:f4e1dfc6-812c-4b9c-8cc0-9aedb674cfdd -->
- [x] 2.2 阈值留空，标"owner 可配置示例值 / 非承诺"；验证未写死百分比、未进 openapi.yaml / 门禁常量 / 对外 SLA。 <!-- comet-task:6022eb23-18a6-4213-a4de-d89d565b99ad -->
- [x] 2.3 文案避开 A10.16 黑名单精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"）；验证全族扫描零命中。 <!-- comet-task:d35d6b43-f8ae-486e-9f26-d18b627ca345 -->
- [x] 2.4 fresh 运行 `python3 tools/check_procura_alignment.py`，验证 10/10 PASS exit=0、门禁不转红；记录实际输出。 <!-- comet-task:687a04ac-06aa-436c-b389-60e58cf10a7f -->

## Workflow follow-up

- 交 F1 数据 owner 冻结结构化率阈值与统计边界；材料独有维度的字段映射待 owner 裁决。
- 是否纳入 G1/G2/G3 评测输入由 owner 裁决；本 change 不接门禁。
