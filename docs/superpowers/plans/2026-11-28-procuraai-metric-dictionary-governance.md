---
archived-with: 2026-11-28-procuraai-metric-dictionary-governance
status: final
---
# 指标字典治理规则附件 Implementation Plan

<!-- comet-task-authority: openspec/changes/procuraai-metric-dictionary-governance/tasks.md -->

> 执行方式：direct（用户已确认 direct_override=true / tdd direct / review off）。纯文档提案态产物，逐项按任务验证。

**Goal:** 新增指标字典治理规则附件（提案态），写清字典真源 / 口径 owner / 变更流程；与 D3-v2 字段真源同构、与 S4 韧性附件互引不重复定义；所有基线留空待 owner 冻结，历史数值写 owner 示例值 / 非承诺。

**Design:** `openspec/changes/procuraai-metric-dictionary-governance/design.md`

## Global Constraints

- 不改 S4 指标字典真源、蓝图 `:127` S4 行、S4 韧性附件三项指标口径。
- 不新增能力码 / G 卡；不碰 FULL_GATE_KEYS / A10.16 黑名单精确串；不新增 `outputs/procuraAI-*.md`。
- 基线一律留空待 owner 冻结；历史数字一律 owner 可配置示例值 / 非承诺。
- 不改 D3-v2 §3 红线与 §1.1 四维可见性矩阵。

---

<!-- comet-task-ref:70342baf-7a35-4ce6-a7f2-a2d60248445b -->
### Task 1.1 新建附件骨架与边界声明
- 新建 `doc/ai-product/procuraAI/指标字典治理规则附件-口径Owner与字典真源.md`，写 frontmatter、边界声明、背景证据四处引用（蓝图 `:127`、S4 韧性附件、D3-v2 §1、报告 §3 #7 / `采购数字化规划2019.txt:1-2`）。
- 验证：文件存在、引用准确。

<!-- comet-task-ref:de2de4a6-acb8-44d3-a65d-11e8554a52ed -->
### Task 1.2 治理三要素总览
- 写字典真源 / 口径 owner / 变更流程三要素的定义与边界，提案态标注清晰。
- 验证：三要素齐全、无越界声明。

<!-- comet-task-ref:4d860ffd-9d87-4bef-b7b0-145ea3f82e1b -->
### Task 1.3 与 D3-v2 字段真源同构
- 写单一真源出口、适配层单向映射、禁止回头改上游、禁止多套报表私定义口径；引用 `采购AI-接口契约与数据字典-v2.md §1`。
- 验证：引用准确、同构关系明确。

<!-- comet-task-ref:9f2952ab-0c88-4c2b-9b42-065ed0afdccc -->
### Task 1.4 口径 owner 登记表
- 各指标类目 owner 字段留空待指派，与蓝图 `:127` 的角色分工并行不替代。
- 验证：无预填 owner、无替 owner 裁决。

<!-- comet-task-ref:59f57cf7-d610-4049-9d28-f24be36eb124 -->
### Task 1.5 变更流程
- 提案 → owner 冻结口径 → 基线留空 → Shadow 双跑实测 → 回填 → 周期复盘；每步标注待 owner 裁决、不自动生效。
- 验证：不接门禁、不自动生效。

<!-- comet-task-ref:af766a14-b6bd-4498-8ebe-68ad26631ba5 -->
### Task 1.6 与 S4 韧性附件互引
- 显式声明 0 断供 / 交付及时率 / 平均交付周期三项真源以韧性附件为准，本附件只纳入治理不重复定义。
- 验证：无复制计算口径表。

<!-- comet-task-ref:eaf105d5-9c79-4c3f-b436-f6abc5a2e5e7 -->
### Task 1.7 基线纪律与示例值
- 基线一律留空待 owner 冻结；历史数值写 owner 可配置示例值 / 非承诺。
- 验证：无具体基线数值。

<!-- comet-task-ref:93f36217-a970-4612-a3f3-afd555150f8c -->
### Task 2.1 黑名单规避
- 文案避开 A10.16 精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"等）。
- 验证：全族扫描无命中。

<!-- comet-task-ref:db281173-6e4a-4734-b4c6-0793e478727b -->
### Task 2.2 真源保护
- 确认不改蓝图 `:127` S4 行 / S4 韧性附件 / D3-v2 §3 红线与 §1.1 矩阵。
- 验证：相关文件 git diff 为空。

<!-- comet-task-ref:7d5d4be6-6e95-4ab2-bd14-8a6fe3bf322d -->
### Task 2.3 门禁复验
- 运行 `python3 tools/check_procura_alignment.py`。
- 验证：fresh 10/10 PASS、exit=0；记录实际输出。

## Workflow follow-up

- 交 owner 指派口径 owner、裁决字典真源主表是否采纳、冻结基线。
