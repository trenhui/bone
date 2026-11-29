---
title: procuraAI 五项 owner 裁决正式落地设计
status: 待用户确认
date: 2026-11-29
scope: doc/ai-product/procuraAI
---

# procuraAI 五项 owner 裁决正式落地设计

## 1 意图与为什么

用户已明确授权把上一轮“推荐裁决草案”转为正式裁决并落地。五项分别是：D-21 `business_identity_id` 语义、D-24 五条候选是否入 M2 与规范编号、指标口径 owner 指派与基线冻结、历史数字阈值配置化、是否纳入 CI 三入口判据集合（L3）。

目标不是伪造签署或虚构生产数据，而是把**可裁决的语义、编号、责任、配置纪律与守护方式**变成可版本化、可复核、可机器验证的文档族资产。2026-11-29 用户后续裁决：不设四角色实名会签门槛；企业编号采用「项目内编号即正式编号」；Shadow 采用「机制生效、数值运行期产出」；阈值档位授权冻结。由此不编造实名、不编造企业 ER 库 ID、不预置 P50/P90 数值，即可把五项全部收敛为 `Landed`。

## 2 目标 / 非目标 / 反目标

- **目标**
  - 五项裁决在 `DECISION-REGISTER.md`、汇总附件、各专题附件和原报告中状态一致。
  - D-21 勾选方案①，D-24 五条候选进 M2 候选并分配项目内规范编号。
  - 指标类目 owner 由角色承接，基线数值纪律冻结为 `NOT_DETERMINABLE`，不得用历史数字回填。
  - 历史数字进入可版本化配置真源，统一标 `exampleOnly: true`，并补齐防拆单、例外与变更流程。
  - 本地守护脚本能验证落地状态，并注入反证证明删改会转红。
- **非目标**
  - 不写运行时代码、不改契约 / DDL、不把标为 M2 候选的规则写成生产规则。
  - 不改 `FULL_GATE_KEYS`、A10.16 黑名单、CI 三入口源码。
  - 不伪造实名会签、不虚构企业 ER 库编号、不虚构指标基线。
- **反目标**
  - 把历史 5w / 200w / 90% / 15 天 / 80% 变成 SLA 或门禁常量。
  - 让 `business_identity_id` 成为第五种数据可见性维度。
  - 以“文档已写”冒充“生产已治理”。

## 3 约束与证据

- `doc/ai-product/procuraAI/decisions/DECISION-REGISTER.md` 是开口项状态唯一台账；新增 D-25～D-27 只登记已裁决事项，不新增能力码 / G 卡。
- `tools/check_procura_alignment.py` 的 `FULL_GATE_KEYS` 与 A10.17 锁死三入口判据集合；新增守护只能在项目脚本层 `monitor`，不能接 CI。
- A10.16 黑名单含“未接 CI”“本轮未改 CI”等精确串；新增文案统一写“不在 CI 三入口判据集合内”。
- 业界实践：业务身份须与授权链分离且 fail-closed；确定性规则 + 人工终决；指标 owner 是业务口径责任人、基线必须实测；阈值须多维、滚动窗口防拆单、版本化配置；会改变 Agent 行为的配置变更应走同一发布门禁，但本轮先 monitor 后立项。

## 4 Approaches

1. **仅文档裁决 + 本地守护**：只改 Markdown 台账/附件与一个轻量检查脚本。优点是改动最小；缺点是 5w/200w 等仍散落在正文，配置纪律不可机器验证，不满足“配置化落地”的诉求。
2. **文档裁决 + 配置真源 + 本地守护（选定）**：在 1 基础上新增 `control-rule-registry.yaml`、`metric-governance-registry.yaml`、`threshold-policy.yaml`，把编号、owner、示例阈值与变更纪律集中为可版本化真源；本地脚本做 fail-closed 校验与注入反证；不改 CI 三入口。优点是裁决可追溯、配置可复核、风险可控；缺点是多三份配置文件和一个脚本，需要维护。
3. **文档 + CI 门禁内建**：按 D-11 四入口一致流程修改 `FULL_GATE_KEYS`、`ci.yml`、`check.sh`、`check-procura-ci.sh`。优点是最强守护；缺点是违反当前“不在 CI 三入口判据集合内”的边界，必须另立项并做完整注入必红反证，本轮不采用。（后续更新：用户已授权 L3 并按此路径落地，见 §5.5 状态更新与 D-27 `Landed`。）

选择 2：用户已选择“配置真源 + 本地守护”，且它能在不碰 CI 红线的前提下实现全部五项可验证落地。

## 5 五项裁决的具体设计

> **当前态覆盖（2026-11-29 同日后续裁决）**：本节 5.1～5.4 记录的是初始设计（当时仍保留实名会签 / 提案态 / 企业 ER 对齐作为外部依赖）。用户随后裁决取消四角色实名会签并要求把外部依赖落地，故各小节的“实名待补签 / 提案 / 待对齐”表述已被 **§8 外部依赖收敛结论** 覆盖；最终状态以 `DECISION-REGISTER.md`、`config/*.yaml` 与汇总附件为准。5.5 已就地更新 L3 接入状态。

