# Tasks

## 1. ADR 属性分类补写

- [x] 1.1 在 `doc/ai-product/procuraAI/decisions/business-identity-mounting-adr-draft.md` 的 §4「约束」内新增 4.1 节，不新增顶层节号、不改 §5/§6/§7 编号；验证节标题为 `### 4.1 属性分类：M/S/B/D 只承配置不授权` 且后续节号未漂移。 <!-- comet-task:bc9faea3-7080-42be-b368-48f69c64db62 -->
- [x] 1.2 按 `产品大学培训-企业智能-采购中台-蔡晟20190117.txt:104` 原文写 M 管控 / S 共享 / B 业务 / D 差异化承载四类属性定义与隔离 ID（采购组织=业务隔离单元）语义；验证四类齐全、引用行号准确、标注「2019 年 PPT 导出、非现行产品文档、只作实践证据」。 <!-- comet-task:02866196-cfe7-46cc-b2aa-ed749401913e -->
- [x] 1.3 写明「配置差异 ≠ 数据可见性」：引用历史原文「角色、权限控制逻辑基于通用的功能权限及数据范围权限（部门维度）」，声明隔离 ID 上的 M/S/B/D 只决定配置继承/隔离、不授予数据可见性，与 §4 既有「只承配置不授权」约束及 `采购总体架构方案.md:418` fail-closed 对齐；验证无「隔离 ID 授予数据范围」之类表述。 <!-- comet-task:5a81633b-2f13-4449-a6a7-34d25e512ee0 -->
- [x] 1.4 在 4.1 首尾显式声明「不新增隔离维度、不改 `采购总体架构方案.md §9.1` 冻结矩阵、不落库、不新增能力码/G 卡、不在 CI 三入口判据集合内」；验证 owner 裁决栏（§7）三选一勾选/理由/会签栏 untouched 且 D-21 状态未被改写。 <!-- comet-task:ea10f79b-9f0a-4aa7-bdd7-1151a402c551 -->
- [x] 2.1 运行 `python3 tools/check_procura_alignment.py` fresh 复验，验证 10/10 PASS exit=0，且排除 A10.16 黑名单精确串；记录实际输出与退出码。 <!-- comet-task:ed482c51-a1f1-47b3-b6db-c5d875c2b02a -->

## Workflow follow-up

- 本次仅补论证材料，不产生新的 owner 决策项；D-21 三选一裁决栏仍由 owner 填写。
- 裁决通过后另立 change 推进矩阵版本 bump 与 RA-2 会签；本 change 不替 owner 拍板。
