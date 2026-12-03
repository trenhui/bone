# Delta Specification: procurement/category-classification-skeleton

G10 品类分类的**纯 domain 规则骨架**。本能力刻意不接入 AI 模型、不登记能力码、不进评测集、不进 CI 判据集合；仅为「冻结前工程只做 rules_only 骨架」的合规落点（D-16）。

## ADDED Requirements

### Requirement: 唯一命中给出品类建议
当输入关键词集合在规则表中**恰好命中一个**品类时，系统 SHALL 返回该品类的建议结果，并携带命中的规则标识与证据引用。

#### Scenario: 唯一命中
- **GIVEN** 规则表含「办公用品→办公耗材」唯一映射
- **WHEN** 以关键词「打印纸」请求品类建议
- **THEN** 返回建议态，suggestedCategory 为办公耗材，命中规则标识非空，证据引用非空

### Requirement: 多品类歧义回落
当输入关键词集合命中**两个或以上**品类时，系统 SHALL 回落为歧义态，不选定任何单一品类，并列出所有候选。

#### Scenario: 歧义回落
- **GIVEN** 规则表含「办公用品→办公耗材」与「IT→电子设备」两条映射
- **WHEN** 以同时命中两者的关键词请求
- **THEN** 返回歧义态，suggestedCategory 为空，候选列表包含全部命中品类

### Requirement: 无命中与空白 fail-closed
当关键词集合为空、全空白或无任何规则命中时，系统 SHALL 返回不可判定态，**不得**臆造品类。

#### Scenario: 空白输入
- **GIVEN** 关键词为空字符串或全空白
- **WHEN** 请求品类建议
- **THEN** 返回不可判定态，suggestedCategory 为空，不出域

#### Scenario: 无命中
- **GIVEN** 关键词「不存在的品类词」无任何规则命中
- **WHEN** 请求品类建议
- **THEN** 返回不可判定态，suggestedCategory 为空

### Requirement: 双标识与缺标识不出域
建议结果 SHALL 同时携带规则标识与证据引用（双标识）。若任一标识缺失，结果 SHALL 保持不可判定态，不得作为可出域建议。

#### Scenario: 缺证据引用
- **GIVEN** 某规则命中但证据引用为空
- **WHEN** 请求品类建议
- **THEN** 返回不可判定态，不作为可出域建议

### Requirement: 骨架边界约束
本能力 SHALL NOT 以任何形式声明 AI 效果达标、SHALL NOT 登记为 D3-v2 §1.1 的能力码、SHALL NOT 进入评测集或 CI 判据集合。

#### Scenario: 不挂能力码
- **GIVEN** D3-v2 §1.1 定义八码且 D-20 禁止增第九码
- **WHEN** 检查本骨架产物
- **THEN** 不出现新增能力码枚举、不出现 evalset 条目、不出现 CI 判据变更
