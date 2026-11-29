---
status: Restricted
layer: governance
truth-for: procuraAI 五项 owner 裁决正式落地汇总
updated-on: 2026-11-29
title: D19-D24 Owner 裁决材料化汇总附件
change: procuraai-owner-rulings-final
date: 2026-11-29
---

# D19-D24 Owner 裁决材料化汇总附件

> **裁决声明**：2026-11-29 用户明确授权把本附件五项推荐草案转为正式裁决并落地。owner 以角色 + “本轮用户授权”登记，**实名会签栏保留待补签**，不伪造姓名。已裁决不等于所有外部依赖已闭合：ADR 实名会签、企业 ER 库编号对齐、指标基线实测仍按各节列明。
>
> **边界**：本附件不新增能力码 / G 卡，不改 D3-v2 §3 红线、§1.1 四维可见性矩阵、`FULL_GATE_KEYS`、A10.16 黑名单与 CI 三入口判据集合；新增口径不在 CI 三入口判据集合内。

## 1 D-21 `business_identity_id` 语义

- **状态**：Accepted + 外部依赖
- **owner**：采购域 TL（本轮用户授权；实名待补签）
- **正式裁决**：采纳方案①——`business_identity_id` 是配置项对既有 HR 组织节点 ID 的外键引用，不是新建实体。业务身份 = 一段组织范围，沿用组织树父子继承与隔离 / 共享两态解析；只承条款库 / 审查规则 / 审批策略 / AI 开关 / 评测集的配置挂载，**不授予任何数据可见性**。解析草图 `resolveBusinessIdentity(tenantId, orgId, employeeNo, roleId) -> BusinessIdentityRef | TenantDefault`，未命中按租户级默认 fail-closed。M/S/B/D 四类属性只表达配置继承与隔离，不构成第五种可见性维度。
- **未闭合风险**：依赖 HR 组织树准确性；历史材料里业务身份同时承载“角色的数据范围”，须按 ADR §4 裁剪；D-02 四角色实名会签未补前不得落库或写解析实现。
- **真源锚点**：`decisions/business-identity-mounting-adr-draft.md:20-33,35-60,63-84,108-123`；`decisions/DECISION-REGISTER.md:66`；`config/control-rule-registry.yaml` 的 `businessIdentity` 段。
- **落地证据**：`config/control-rule-registry.yaml`（`semantics: hrOrgForeignKey`、`configOnly: true`、`visibilityGrant: none`、`twoState: [isolated, shared]`、`missPolicy: TenantDefault`、`dataVisibilityMatrixChange: false`）；ADR §7 勾选方案①；`scripts/check_owner_ruling_landing.py` D-21 断言。
- **待裁决动作**：无（语义已裁决）；剩余为 D-02 四角色实名补签，属外部依赖。
- **会签栏**：CISO（实名待补签） / 财务负责人（实名待补签） / 采购负责人（实名待补签） / 数据保护官（实名待补签） / 日期（待补）

## 2 D-24 五条候选是否纳入 M2 及规范编号

- **状态**：Accepted + 外部依赖
- **owner**：法务 / 内控（本轮用户授权；实名待补签）
- **正式裁决**：QH-FD-1～5 纳入 M2 候选清单；项目内规范编号分配为 `PROC-IC-07`～`PROC-IC-11`，既有六条映射为 `PROC-IC-01`～`06`。这是**项目内规范编号**，不是企业 ER 库最终编号，不占法规源 R01–R25；企业 ER 库对齐后做单向映射，不回头改历史锚点。命中结果只作为人工确认卡片上的确定性线索，不进 AI 高置信直出、不涉模型判定、不自动定性、不改审批 / 准入 / 授标 / 付款终态。
- **未闭合风险**：职责分离与金额分级判据需内控实名确认；金额档位与等待时长冻结前不得生效；QH-FD 锚点离开本附件不具定位效力。
- **真源锚点**：`D24内控体检候选规则扩展附件-业财解耦与职责分离.md:20-32,41-63`；`config/control-rule-registry.yaml` 的 `rules` 段；`detailed-design/03-合同风险绩效与AI模块详细设计.md:343-352`；`decisions/DECISION-REGISTER.md:69`。
- **落地证据**：`config/control-rule-registry.yaml` 已登记 `PROC-IC-01`～`11`，五条新增候选均标 `namespace: project-local`、`m2Candidate: true`、`terminalStateEffect: none`、`aiInference: forbidden`；`scripts/check_owner_ruling_landing.py` D-24 断言。
- **待裁决动作**：无（是否入 M2 与项目内编号已裁决）；企业 ER 库正式编号对齐与法务 / 内控实名会签为外部依赖。
- **会签栏**：法务（实名待补签） / 内控（实名待补签） / 采购负责人（实名待补签） / 日期（待补）

## 3 指标口径 owner 与基线

