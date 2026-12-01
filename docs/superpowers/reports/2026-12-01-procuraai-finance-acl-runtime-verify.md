---
comet_change: procuraai-finance-acl-runtime
role: verification-report
canonical_spec: openspec
---

# Verification Report: procuraai-finance-acl-runtime

## Summary

| 维度 | 结果 |
|---|---|
| Completeness | 11/11 任务完成；2 条需求（1 ADDED + 1 MODIFIED）覆盖 |
| Correctness | 2/2 需求已实现；8/8 场景有实现与测试证据 |
| Coherence | 设计决策全部遵循；无重大模式偏差 |
| 独立审查 | 两轮独立审查，发现 5 项问题全部处理（4 项修复 + 1 项实证驳回） |
| 构建/门禁 | 采购 reactor 585 例 0 失败；procuraAI 主门禁 10/10 exit=0 |

## 验证证据

- 履约模块：91 例 0 失败（含 9 新增/更新测试类）。
- 采购 reactor：585 例 0 失败 0 错误 0 跳过（`mvn -o -f bone-apps/bone-procurement/pom.xml test`）。
- Build Runtime 检查：`comet guard procuraai-finance-acl-runtime build --apply -- env JAVA_HOME=... mvn ... test` ALL CHECKS PASSED。
- 文档门禁：`python3 tools/check_procura_alignment.py` 10/10 exit=0（D-05 更新后复跑）。
- 端到端联调（`FinanceMatchE2ETest` 6 场景，真实 HMAC 验签 + MockMvc HTTP）：合法回写一次、伪造签名零回写、跨租户丢弃、重复幂等、EXCEPTION 仅 IR 例外、未知状态零回写。
- 幂等边界（`FinanceMatchApplicationServiceTest.replayingOldEventAfterNewerEventDoesNotWriteAgain`）：EXCEPTION(E1)→REVIEW(E2)→重放 E1，状态机拒绝旧事件、零 save。

## 需求实现映射

- ADDED「Finance INBOUND 事件 fail-closed 接入」：`FinanceAclPort.verifyAndDecode`/`FinanceMatchEvent`、`FinanceAclAdapter`（HMAC-SHA256 + 租户一致 + 字段白名单 + 状态枚举）、`FinanceMatchInboundService`、`receiveFinanceMatch`（租户锚定 + event_id 幂等 + 状态机迁移）。
- MODIFIED「采购域只提交只回写，不裁决匹配（PA-04/M5-6）」：`InvoiceStatus` 补 `MATCH_PENDING→MATCHED/BLOCKED`，`BLOCKED` 无放行口、`applyFinanceResult` 委托安全入口、`rejectProcurementRelease`、EXCEPTION/REVIEW 只生成 IR 例外。

## 场景覆盖（8/8）

合法签名回写、验签失败丢弃、跨租户丢弃、重复事件零副作用、Finance 不可用保持待态、采购域越权放行拒绝(31505)、Finance 回写、语法回执只到 MATCH_PENDING(31506)。

## 独立审查处理

1. [Critical 已修] `applyFinanceResult` 曾无条件 `setStatus(MATCHED)` 绕过验签/幂等/状态机 → 委托 `receiveFinanceMatch`。
2. [Important 已修] 未种子权限码 → 复用 `procurement:fulfillment:write`。
3. [Important 已修] IR 例外 exceptionNo 撞唯一键 → exceptionNo 带 eventId + exceptionCode 固定 `MATCH_EXCEPTION` + 截断 64。
4. [Important 已修] 测试预置 eventId 假绿 + 成功回显实体 → 真实连续两次调用 + Webhook 零数据回显。
5. [Important 实证驳回] "EXCEPTION→REVIEW 后重放旧 E1 会重复 save" → 实测证明 `canTransition(BLOCKED, invoice_matched)=false` 挡住，零副作用；已加回归测试。

## 可接受偏差

- `IrExceptionService.raise` 复用例外时不更新 `matchStatus`（既有行为）：EXCEPTION→REVIEW 后台账仍标记首次 EXCEPTION。属既有服务语义，不在本 change 范围；例外状态与放行边界不受影响。
- Webhook 为系统间对账入口，采用单密钥配置且不支持热轮换（设计已记录，轮换另立 change）。

## 最终结论

无 CRITICAL / WARNING。所有适用检查通过，可进入 Archive。
