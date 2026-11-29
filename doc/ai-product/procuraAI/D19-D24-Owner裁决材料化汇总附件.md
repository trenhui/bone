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

> **裁决声明**：2026-11-29 用户明确授权把本附件五项推荐草案转为正式裁决并落地，并于同日裁决**不设四角色实名会签门槛**（姓名 / 日期 / 证据来源一律不需要），五节状态据此收敛为 `Landed`。owner 以角色 + “本轮用户授权”登记，不伪造姓名。企业 ER 库编号、Shadow 基线数值、阈值档位三项按“项目内编号即正式编号 / 数值运行期产出 / 档位授权冻结”落地，不伪造外部事实。
>
> **边界**：本附件不新增能力码 / G 卡，不改 D3-v2 §3 红线与 §1.1 四维可见性矩阵；D-27 已按 D-11 四入口一致流程把新增守护接入 CI 三入口判据集合（`ownerRulingGate` / `ownerRulingProbe`），A10.16 黑名单精确串保持原样。

## 1 D-21 `business_identity_id` 语义

- **状态**：Landed
- **owner**：采购域 TL（本轮用户授权；四角色实名会签已按用户裁决取消）
- **正式裁决**：采纳方案①——`business_identity_id` 是配置项对既有 HR 组织节点 ID 的外键引用，不是新建实体。业务身份 = 一段组织范围，沿用组织树父子继承与隔离 / 共享两态解析；只承条款库 / 审查规则 / 审批策略 / AI 开关 / 评测集的配置挂载，**不授予任何数据可见性**。解析草图 `resolveBusinessIdentity(tenantId, orgId, employeeNo, roleId) -> BusinessIdentityRef | TenantDefault`，未命中按租户级默认 fail-closed。M/S/B/D 四类属性只表达配置继承与隔离，不构成第五种可见性维度。
- **风险边界**：依赖 HR 组织树准确性；历史材料里业务身份同时承载“角色的数据范围”，须按 ADR §4 裁剪；四角色实名会签已按用户 2026-11-29 裁决取消，落地不再以会签为前置门槛。
- **真源锚点**：`decisions/business-identity-mounting-adr-draft.md:20-33,35-60,63-84,108-123`；`decisions/DECISION-REGISTER.md:66`；`config/control-rule-registry.yaml` 的 `businessIdentity` 段。
- **落地证据**：`config/control-rule-registry.yaml`（`semantics: hrOrgForeignKey`、`configOnly: true`、`visibilityGrant: none`、`twoState: [isolated, shared]`、`missPolicy: TenantDefault`、`dataVisibilityMatrixChange: false`）；ADR §7 勾选方案①；`scripts/check_owner_ruling_landing.py` D-21 断言。
- **待裁决动作**：无（语义已裁决；四角色实名会签已按用户裁决取消，无障碍项）。
- **签署**：用户 2026-11-29 授权裁决；不设四角色实名会签栏。

## 2 D-24 五条候选是否纳入 M2 及规范编号

- **状态**：Landed
- **owner**：法务 / 内控（本轮用户授权；四角色实名会签已按用户裁决取消）
- **正式裁决**：QH-FD-1～5 纳入 M2 候选清单；项目内规范编号分配为 `PROC-IC-07`～`PROC-IC-11`，既有六条映射为 `PROC-IC-01`～`06`。**项目内编号即本体系正式生效编号**，不占法规源 R01–R25；本体系不设企业 ER 外键、不预填虚构 ER 库 ID，历史锚点不回改。命中结果只作为人工确认卡片上的确定性线索，不进 AI 高置信直出、不涉模型判定、不自动定性、不改审批 / 准入 / 授标 / 付款终态。
- **风险边界**：QH-FD 锚点离开本附件不具定位效力；规则命中只在人工确认卡片呈现，不得升级为自动定性或终态改变。
- **真源锚点**：`D24内控体检候选规则扩展附件-业财解耦与职责分离.md:20-32,41-63`；`config/control-rule-registry.yaml` 的 `rules` 段；`detailed-design/03-合同风险绩效与AI模块详细设计.md:343-352`；`decisions/DECISION-REGISTER.md:69`。
- **落地证据**：`config/control-rule-registry.yaml` 已登记 `PROC-IC-01`～`11`，五条新增候选均标 `namespace: project-local`、`m2Candidate: true`、`terminalStateEffect: none`、`aiInference: forbidden`；`scripts/check_owner_ruling_landing.py` D-24 断言。
- **待裁决动作**：无（是否入 M2 与编号已裁决并生效；实名会签按用户裁决取消、企业 ER 库对齐不再作为前置依赖）。
- **签署**：用户 2026-11-29 授权裁决；不设四角色实名会签栏。

