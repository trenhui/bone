---
archived-with: 2026-11-28-procuraai-pa03-acl-evidence
status: final
---
# PA-03 ACL 与 Clean Core 论证材料附件 Implementation Plan

<!-- comet-task-authority: openspec/changes/procuraai-pa03-acl-evidence/tasks.md -->

> 执行方式：direct（用户已确认 direct_override=true / tdd direct / review off）。纯文档提案态产物，逐项按任务验证。

**Goal:** 新增提案态论证材料附件，把「与下游边界不清、做了很多适配下游逻辑」写成 PA-03 ACL / Clean Core 反面佐证；与 `总体 §11:446` / `:194` 互引不改真源；显式声明不新增架构决策、不改变现有边界。

**Design:** `openspec/changes/procuraai-pa03-acl-evidence/design.md`

## Global Constraints

- 不改 PA-03 ACL 真源与 `Accepted` 状态、不改 `总体 §11` ADR 表与 `:194` 依赖纪律段。
- 不新增 ADR / 能力码 / G 卡；不碰 FULL_GATE_KEYS / A10.16 黑名单精确串；不新增 `outputs/procuraAI-*.md`。
- 不改变现有边界；不改 D3-v2 §3 红线与 §1.1 四维可见性矩阵。

---

<!-- comet-task-ref:91d25bb0-c06c-4366-99ea-2efa76da57cb -->
### Task 1.1 新建附件骨架与边界声明
- 新建 `doc/ai-product/procuraAI/PA03-ACL与CleanCore论证材料附件-下游边界不清反面佐证.md`，写边界声明与背景证据四处引用（报告 §3 #15、`产品大学培训…txt:15`、`总体 §11:446`、`:194`）。
- 验证：文件存在、引用准确。

<!-- comet-task-ref:a6c70edf-28fb-4f99-861d-c6fd3e16efb2 -->
### Task 1.2 材料证据与代价分析
- 引用「与下游边界不清、做了很多适配下游逻辑」，分析直连 / 内化下游逻辑的代价，与 PA-03 备选被否理由对齐；不臆造材料外系统名/字段。
- 验证：证据与代价分析齐全、无臆造。

<!-- comet-task-ref:057c2fac-c6dd-42b5-acc6-fe346add5037 -->
### Task 1.3 边界对照
- 写不直连 ERP / 不把下游逻辑内化到采购域；引用 `:446`（ACL + 事件、禁直连 ERP 表）与 `:194`（写经事件 + ACL、读经 `*QueryPort`）。
- 验证：不新增边界语义。

<!-- comet-task-ref:1807b40d-0285-4c60-8d8b-ac77c6c697a4 -->
### Task 1.4 与现有 ACL 互引
- 显式指向 `§11:446` PA-03 与 `:194` 依赖纪律，只引用不改真源。
- 验证：PA-03 状态未被改写。

<!-- comet-task-ref:ad628c07-d5e3-4ed6-b285-0abb91663885 -->
### Task 1.5 不新增决策声明与负向约束
- 写"仅作论证材料、不新增架构决策"；否定三种越界解读（允许直连 ERP / 内化下游逻辑 / 借佐证调整边界）。
- 验证：三种越界解读均被显式否定。

<!-- comet-task-ref:2b95eab8-cc88-4730-a4d5-0f185f2473b4 -->
### Task 1.6 边界与门禁段
- 不新增能力码 / G 卡、不接门禁、不改 D3-v2 §3 红线与 §1.1 矩阵。
- 验证：无越界声明。

<!-- comet-task-ref:b5d2cc2f-8b19-4c14-8abd-f5ab74ce67d3 -->
### Task 2.1 黑名单规避
- 文案避开 A10.16 精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"等）。
- 验证：全族扫描无命中。

<!-- comet-task-ref:a7ae9e1b-b972-4d6a-ac1a-02640c1abfd0 -->
### Task 2.2 真源保护
- 确认不改 `总体 §11` ADR 表 / `:194` 依赖纪律段 / 能力码与 G 卡集合。
- 验证：相关文件 git diff 为空。

<!-- comet-task-ref:910da5c3-3e6c-4c4d-a210-faa88917d6b1 -->
### Task 2.3 门禁复验
- 运行 `python3 tools/check_procura_alignment.py`。
- 验证：fresh 10/10 PASS、exit=0；记录实际输出。

## Workflow follow-up

- 交 owner 决定是否将本材料并入既有 ADR 证据章节；附件保持提案态。
