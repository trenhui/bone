---
archived-with: 2026-11-28-procuraai-finance-decoupling-segregation
status: final
---
# D-24 候选扩展附件（业财解耦 + 职责分离）Implementation Plan

<!-- comet-task-authority: openspec/changes/procuraai-finance-decoupling-segregation/tasks.md -->

> 执行方式：direct（用户已确认 direct_override=true / tdd direct / review off）。纯文档提案态产物，逐项按任务验证。

**Goal:** 新增一份 D-24 候选扩展附件（提案态），把业财解耦 3 类痛点与职责分离 2 条按「确定性命中条件 → 人工线索 → 不改终态」写清，为 PA-04 提供反面实证但不改真源；金额阈值为 owner 示例值 / 非承诺。

**Design:** `openspec/changes/procuraai-finance-decoupling-segregation/design.md`

## Global Constraints

- 不改审批 / 授信 / 准入 / 合同 / 付款终态；不改 PA-04 真源与 `InvoiceMatched` 字段语义。
- 不新增能力码 / G 卡；不碰 FULL_GATE_KEYS / A10.16 黑名单精确串；不新增 `outputs/procuraAI-*.md`。
- 不占法规源 R01–R25；QH 风格锚点仅本附件有效；历史金额数字一律 owner 可配置示例值 / 非承诺。
- 不改 D3-v2 §3 红线与 §1.1 四维可见性矩阵；不改 03 卷 §13.1 LLD 真源与 DECISION-REGISTER D-24 状态。

---

<!-- comet-task-ref:936c59dd-051f-4a4e-b80f-10edeae99707 -->
### Task 1.1 新建附件骨架与边界声明
- 新建 `doc/ai-product/procuraAI/D24内控体检候选规则扩展附件-业财解耦与职责分离.md`，写 frontmatter、边界声明、背景证据四处引用（PA-04 §3.1:123-145、D-24 :69、03 卷:343-352、报告 §3 #12/#13）。
- 验证：文件存在，四处引用行号准确。

<!-- comet-task-ref:a7cb9277-fd9d-4de1-bf80-170feda55d99 -->
### Task 1.2 业财解耦候选 QH-FD-1～3
- 逐条写类目选错致账实不符 / 已审批仍选错 / 等待成本中心，每条含材料证据（`采购中台构想v3.0.txt:7-9`）、确定性命中条件、人工线索、不改终态声明，格式与 03 卷 §13.1 同构。
- 验证：三类齐全、五列完整、提案态标注清晰。

<!-- comet-task-ref:5cef19b8-d717-4ec8-aa19-4356a4af2239 -->
### Task 1.3 职责分离候选 QH-FD-4～5
- QH-FD-4：需求方≠采购员（确定性身份比对）；QH-FD-5：金额分级寻源，阈值写 owner 可配置示例值 / 非承诺，不落具体金额数字。
- 验证：无金额承诺、无准入/授信自动定性。

<!-- comet-task-ref:4ef61f62-1098-441c-b974-c45e8e7ff2f0 -->
### Task 1.4 PA-04 反面实证段
- 引用 `采购总体架构方案.md §3.1:123-145`，说明"采购域不裁决付款、Finance 权威"，历史痛点反向支持该边界；不改真源与 `InvoiceMatched` 字段语义。
- 验证：无新增付款裁决语义、无事件方向改写。

<!-- comet-task-ref:9dc08d01-0633-4c82-87f6-8b038107ee1c -->
### Task 1.5 负向探针 QH-FD-N1～N3
- 三条探针覆盖业财解耦命中 / 职责分离命中 / 金额阈值命中，断言命中只出线索、不置终态、不进 AI 高置信直出。
- 验证：三条探针均声明不改授信/准入/合同/审批/付款状态。

<!-- comet-task-ref:8630adff-d95f-47e0-af65-d6869dc20fa1 -->
### Task 1.6 编号与锚点纪律段
- 写不占 R01–R25、QH-FD 锚点仅本附件有效、历史数字为 owner 示例值、提案态待裁决。
- 验证：无越界声明、无规范编号自分配。

<!-- comet-task-ref:3efbb007-56b8-4e7e-ae86-bc6e2e3bc52f -->
### Task 2.1 黑名单规避
- 全族文案避开 A10.16 精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"等）。
- 验证：全族扫描无命中。

<!-- comet-task-ref:be235460-699a-4d01-a458-c47b7522b958 -->
### Task 2.2 真源保护
- 确认不改 DECISION-REGISTER.md / 03 卷 §13.1 / PA-04 真源 / D3-v2 §3 红线与 §1.1 矩阵。
- 验证：相关文件 git diff 为空。

<!-- comet-task-ref:ad749b92-5b58-4c8e-8be9-4f05b0ab2960 -->
### Task 2.3 门禁复验
- 运行 `python3 tools/check_procura_alignment.py`，对比 HEAD 基线。
- 验证：fresh 10/10 PASS、exit=0；记录实际输出。

## Workflow follow-up

- 交 owner 裁决 QH-FD-1～5 是否纳入 D-24 M2 候选并分配规范编号。
- 金额分级阈值由 owner 冻结后才可写入配置。
