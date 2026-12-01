# Spec Delta

## ADDED Requirements

### Requirement: Finance INBOUND 事件 fail-closed 接入
系统 MUST 只接受经过验签且租户匹配的 Finance 匹配结果事件；验签失败、租户不一致、来源未知或事件体不可解析时，系统 MUST 丢弃事件、保持发票 `MATCH_PENDING`，不得推断匹配通过或生成放行记录。
系统 MUST 以 `(tenant_id, event_id)` 作为事件幂等键，同一事件重复送达不得产生第二条状态回写或第二条 IR 例外。

#### Scenario: 合法签名与租户的匹配结果被回写
- **WHEN** 收到签名有效、`tenant_id` 与发票归属一致的 `InvoiceMatched(match_status=MATCHED)`
- **THEN** 系统把对应发票状态回写为 `MATCHED`，并记录事件 ID 与回写时间

#### Scenario: 验签失败被丢弃且保持待态
- **WHEN** 收到 HMAC 签名无效或缺失的 `InvoiceMatched` 事件
- **THEN** 系统丢弃事件、发票保持 `MATCH_PENDING`，不产生放行或例外记录

#### Scenario: 跨租户事件被丢弃
- **WHEN** 事件的 `tenant_id` 与发票归属租户不一致
- **THEN** 系统丢弃事件、零数据回显，发票状态不变

#### Scenario: 重复事件不产生重复副作用
- **WHEN** 同一 `(tenant_id, event_id)` 的 `InvoiceMatched` 事件被重复送达
- **THEN** 系统只保留一次状态回写与一条 IR 例外（如适用），不重复推进状态机

#### Scenario: Finance 不可用时保持待态
- **WHEN** Finance ACL 端口不可用或未返回有效结论
- **THEN** 发票保持 `MATCH_PENDING`，系统不推断匹配通过

## MODIFIED Requirements

### Requirement: 采购域只提交、只回写，不裁决匹配（PA-04 / M5-6）
系统 MUST 保证采购域不提供发票匹配放行接口。`MATCHED` / `BLOCKED` 状态只由 Finance 的 `InvoiceMatched` 事件在运行期通过 fail-closed ACL 回写；采购域不得自行把 `BLOCKED` 改为 `MATCHED`，`EXCEPTION` / `REVIEW` 只生成或更新 IR 例外，不放行。

#### Scenario: 采购域越权放行被拒绝
- **WHEN** 有人通过采购接口尝试把 `BLOCKED` 发票改为 `MATCHED`
- **THEN** 系统返回错误码 `31505`，发票状态保持不变

#### Scenario: Finance 匹配结果回写
- **WHEN** 运行期收到 `FinanceAclPort` 的有效 `InvoiceMatched` 事件（match_status=MATCHED/EXCEPTION/REVIEW）
- **THEN** 系统按事件结果回写发票状态，EXCEPTION/REVIEW 只生成或更新 IR 例外，不放行

#### Scenario: Finance 不可用时保持待态（M5-11）
- **WHEN** `InvoiceMatched` 事件未到达（Finance 不可用）
- **THEN** 发票保持 `MATCH_PENDING`，系统不推断匹配通过
