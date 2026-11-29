# procurement/owner-ruling-drafts Specification

## Purpose
为 procuraAI 文档族 D-19…D-24 尚未闭合的 owner 裁决提供可逐项签核的推荐草案能力，统一记录证据、推荐、风险与真源锚点，并在 owner 签署前保持状态诚实与门禁边界不变。

## Requirements

### Requirement: 五项裁决材料齐全且字段统一

裁决材料 SHALL 覆盖 D-21 ID 语义、D-24 五条候选入 M2 与编号、指标口径 owner 与基线、历史数字阈值转配置、CI 三入口判据集合接入五项；每项至少包含状态、owner、推荐裁决、未闭合风险、真源锚点、待裁决动作、会签栏七个字段。

#### Scenario: owner 打开材料即可逐项签核
- **WHEN** owner 打开裁决材料汇总附件
- **THEN** 五项裁决均存在且各自显示七个字段，状态为 `Draft / 待 owner 批准`，owner 未指派时写“未指派”

#### Scenario: 缺字段不得视为可签核
- **WHEN** 任一裁决项缺少七字段之一
- **THEN** 该项被标记为未完成，且不得被表述为已通过评审或已冻结

### Requirement: 状态诚实采用 fail-closed

裁决材料 MUST NOT 修改 `DECISION-REGISTER.md` 中 D-19…D-24 的 `Proposed` 状态，MUST NOT 代 owner 勾选原有裁决栏，MUST NOT 写入 owner 签名、法务结论或规则编号；无法确认的结论 MUST 保持“待 owner 批准”。

#### Scenario: 原有勾选栏保持空白
- **WHEN** 裁决材料在 D-21 ADR 与 D-24 附件中加入推荐指针
- **THEN** 原 owner 勾选栏未被勾选，相关决策状态仍为 `Proposed`

#### Scenario: 未授权结论不得出现
- **WHEN** 材料需要填写 owner、规范编号或阈值冻结值
- **THEN** 字段写“未指派 / 待 owner 分配 / 待 owner 冻结”，不得出现具体人名、编号或数值

### Requirement: 历史数字统一阈值化

裁决材料对金额分级、比例、接入周期等历史数字 MUST 统一标注为“owner 可配置示例值 / 非承诺”，且 MUST NOT 写入门禁常量、契约字段或对外 SLA。

#### Scenario: 历史数字不作为承诺
- **WHEN** 材料引用 5w / 200w / 90% / 15 天 / 80% 等历史值
- **THEN** 每项均带“owner 可配置示例值 / 非承诺”标记，且门禁常量与对外 SLA 未出现这些值

#### Scenario: 阈值冻结前不得自动生效
- **WHEN** owner 尚未冻结金额档位与比例阈值
- **THEN** 对应候选规则只作人工线索，不自动选择寻源方式、不改审批层级

### Requirement: 真源锚点与交叉引用可追溯

每项推荐裁决 SHALL 指向可定位的仓库真源路径与行号，或显式标记“待补真源”；新增汇总附件 MUST 与既有 D-21 ADR、D-24 候选附件、指标字典治理附件建立双向指针，且不复制、不改写其计算口径与正文结论。

#### Scenario: reviewer 可定位一处裁决依据
- **WHEN** reviewer 查看任一推荐裁决
- **THEN** 能定位到至少一个真源锚点或“待补真源”标记，并找到对应既有附件的指针

#### Scenario: 指针不冒充新真源
- **WHEN** 汇总附件引用既有附件的指标定义或规则条件
- **THEN** 既有附件正文未被重写，汇总附件只提供推荐裁决与指向

### Requirement: CI 三入口判据集合保持不变

裁决材料与配套文档 MUST NOT 修改 `FULL_GATE_KEYS`、A10.16 黑名单、`.github/workflows/ci.yml`、`scripts/check.sh` 与 `check-procura-ci.sh` 的判据集合；对“是否接入 CI” MUST 给出“本轮不接入、另按 D-11 四入口一致流程立项并做注入必红反证”的推荐。

#### Scenario: 门禁常量与三入口未被改写
- **WHEN** 对本 change 执行本地确定性复核
- **THEN** `FULL_GATE_KEYS`、A10.16 黑名单与三入口判据集合与基线一致

#### Scenario: 注入缺项必须转红
- **WHEN** 从汇总附件删除任一裁决项，或把推荐值写成已冻结数值
- **THEN** 本地确定性复核转红并指出具体缺失项或被篡改字段

### Requirement: 原报告同步更新

原分析报告 SHALL 增加本轮落地章节、更新 `landing_status` 与未决项说明，并指向新增汇总附件及对应产物；既有历史章节与历史快照 MUST 保持不变。

#### Scenario: 读者从原报告可找到裁决材料
- **WHEN** 读者打开原分析报告
- **THEN** 能读到本轮落地章节、`landing_status` 更新与新增附件指针，且既有历史章节未被改写