### 5.1 D-21：正式签署方案①

- 裁决：`business_identity_id` = 配置项对既有 HR 组织节点 ID 的外键引用；业务身份 = 组织范围；只承配置挂载，不授予数据可见性。
- 保留：隔离 / 共享两态、继承式 / 精确控制、未命中返回 `TenantDefault` fail-closed；M/S/B/D 四类属性仅表达配置继承与隔离。
- 改动：ADR frontmatter 改为 `Accepted + 外部依赖（实名会签待补）`；§7 勾选方案①，填写裁决理由和“用户 2026-11-29 授权裁决”证据；实名会签栏保留待补签。
- `DECISION-REGISTER.md` D-21 状态改为 `Accepted + 外部依赖`，owner 写“采购域 TL（本轮用户授权；实名待补签）”，验收判据改为“ADR 勾选 + 配置真源登记 + 本地 fail-closed 校验；D-02 四角色实名会签仍为外部依赖”。
- 配置真源登记落在 `config/control-rule-registry.yaml` 的 `businessIdentity` 段：`semantics: hrOrgForeignKey`、`configOnly: true`、`visibilityGrant: none`、`twoState: [isolated, shared]`、`missPolicy: TenantDefault`、`dataVisibilityMatrixChange: false`。本地脚本按这些字段做 fail-closed 校验。

### 5.2 D-24：五条候选入 M2 与规范编号

- 裁决：QH-FD-1～5 纳入 M2 候选清单；项目内规范编号分配为 `PROC-IC-07`～`PROC-IC-11`，既有六条映射为 `PROC-IC-01`～`06`。
- 编号纪律：这是**项目内规范编号**，不是企业 ER 库最终编号，不占 R01–R25；在企业 ER 库对齐后须做单向映射，不回头改历史锚点。
- 改动：新增 `config/control-rule-registry.yaml` 作为编号与规则真源；D-24 附件加映射表与状态说明；`DECISION-REGISTER.md` D-24 改 `Accepted + 外部依赖`，owner 为“法务 / 内控（本轮用户授权；实名会签待补）”。
- 五条仍只出确定性人工线索、不置终态、不进 AI 高置信直出。

### 5.3 D-25（新增登记）：指标口径 owner 与基线冻结

- 裁决：字典真源主表采纳；四类目口径 owner 按角色指派：效率 / 质量 → 采购域 TL，价值 / 成本 → 财务域负责人，HITL 体验 → 算法 owner，韧性 → 供应链韧性负责人。
- 基线纪律：基线**数值**不可虚构；冻结的是基线口径：连续 4 周 Shadow 双跑、剔除 PII、无重大口径变更后，由对应口径 owner 批准回填 P50 与 P90；不满足前一律 `NOT_DETERMINABLE`。
- 改动：新增 `config/metric-governance-registry.yaml`；指标治理附件 §4/§5 填 owner 和 `NOT_DETERMINABLE`，§6 继续以 S4 附件为真源；`DECISION-REGISTER.md` 新增 D-25，状态 `Accepted + 外部依赖`。
- YAML 字段契约：`version`、`dictionaryTruthSource`、`categories[].id/ownerRole/ownerRoleSource/baselineStatus/baselineRule/sourceRef`；脚本校验四类目 ownerRole 非空、baselineStatus 恒为 `NOT_DETERMINABLE`、不得出现历史数值作为 baseline。

### 5.4 D-26（新增登记）：历史数字阈值转配置

- 裁决：5w / 200w / 90% / 15 天 / 80% 一律为 `exampleOnly: true` 的历史示例值，非产品承诺、非 SLA、非门禁常量。
- 新增 `config/threshold-policy.yaml`：金额 / 风险 / 频次三维；滚动 30 天窗口防拆单；授权上限取最高风险因子；未准入供应商或超出预批准条款不得自主执行；例外须限金额 / 品类 / 时限并事后复盘；配置变更走 PR、版本 bump、回归评测与 owner 批准。
- 历史数字不从原报告正文删除——它们是历史材料证据；但在正文和新增 YAML 中统一标 `exampleOnly: true` / “历史示例值，非承诺”，并指向 `threshold-policy.yaml` 为真源。脚本校验的是**标注与指针**，不是删除历史证据。
- `DECISION-REGISTER.md` 新增 D-26，状态 `Landed`（配置真源 + 本地守护已可验）；owner 为“采购域 TL（本轮用户授权；实名审批待补）”。

### 5.5 D-27（新增登记 → 后续 L3 接入已落地）：CI 三入口判据集合

> **状态更新（2026-11-29，用户授权 L3 后落地）**：本节原始裁决为「不接入」，随后用户明确授权按 D-11 四入口一致流程接入，已实际落地。以 `DECISION-REGISTER.md` D-27 的 `Landed` 状态与 `D19-D24-Owner裁决材料化汇总附件.md` §5 为准；以下保留原始论证作为决策追溯，不作为当前态。