## 3 指标口径 owner 与基线

- **状态**：Landed
- **owner**：采购域 TL / 财务域负责人 / 算法 owner / 供应链韧性负责人（本轮用户授权；四角色实名会签已按用户裁决取消）
- **正式裁决**：采纳字典真源主表；四类目口径 owner 分别指派为：效率 / 质量 → 采购域 TL，价值 / 成本 → 财务域负责人，HITL 体验 → 算法 owner，韧性 → 供应链韧性负责人。基线**数值**不虚构；冻结的是基线口径：连续 4 周 Shadow 双跑、剔除 PII、无重大口径变更后，由对应口径 owner 批准回填 P50 与 P90。未满足前所有基线字段保持 `NOT_DETERMINABLE`（当前不可判定）。S4 三项韧性指标以 `S4韧性指标补充-断供交付及时率平均交付周期.md` 为真源，本附件只做指针。
- **风险边界**：未 Shadow 双跑即回填基线属伪造达标；多套报表私自定义口径会重现“多数据源”；采集充分性门槛（≥2 完整周期 / 每类目 ≥200 条）已生效，数值仍必须由运行期脱敏实测产出。
- **真源锚点**：`指标字典治理规则附件-口径Owner与字典真源.md:19-27,38-60,74-80`；`config/metric-governance-registry.yaml`；`采购AI原生能力蓝图.md:127`；`S4韧性指标补充-断供交付及时率平均交付周期.md`。
- **落地证据**：`config/metric-governance-registry.yaml` 四类目 `ownerRole` 已填角色、`baselineStatus: NOT_DETERMINABLE`、`baselinePolicy.shadowWeeks: 4`；指标治理附件 §4/§5 同步；`scripts/check_owner_ruling_landing.py` D-25 断言。
- **待裁决动作**：无（owner 角色、基线纪律与采集充分性门槛已裁决生效）；基线数值按运行期 Shadow 实测流程回填，不属本轮文档待办。
- **签署**：用户 2026-11-29 授权裁决；不设四角色实名会签栏。

## 4 历史数字阈值转配置

- **状态**：Landed
- **owner**：采购域 TL（本轮用户授权；实名审批待补）
- **正式裁决**：历史材料中的金额分级 5w / 200w、标准接口 90%、接入周期 15 天、服务化 80% 一律为 `exampleOnly: true` 的历史示例值，非产品承诺、非 SLA、非门禁常量。配置真源为 `config/threshold-policy.yaml`，按金额 / 风险 / 频次三维组合；滚动 30 天窗口防拆单；授权上限取最高风险因子；未准入供应商或超出预批准条款不得自主执行；例外须限金额 / 品类 / 时限并事后复盘；配置变更走 PR、版本 bump、回归评测与 owner 批准。原报告正文保留历史数字作为材料证据，但均标注示例并指向配置真源。
- **风险边界**：正式档位来自历史示例值，仅作内控规则命中输入、非对客 SLA / 非验收门禁常量，防止被误读为承诺；组织差异导致阈值失真时走 changeControl 变更。
- **真源锚点**：报告 `采购产品方案提炼与procuraAI完善建议-2026-11-28.md §0 第 5 条、§4.4、§8.2、§9`；`config/threshold-policy.yaml`；`D24内控体检候选规则扩展附件-业财解耦与职责分离.md:32`；`指标字典治理规则附件-口径Owner与字典真源.md:71`。
- **落地证据**：`config/threshold-policy.yaml` 五条历史示例均为 `exampleOnly: true`、`commitment: false`、`truthSourceRef: threshold-policy.yaml`，并含 `antiSplitting.rollingWindowDays: 30`、`authorityCeiling: highestRiskFactor`、`exceptionPolicy.postReview: true`；`scripts/check_owner_ruling_landing.py` D-26 断言。
- **待裁决动作**：无（配置化口径与初始档位已由用户 2026-11-29 授权冻结生效）；后续档位调整走 changeControl（PR / 版本 bump / 回归评测 / owner 批准）。
- **签署**：用户 2026-11-29 授权冻结初始档位；不设四角色实名会签栏。

## 5 是否纳入 CI 三入口判据集合（L3）

