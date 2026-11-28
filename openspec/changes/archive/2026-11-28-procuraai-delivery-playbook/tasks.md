# Tasks

## 1. 交付 Playbook 附件
- [x] 1.1 在 `doc/ai-product/procuraAI/` 新增 `交付Playbook附件-服务分层覆盖率曲线与双周滚动.md`，头部声明"交付 playbook 附件 / 不改 WBS / 不写死百分比 / 不接门禁 / 不改契约"，引用 D-23（DECISION-REGISTER.md:68）与服务分层 `:47`、覆盖率 `:17`；验证文件存在且声明齐全。 <!-- comet-task:59a079a2-3859-4079-b8fd-37e6e3b5ee45 -->
- [x] 1.2 写服务三档（核心 / 可选 / 拓展）逐档交付边界与 owner 裁决项，证据 `采购中台构想v3.0.txt:47`；验证三档齐全、不写价格与具体服务清单。 <!-- comet-task:325510a1-ac84-4a11-96a9-aad695f8e4b7 -->
- [x] 1.3 写三条覆盖率曲线（服务化 / 产品化 / 集成力，`采购中台构想v3.0.txt:17`）为 owner 可配置示例值 / 非承诺；验证未写死百分比、未进 openapi.yaml / 门禁常量 / 对外 SLA。 <!-- comet-task:8e725d4f-510a-47c5-9811-0e99f23cb888 -->
- [x] 1.4 写双周滚动节奏：双周进度表并周报（`FY2020数字化项目计划(v2.0).txt:8`）、双周报 / 月会 / sponsor 机制（`蚂蚁—集团共建采购中台项目kickoff.txt:26`）；验证证据可回溯、未声称已落地。 <!-- comet-task:7905de2d-dd8d-48e2-ade6-8ed73f140856 -->

## 2. 单需求责任人与附件登记
- [x] 2.1 写单需求责任人字段清单（SN / 需求描述 / 状态 / 备注 / 责任人 / 优先级 / 时间，证据 `盒马采购平台二期项目-20190516(1).txt:8,14`）+ 双边角色责任人矩阵；验证字段完整、未臆造新字段、未引用人名 / 工期为承诺。 <!-- comet-task:2fd60d2b-e272-4dcf-8930-9ea9ea512b5e -->
- [x] 2.2 完成附件登记信息（用途 / 证据 / 与 WBS 关系 / owner 待决项），声明 WBS 真源为 `采购总体架构方案.md §12`、`采购AI-项目计划与排期.md` 为受限引用 POC 参考；验证 WBS 数值未被改、登记完整。 <!-- comet-task:cb4b763a-706f-4c6e-b3ce-9ec5456a9c0b -->
- [x] 2.3 文案避开 A10.16 黑名单精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"）；验证新增文件扫描零命中。 <!-- comet-task:73c156e1-c4c3-4fbf-8db4-b388be103baf -->
- [x] 2.4 fresh 运行 `python3 tools/check_procura_alignment.py`，验证 10/10 PASS exit=0、门禁不转红；记录实际输出。 <!-- comet-task:920b8b44-7c2b-4d5b-8865-f77ef5ab231b -->

## Workflow follow-up

- 交 owner 冻结覆盖率阈值、服务档位清单与双周节奏落地方式；单需求责任人字段是否进运行时界面由 owner 裁决。
- 本 change 不接门禁、不改 WBS 数值。