- **原始裁决（已 superseded）**：本轮不接入；`FULL_GATE_KEYS`、A10.16 黑名单与三入口源码保持原样，新增脚本以 monitor 模式落地。
- **最终落地**：`tools/check_procura_alignment.py` 的 `GATE_KEYS` 13→15、`FAST_GATE_KEYS` 7→8、`CI_PROCURA_STEP_MIN` 8→14（实际 CI ProcuraAI blocking step 12→14），新增 `ownerRulingGate` / `ownerRulingProbe` 并同步 `GATE_CMD_RE` / `_cmd_key`；`.github/workflows/ci.yml` +2 blocking step，`scripts/check.sh` G0 +1 快反馈，`check-procura-ci.sh` +2 命令；`--sync-manifest` 探针 160→163；主门禁补 3 条 A10.17 注入必红反证，本地守护 `--self-test` 7/7 命中。
- **文案纪律**：改动文件不使用 A10.16 黑名单精确串；不在能力码 / G 卡层面引入新口径。
- `DECISION-REGISTER.md` D-27 状态 `Landed`（实名会签仍为前四项外部依赖，不因此项落地而伪造）。

## 6 落地文件清单

- 新增：`doc/ai-product/procuraAI/config/control-rule-registry.yaml`
- 新增：`doc/ai-product/procuraAI/config/metric-governance-registry.yaml`
- 新增：`doc/ai-product/procuraAI/config/threshold-policy.yaml`
- 新增：`doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py`
- 修改：`doc/ai-product/procuraAI/D19-D24-Owner裁决材料化汇总附件.md`
- 修改：`doc/ai-product/procuraAI/decisions/business-identity-mounting-adr-draft.md`
- 修改：`doc/ai-product/procuraAI/decisions/DECISION-REGISTER.md`
- 修改：`doc/ai-product/procuraAI/D24内控体检候选规则扩展附件-业财解耦与职责分离.md`
- 修改：`doc/ai-product/procuraAI/指标字典治理规则附件-口径Owner与字典真源.md`
- 修改原报告：`/Users/renhui.trh/梅山工作/采购产品方案提炼与procuraAI完善建议-2026-11-28.md`
- 新增设计文档：`docs/superpowers/specs/2026-11-29-procuraai-owner-rulings-final-design.md`

## 7 验证计划

1. `python3 doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py` 正常态 PASS。
2. `python3 doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py --self-test` 注入反证全部 FAIL（脚本自身汇总为 0）。
3. `python3 tools/check_procura_alignment.py` fresh 10/10 PASS，exit=0；`--self-test` 163/163 注入负向探针全部转红。
4. D-27 L3 接入后 `git diff` 核验：`FULL_GATE_KEYS` / `ci.yml` / `check.sh` / `check-procura-ci.sh` 四入口同步且无遗漏，A10.16 黑名单精确串 0 命中；不新增 `outputs/procuraAI-*.md`。三入口源码在原始裁决阶段为零改动，L3 授权后按 D-11 四入口一致流程统一变更。
5. 本轮改动到的 Markdown 文件 frontmatter 补合法值：`status: Restricted`、`layer`（decision / governance / delivery）、`truth-for`、`updated-on: 2026-11-29`，避免新增 frontmatterGate 违规；仓库中既有的 54 条 frontmatter 问题属于历史基线，不在本轮修复范围，不伪造“全族已合规”。
6. 提交、merge、push 后按 `git cat-file -e origin/dev:<path>` 逐文件核对远端存在性。

## 8 外部依赖收敛结论（2026-11-29 全部闭合）

用户 2026-11-29 裁决取消四角色实名会签，并要求把原外部依赖落地。收敛方式均**不伪造外部事实**：

- D-02 四角色实名会签（姓名 / 日期 / 证据来源）：**按用户裁决取消**，不设会签栏，五节状态收敛 `Landed`。
- 企业 ER 库编号对齐：**项目内编号即正式生效编号**（`PROC-IC-01`～`11`，`numbering.status: Landed`），不设企业 ER 外键、不预填虚构 ID。
- 指标基线数值：**采集机制生效、数值运行期产出**（`shadowCollectionPolicy` 转 `Landed`，≥2 周期 / ≥200 条 / P50+P90）；`baselineStatus` 保持 `NOT_DETERMINABLE`，不预置数值。
- 阈值冻结档位：**用户授权冻结初始档位**（`frozenThresholds` 转 `Landed` / `effective: true`，50000/2000000/0.90/15/0.80），非对客 SLA / 非门禁常量，后续调整走 changeControl。
- D-27 接入：已 `Landed`，按 D-11 四入口一致流程完成，主门禁 10/10 PASS、`--self-test` 163/163 反证、本地守护 10/10，已 push `origin/dev`。
- 仍属运行期工作（非文档待办）：按生效的采集策略执行 Shadow 双跑并产出 P50/P90 数值；档位调整走 PR / 版本 bump / 回归评测 / owner 批准。