- **状态**：Landed
- **owner**：架构评审 / QA（本轮用户授权；四角色实名会签已按用户裁决取消）
- **正式裁决**：2026-11-29 用户授权 L3 后，按 D-11 四入口一致流程把 `scripts/check_owner_ruling_landing.py` 接入 CI 三入口判据集合，新增 `ownerRulingGate`（主判据）与 `ownerRulingProbe`（注入反证）两 key；`FULL_GATE_KEYS`、`FAST_GATE_KEYS`、`CI_PROCURA_STEP_MIN`、`GATE_CMD_RE`、`_cmd_key` 同步更新，`ci.yml` +2 blocking step、`scripts/check.sh` G0 +1 快反馈、一键脚本 +2 命令，并补 3 条 A10.17 注入必红反证。A10.16 黑名单精确串未改。
- **风险边界**：实名会签已按用户裁决取消；本判据只守文档族与配置真源一致性，不代表规则引擎实现已交付。
- **真源锚点**：`tools/check_procura_alignment.py` 判据常量区 / `_cmd_key` / A10.17 自检探针；`.github/workflows/ci.yml` 的 `ProcuraAI Owner Ruling*` 两 step；`scripts/check.sh` G0；`scripts/check-procura-ci.sh`；`decisions/DECISION-REGISTER.md:56`（D-11）；`scripts/check_owner_ruling_landing.py`。
- **落地证据**：本地守护正常态 PASS、`--self-test` 7/7 反证命中；主门禁 `--self-test` 新增 3 条必红探针、`CI_PROCURA_STEP_MIN` 14、当前态清单 probes 由源码派生；主门禁 fresh 10/10 PASS。
- **待裁决动作**：无（接入已裁决并落地；实名会签按用户裁决取消）。
- **签署**：用户 2026-11-29 授权裁决；不设四角色实名会签栏。

## 6 边界复核

- 本附件五项正式裁决**全部收敛为 `Landed`**；四角色实名会签按用户 2026-11-29 裁决取消，不保留任何待补签栏。
- `DECISION-REGISTER.md` D-21/D-24/D-25/D-27 为 `Landed`，D-26 为 `Landed`；不新增能力码 / G 卡。
- 不改 D3-v2 §3 红线、§1.1 四维可见性矩阵与 A10.16 黑名单精确串；D-27 已按 D-11 四入口一致流程接入 CI 三入口判据集合（`ownerRulingGate` / `ownerRulingProbe`）。
- fresh `python3 tools/check_procura_alignment.py` 10/10 PASS、exit=0 与本地守护 PASS / 注入反证 10/10 为交付前实证。

## 7 原外部依赖的落地结论（2026-11-29 全部闭合）

> 用户 2026-11-29 裁决：不设四角色实名会签门槛，并把原三项外部依赖落到**可验证的工程状态**。原则是**不伪造外部事实**：不编造实名、不编造企业 ER 库 ID、不预置 Shadow 实测基线数值。

| 原外部依赖 | 业界实践 | 本轮落地结论 | 真源 |
|---|---|---|---|
| D-02 四角色实名会签 | 职责分离 / 四眼原则是可选治理强度，owner 有权按交付阶段裁剪 | **按用户裁决取消**：姓名 / 日期 / 证据来源一律不需要，五节签署栏统一改为“用户授权裁决”，状态收敛 `Landed` | 本附件 §1～§5 签署行；`DECISION-REGISTER.md` |
| 企业 ER 库编号对齐 | 规范编号是不可变主键，项目内 ID 与企业 ER ID 单向映射 | **项目内编号即正式编号**：`PROC-IC-01`～`11` 为最终生效编号，`numbering.status: Landed` / `effective: true`；不设企业 ER 外键、不预填虚构 ID | `config/control-rule-registry.yaml` 的 `numbering` |
| Shadow 双跑基线 | 基线来自脱敏实测，统计量为 P50/P90，样本充分性先于数值 | **采集机制生效、数值运行期产出**：`shadowCollectionPolicy` 转 `Landed`（≥2 周期 / ≥200 条 / P50+P90）；`baselineStatus` 保持 `NOT_DETERMINABLE`，不预置任何 P50/P90 数值 | `config/metric-governance-registry.yaml` |
| 阈值具体档位冻结 | 阈值即政策：版本化、owner 批准、PR 变更、回归评测、可事后复盘 | **授权冻结初始档位**：`frozenThresholds` 转 `Landed` / `effective: true`，档位 `50000 / 2000000 / 0.90 / 15 / 0.80`；非对客 SLA / 非门禁常量，后续调整走 changeControl | `config/threshold-policy.yaml` |

- 三项落地的授权锚点均为 `user-authorization-2026-11-29`，由本地守护断言存在；篡改档位 / 状态回退 / 预置基线数值均会转红。
- 本地守护断言从“提案必须 fail-closed”改为“正式配置必须生效且无伪造字段”，注入反证 10/10 全部命中；**不靠删除守护放行**。
