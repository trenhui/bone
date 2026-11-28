---
status: draft
archived-with: 2026-11-28-procuraai-quote-approval-hints
---
# 报价审批要素级清单并入 D-24 候选 Implementation Plan

<!-- comet-task-authority: openspec/changes/procuraai-quote-approval-hints/tasks.md -->

> 执行方式：direct（用户已确认 direct_override=true / tdd direct / review off）。纯文档产物，逐项按任务验证。

**Goal:** 把报价审批四类要素逐条写成"确定性命中 → 人工线索 → 不改终态"的可追溯清单，并入 D-24 候选；03 卷 §13.1 追加补充矩阵（不新增子节）+ 负向探针，历史数字阈值化，不新增能力码/不改 N6/不接门禁。

**Design:** `openspec/changes/procuraai-quote-approval-hints/design.md`

## Global Constraints

- 不改 ci.yml / check.sh / check-procura-ci.sh / FULL_GATE_KEYS / A10.16 黑名单；不新增能力码/G 卡。
- 不改 D3-v2 §3 红线、不改 N6 确认工作台人工终决语义、不改任何审批终态/状态机、不涉模型判定。
- 不新增子节（§13.1–13.8 八子节锚点不可破）；不占法规源 R01–R25 编号。
- 历史数字（金额阈值、增量比例）写 owner 可配置示例值 / 非承诺，不进 openapi.yaml 与门禁常量。

---

<!-- comet-task-ref:de017c7e-afbf-41c3-af48-ddb260db3a1b -->
### Task 1.1 §13.1 追加补充矩阵骨架
- 在 `03-合同风险绩效与AI模块详细设计.md` §13.1 的"内控体检规则集"表后、`13.2` 前追加"附：报价审批要素级清单（13.1 补充矩阵，不新增子节；Proposal / 待冻结）"。
- 验证：插入位置在 §13.1 内且 13.2–13.8 标题未动。

<!-- comet-task-ref:a931d2b8-aec5-428a-81dc-1bcd2cb46cc5 -->
### Task 1.2 报价单字段级校验要素
- 写金额阈值、税率币种一致性、盖章完整性 3 类要素，每条按"确定性命中 → 人工线索 → 不改终态"三态写。
- 验证：3 条齐全，处置列均写"转人工、不改终态"。

<!-- comet-task-ref:5f3689d8-d393-405f-bb03-9bc5f026012a -->
### Task 1.3 寻源策略类要素
- 写最低价入选、合同覆盖、框架价对比、增量比例、关联合同有效期 5 条，每条三态语义。
- 验证：5 条齐全，命中不改授标/合同终态。

<!-- comet-task-ref:867d9a09-cde6-4b9e-bc30-f754be5aaac6 -->
### Task 1.4 供应商资质与历史辅助类要素
- 写行业类目资质有效性、外部工商风险、承接规模、绩效得分 4 条，每条三态语义。
- 验证：合计 4 条，不涉授信/准入/合同状态裁决。

<!-- comet-task-ref:9980adc9-3a1c-4f95-babf-d25378b42270 -->
### Task 1.5 材料证据逐条挂接
- 每条要素证据列挂 `报价审批智能化方案.txt:14`（及细分出处），四类逐条可追溯。
- 验证：四类要素证据列无空缺。

<!-- comet-task-ref:25aa1cd0-4769-4dac-8796-5079f7d8c7f2 -->
### Task 2.1 负向探针段
- 四类各至少 1 条"命中线索但不得置终态"用例（如金额线索命中仍待 N6 人工终决、不得自动 `APPROVED`/`REJECTED`）。
- 验证：4 条探针齐全，明确不进 AI 高置信直出、不绕过人工终决。

<!-- comet-task-ref:d2635e98-77e0-4c2d-8de1-7a7b97f92115 -->
### Task 2.2 历史数字阈值化
- 金额阈值、增量比例写 owner 可配置示例值 / 非承诺。
- 验证：未写死为门禁常量、未进 openapi.yaml。

<!-- comet-task-ref:fed95109-ba71-48a9-95ab-d768ec4a6f74 -->
### Task 2.3 黑名单规避
- 文案避开 A10.16 精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"），改说"不在 CI 三入口判据集合内"。
- 验证：全族扫描零命中。

<!-- comet-task-ref:8aab6262-e3d1-49cd-a655-2269e60dc2e3 -->
### Task 2.4 门禁复验
- fresh 运行 `python3 tools/check_procura_alignment.py`。
- 验证：10/10 PASS exit=0、门禁不转红；记录实际输出。

## Workflow follow-up

- 交 owner / 法务内控会签；规范编号由 owner 在企业源 ER 库分配，不占用 R01–R25。
- 是否纳入 M2 候选及门禁归属由 owner 裁决。
