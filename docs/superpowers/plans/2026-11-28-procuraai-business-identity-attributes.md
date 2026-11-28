<!-- comet-task-authority: openspec/changes/procuraai-business-identity-attributes/tasks.md -->
# Plan：D-21 ADR 补 M/S/B/D 属性分类

## Goal
闭合报告 §3 第 2 项（15 条优点中唯一未落地项）：在 `business-identity-mounting-adr-draft.md` §4 内新增 4.1 属性分类节，把 M/S/B/D + 隔离 ID 的历史语义吸收为 D-21 ADR 的论证材料，强化「配置差异 ≠ 数据可见性」。

## Design
见 `openspec/changes/procuraai-business-identity-attributes/design.md`：扩写既有 ADR §4（新增 4.1），不新建文件、不新增顶层节号、四类属性严格照 `产品大学培训…txt:104` 原文、owner 裁决栏不动。

## Global Constraints
- 只改 `doc/ai-product/procuraAI/` 下既有 ADR 草案 + `openspec/` + `docs/superpowers/{plans,reports}/`。
- 不改 ci.yml / check.sh / check-procura-ci.sh / FULL_GATE_KEYS / A10.16 黑名单。
- 不新增能力码/G 卡、不改 D3-v2 §3 红线、不改 §9.1 四维可见性矩阵、不新增隔离维度。
- 历史数字阈值化；本文无阈值，只作实践证据。
- fresh 门禁 `python3 tools/check_procura_alignment.py` 10/10 PASS exit=0。

<!-- comet-task-ref:bc9faea3-7080-42be-b368-48f69c64db62 -->
### 任务 1.1：新增 4.1 节骨架
在 `doc/ai-product/procuraAI/decisions/business-identity-mounting-adr-draft.md` 的 §4「约束」四条 bullet 之后、§5「解析 API 草图」之前插入 `### 4.1 属性分类：M/S/B/D 只承配置不授权`。不改 §5/§6/§7 顶层节号。验证：grep 节标题唯一、§5/§6/§7 编号未变。

<!-- comet-task-ref:02866196-cfe7-46cc-b2aa-ed749401913e -->
### 任务 1.2：写四类属性与隔离 ID 语义
按 `产品大学培训-企业智能-采购中台-蔡晟20190117.txt:104` 原文写：M 管控（类目、商品、业务政策制度、角色、权限）/ S 共享（供应商、资源：供应商、商品、价格）/ B 业务（业务流程 & 规则、寻源能力）/ D 差异化承载（业务配置流程等、业务扩展表单等、系统集成、定制与二次开发）；隔离 ID = 采购组织（业务隔离单元），复用组织层级关系、范围规则可跨管理范围、业务承接方基于类目分工、按需可配置属性。标注「2019 年 PPT 导出文本，非现行产品文档，只作实践证据」。验证：四类齐全、引用行号准确。

<!-- comet-task-ref:5a81633b-2f13-4449-a6a7-34d25e512ee0 -->
### 任务 1.3：写解耦证据
引用原文「角色、权限控制逻辑基于通用的功能权限及数据范围权限（部门维度）」，声明隔离 ID 上的 M/S/B/D 只决定配置继承/隔离，不授予数据可见性；与 §4 既有「只承配置不授权」约束和 `采购总体架构方案.md:418` fail-closed 对齐。验证：无「隔离 ID 授予数据范围」表述。

<!-- comet-task-ref:ea10f79b-9f0a-4aa7-bdd7-1151a402c551 -->
### 任务 1.4：写边界声明并核验裁决栏
4.1 首尾各写一次「不新增隔离维度、不改 §9.1 冻结矩阵、不落库、不新增能力码/G 卡、不在 CI 三入口判据集合内」。验证：§7 owner 裁决栏（三选一勾选/理由/会签）与改动前逐字一致，`DECISION-REGISTER.md:66` D-21 状态未被改写。

<!-- comet-task-ref:ed482c51-a1f1-47b3-b6db-c5d875c2b02a -->
### 任务 2.1：fresh 门禁复验
运行 `python3 tools/check_procura_alignment.py`，记录实际输出与 exit code，期望 10/10 PASS exit=0；同时确认无 A10.16 黑名单精确串。
