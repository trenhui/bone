---
status: draft
archived-with: 2026-11-28-procuraai-delivery-playbook
---
# 交付 Playbook 附件 Implementation Plan

<!-- comet-task-authority: openspec/changes/procuraai-delivery-playbook/tasks.md -->

> 执行方式：direct（用户已确认 direct_override=true / tdd direct / review off）。纯文档产物，逐项按任务验证。

**Goal:** 把服务三档、三条覆盖率曲线、双周滚动 + 单需求责任人字段写成交付 playbook 附件并完成登记；不改 WBS 数值、百分比留 owner、不写死阈值、不进门禁。

**Design:** `openspec/changes/procuraai-delivery-playbook/design.md`

## Global Constraints

- 不改 WBS 数值（真源 `采购总体架构方案.md §12`；`采购AI-项目计划与排期.md` 为受限引用 POC 参考）。
- 覆盖率百分比写 owner 可配置示例值 / 非承诺，不进 openapi.yaml / 门禁常量 / 对外 SLA。
- 不改 D-23 `Proposed` 状态 / 契约 / DDL / openapi.yaml、不新增能力码 / G 卡、不接门禁。
- 新增根目录独立附件，不改硬编码真源集合，规避 A1/A7 锚点风险；文案避开 A10.16 黑名单精确串，fresh 门禁须 10/10 PASS exit=0。

---

<!-- comet-task-ref:59a079a2-3859-4079-b8fd-37e6e3b5ee45 -->
### Task 1.1 新增附件骨架
- 新建 `doc/ai-product/procuraAI/交付Playbook附件-服务分层覆盖率曲线与双周滚动.md`，头部声明"交付 playbook 附件 / 不改 WBS / 不写死百分比 / 不接门禁 / 不改契约"，引用 D-23 `:68` 与 `:47`、`:17`。
- 验证：文件存在、声明齐全。

<!-- comet-task-ref:325510a1-ac84-4a11-96a9-aad695f8e4b7 -->
### Task 1.2 服务三档
- 写核心 / 可选 / 拓展逐档交付边界与 owner 裁决项（`采购中台构想v3.0.txt:47`）。
- 验证：三档齐全、不写价格与具体服务清单。

<!-- comet-task-ref:8e725d4f-510a-47c5-9811-0e99f23cb888 -->
### Task 1.3 三条覆盖率曲线
- 服务化 / 产品化 / 集成力（`采购中台构想v3.0.txt:17`）为 owner 可配置示例值 / 非承诺。
- 验证：未写死百分比、未进 openapi.yaml / 门禁常量 / SLA。

<!-- comet-task-ref:7905de2d-dd8d-48e2-ade6-8ed73f140856 -->
### Task 1.4 双周滚动节奏
- 双周进度表并周报（`FY2020数字化项目计划(v2.0).txt:8`）、双周报 / 月会 / sponsor 机制（`蚂蚁—集团共建采购中台项目kickoff.txt:26`）。
- 验证：证据可回溯、未声称已落地。

<!-- comet-task-ref:2fd60d2b-e272-4dcf-8930-9ea9ea512b5e -->
### Task 2.1 单需求责任人字段
- 字段清单 SN / 需求描述 / 状态 / 备注 / 责任人 / 优先级 / 时间 + 双边角色责任人矩阵（`盒马采购平台二期项目-20190516(1).txt:8,14`）。
- 验证：字段完整、未臆造新字段、未引用人名 / 工期为承诺。

<!-- comet-task-ref:cb4b763a-706f-4c6e-b3ce-9ec5456a9c0b -->
### Task 2.2 附件登记
- 登记信息（用途 / 证据 / 与 WBS 关系 / owner 待决项）；WBS 真源为 `采购总体架构方案.md §12`，`采购AI-项目计划与排期.md` 为受限引用 POC 参考。
- 验证：WBS 数值未改、登记完整。

<!-- comet-task-ref:73c156e1-c4c3-4fbf-8db4-b388be103baf -->
### Task 2.3 黑名单规避
- 文案避开 A10.16 黑名单精确串，用"不在 CI 三入口判据集合内"表述。
- 验证：新增文件扫描零命中。

<!-- comet-task-ref:920b8b44-7c2b-4d5b-8865-f77ef5ab231b -->
### Task 2.4 门禁复验
- fresh 运行 `python3 tools/check_procura_alignment.py`，验证 10/10 PASS exit=0。
- 验证：记录实际输出、门禁不转红。