- **状态**：Accepted + 外部依赖
- **owner**：采购域 TL / 财务域负责人 / 算法 owner / 供应链韧性负责人（本轮用户授权；实名待补签）
- **正式裁决**：采纳字典真源主表；四类目口径 owner 分别指派为：效率 / 质量 → 采购域 TL，价值 / 成本 → 财务域负责人，HITL 体验 → 算法 owner，韧性 → 供应链韧性负责人。基线**数值**不虚构；冻结的是基线口径：连续 4 周 Shadow 双跑、剔除 PII、无重大口径变更后，由对应口径 owner 批准回填 P50 与 P90。未满足前所有基线字段保持 `NOT_DETERMINABLE`（当前不可判定）。S4 三项韧性指标以 `S4韧性指标补充-断供交付及时率平均交付周期.md` 为真源，本附件只做指针。
- **未闭合风险**：未 Shadow 双跑即回填基线属伪造达标；多套报表私自定义口径会重现“多数据源”；口径 owner 实名待补签。
- **真源锚点**：`指标字典治理规则附件-口径Owner与字典真源.md:19-27,38-60,74-80`；`config/metric-governance-registry.yaml`；`采购AI原生能力蓝图.md:127`；`S4韧性指标补充-断供交付及时率平均交付周期.md`。
- **落地证据**：`config/metric-governance-registry.yaml` 四类目 `ownerRole` 已填角色、`baselineStatus: NOT_DETERMINABLE`、`baselinePolicy.shadowWeeks: 4`；指标治理附件 §4/§5 同步；`scripts/check_owner_ruling_landing.py` D-25 断言。
- **待裁决动作**：无（owner 角色与基线纪律已裁决）；实名签署与 Shadow 实测回填为外部依赖。
- **会签栏**：采购域 TL（实名待补签） / 财务域（实名待补签） / 算法 owner（实名待补签） / 日期（待补）

## 4 历史数字阈值转配置

- **状态**：Landed
- **owner**：采购域 TL（本轮用户授权；实名审批待补）
- **正式裁决**：历史材料中的金额分级 5w / 200w、标准接口 90%、接入周期 15 天、服务化 80% 一律为 `exampleOnly: true` 的历史示例值，非产品承诺、非 SLA、非门禁常量。配置真源为 `config/threshold-policy.yaml`，按金额 / 风险 / 频次三维组合；滚动 30 天窗口防拆单；授权上限取最高风险因子；未准入供应商或超出预批准条款不得自主执行；例外须限金额 / 品类 / 时限并事后复盘；配置变更走 PR、版本 bump、回归评测与 owner 批准。原报告正文保留历史数字作为材料证据，但均标注示例并指向配置真源。
- **未闭合风险**：示例值被当成承诺或验收门禁常量；组织差异导致阈值失真；未冻结即自动选择寻源方式或改审批层级。
- **真源锚点**：报告 `采购产品方案提炼与procuraAI完善建议-2026-11-28.md §0 第 5 条、§4.4、§8.2、§9`；`config/threshold-policy.yaml`；`D24内控体检候选规则扩展附件-业财解耦与职责分离.md:32`；`指标字典治理规则附件-口径Owner与字典真源.md:71`。
- **落地证据**：`config/threshold-policy.yaml` 五条历史示例均为 `exampleOnly: true`、`commitment: false`、`truthSourceRef: threshold-policy.yaml`，并含 `antiSplitting.rollingWindowDays: 30`、`authorityCeiling: highestRiskFactor`、`exceptionPolicy.postReview: true`；`scripts/check_owner_ruling_landing.py` D-26 断言。
- **待裁决动作**：无（配置化口径已裁决并落地）；具体档位冻结与实名审批为后续配置变更动作。
- **会签栏**：财务负责人（实名待补签） / 采购负责人（实名待补签） / 架构评审（实名待补签） / 日期（待补）

## 5 是否纳入 CI 三入口判据集合（L3）

- **状态**：Accepted + 外部依赖
- **owner**：架构评审 / QA（本轮用户授权；实名待补签）
- **正式裁决**：本轮**不把任何新增裁决口径或候选规则接入 CI 三入口判据集合**。保持 `FULL_GATE_KEYS`、A10.16 黑名单与三入口源码原样。新增项目脚本 `scripts/check_owner_ruling_landing.py` 以 monitor 模式落地守护，含 5 类注入反证；不在 CI 三入口判据集合内。如后续确需纳管，须按 D-11 四入口一致流程另行立项，补齐门禁常量与注入必红反证后再接入。
- **未闭合风险**：A10.17 锁死判据集合，夹带会转红或造成假绿；只写文档不接门禁时，删除文档主门禁仍绿，不能声称“已接门禁治理”。
- **真源锚点**：`tools/check_procura_alignment.py:264-273,283-299,2044-2045`；`decisions/DECISION-REGISTER.md:56,75`（D-11）；报告 §4.5；`scripts/check_owner_ruling_landing.py`。
- **落地证据**：本地守护正常态 PASS、`--self-test` 5/5 反证命中；主门禁 fresh 10/10 PASS；三入口源码与主门禁常量 diff 为空。
- **待裁决动作**：无（本轮不接入已裁决）；后续纳入 CI 三入口判据集合须另立 L3 项目，属外部依赖。
- **会签栏**：架构评审（实名待补签） / QA（实名待补签） / 采购域 TL（实名待补签） / 日期（待补）

## 6 边界复核

- 本附件已完成五项正式裁决；实名会签栏仍为待补签，不冒充已签署。
- `DECISION-REGISTER.md` D-21/D-24 改为 `Accepted + 外部依赖`，新增 D-25/D-26/D-27 登记指标 / 阈值 / CI 三项裁决；不新增能力码 / G 卡。
- 不改 D3-v2 §3 红线、§1.1 四维可见性矩阵、`FULL_GATE_KEYS`、A10.16 黑名单与 CI 三入口判据集合；新增口径不在 CI 三入口判据集合内。
- fresh `python3 tools/check_procura_alignment.py` 10/10 PASS、exit=0 与本地守护 PASS / 注入反证 5/5 为交付前实证。
