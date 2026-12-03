# procurement/poc-evidence-matrix Specification

## Purpose
TBD - created by archiving change procuraai-poc-evidence-2026. Update Purpose after archive.

## Requirements

### Requirement: 逐决策三态登记
证据矩阵 SHALL 对每条决策登记三态之一：已落地（Landed）、外部依赖阻塞（Blocked）、可骨架 POC（Skeleton），并为每态附机器可验证证据或明确阻塞方。

#### Scenario: 已落地决策带证据
- **GIVEN** Finance ACL（D-05）已落地
- **WHEN** 生成证据矩阵
- **THEN** 该决策标为已落地，并附源码路径、测试数、门禁结果证据

#### Scenario: 外部依赖决策标注阻塞方
- **GIVEN** 某决策依赖法务或财务输入
- **WHEN** 生成证据矩阵
- **THEN** 该决策标为外部依赖阻塞，并注明阻塞方与所需最小输入

### Requirement: 双证据链
对已执行的真实写链路 POC，矩阵 SHALL 同时登记 HTTP 层证据与数据库直查证据，不得以单一 2xx 作为成功判定。

#### Scenario: 风险告警写链路
- **GIVEN** 风险告警创建返回 200 且获得 ID
- **WHEN** 登记证据
- **THEN** 同时登记 HTTP 响应 ID 与 MySQL 直查同 ID 的字段一致性

### Requirement: fail-closed 负向证据
矩阵 SHALL 登记已通过的负向探针：无凭证 401、只读 token 写 403、跨租户空数据、供应商缺失导致 PO fail-closed；并如实标注未验证/不可伪造项。

#### Scenario: 负向探针登记
- **GIVEN** 只读 token 对写接口返回 403
- **WHEN** 登记证据
- **THEN** 矩阵记录该探针及其结论，且不将其夸大为正向功能完成

### Requirement: 外部依赖最小输入材料包
材料包 SHALL 对每项外部依赖列出：责任方、所需最小输入、当前卡点、输入到位后的落地路径，不得代责任方伪造结论。

#### Scenario: 材料包不伪造
- **GIVEN** 某项依赖压测报告
- **WHEN** 生成材料包
- **THEN** 该项标注为待压测方提供，不填写虚构的压测数值

### Requirement: 报告落盘位置合规
证据矩阵与材料包 SHALL 落在 `docs/evidence/`，不落在 `outputs/procuraAI-*.md`，以避免触发 A10.27 报告索引门禁；Verify 报告 SHALL 落在 `docs/superpowers/reports/`（Comet `verification_report` 单一 artifact slot）。

#### Scenario: 落盘位置
- **GIVEN** A10.27 扫描 outputs/procuraAI-*.md
- **WHEN** 选择报告路径
- **THEN** build 阶段的证据矩阵与材料包写入 docs/evidence/，Verify 报告写入 docs/superpowers/reports/，均不新增 outputs 下的 procuraAI 报告
