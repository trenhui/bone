---
comet_change: procuraai-finance-acl-runtime
role: technical-design
canonical_spec: openspec
---

# Design：Finance 跨域 ACL 运行期触发

## Context

见 `proposal.md`。当前 `bone-procurement-fulfillment` 已有 `FinanceAclPort`（默认 `isAvailable()=false`）、`FailClosedAclAdapters.FinanceStub` 与 `InvoiceSubmissionApplicationService.applyFinanceResult(...)`，但没有任何运行期入口调用它；`procurement/invoice-submission` 规格仍写「端口预留、运行期不触发」。一期边界只启用跨单元 Outbox/Inbox，不引入 broker；Finance 结论以签名 Webhook 进入采购域是可联调的最小形态。

## Goals / Non-Goals

**Goals:**

- 让 Finance `InvoiceMatched` 结论可在运行期经认证入口触发回写，且全程 fail-closed。
- 把「语法回执 ≠ 业务接受」「采购域不裁决匹配」从测试夹具约束变成生产入口约束。
- 用测试与源码双证据支撑 D-05 从 `Accepted + 外部依赖` 收敛为 `Landed`。

**Non-Goals:**

- 不接生产 MQ / broker，不新增 `t_proc_*` DDL 或迁移脚本，不执行生产库操作。
- 不改 CI 三入口判据集合，不新增权限种子或能力码。
- 不做评测转正、真实模型接入、法务/财务结论或压测数值冻结。

## Decisions

1. **入口采用签名 Webhook，而不是轮询或直连 Finance 库**：在 `bone-procurement-fulfillment` 新增 `/api/v1/procurement/finance/inbound/invoice-match` 端点，接收原始报文 + HMAC-SHA256 签名头 + 租户头；密钥来自配置 `bone.procurement.finance-acl.secret`，空值或未配置时适配器一律不可用。端点默认由 `bone.procurement.finance-acl.enabled=false` 关闭，仅在联调/部署显式开启后可用。
   - 备选：直接调用 Finance API 拉取结论。放弃，因为会形成跨库依赖并违反 ACL 边界；备选：生产 MQ，放弃，一期无 broker（T11 设计储备）。
2. **验签与租户判定放在基础设施适配器**：扩展 `FinanceAclPort`，新增 `verifyAndDecode(rawBody, signature, expectedTenant)` 返回 `Optional<FinanceMatchEvent>`；验签失败、租户不一致、事件体不可解析或 matchStatus 未知时返回 empty，应用服务不得回写。保留 `isAvailable()` 默认 false 作为旧实现的兼容基线。
   - 备选：在 Controller 里直接验签。放弃，会把安全逻辑绑在 Web 层，违反分层且无法在领域测试中复用。
3. **幂等复用现有 `finance_event_id` 字段**：`InvoiceSubmission` 已有 `financeEventId`；应用服务在回写前按 `(tenant_id, finance_event_id)` 判定是否已处理，已处理则直接返回，不重复推进状态机、不重复生成 IR 例外。
   - 备选：新增事件台账表。放弃，属 L3 DDL，超出本 change 非目标。
4. **状态迁移只由事件结论驱动**：在 `InvoiceStatus` 迁移表补 `MATCH_PENDING --invoice_matched--> MATCHED`、`MATCH_PENDING --exception_raised--> BLOCKED`；`MATCHED` 才置 `MATCHED`，`EXCEPTION`/`REVIEW` 置 `BLOCKED` 并调用 `IrExceptionService` 生成/更新例外。保持 `BLOCKED` 表只有 `exception_raised→BLOCKED`、无 `released` 事件，采购侧 `rejectProcurementRelease()` 仍是无放行入口；语法回执只走既有 `finance_ack` 迁移到 `MATCH_PENDING`。application 层通过状态机 `transition(...)` 落地迁移，不在通用表暴露放行。
   - 备选：让采购侧提供人工放行兜底。放弃，越过 PA-04 红线且 ADR-06 已撤销自动归档。
5. **测试分层**：领域状态机测试 + 应用服务负向测试（无签名/错租户/重复事件/不可用/未知状态）+ Controller 契约测试（请求体冒名 `vendor_id` 被拒）+ 架构测试（不直连 domain repository、不绕过 ACL）。联调以采购 reactor `test` + procuraAI 门禁 + 真实端点注入事件为验收证据。

## Risks / Trade-offs

- **Webhook 端点默认关闭** → 生产需显式开启并配置密钥；这是 fail-closed 设计，不视为未实现。部署清单须记录，不写入代码默认值。
- **HMAC 密钥轮换** → 本轮只支持单一配置密钥；轮换需重启，后续另立 change。禁止把密钥写入仓库、日志或响应。
- **幂等仅依赖发票上的 `finance_event_id`** → 同一事件若指向不同发票会分别回写；事件与发票的业务键绑定由签名报文内的 `invoiceNo` + `vendorPartyId` 校验保证，跨租户/跨供应商一律拒绝。
- **进程内幂等与持久化** → 复用现有 repository 字段，重启后仍可去重；不引入额外表。

## Migration Plan

无数据库迁移。实现顺序：领域端口与事件对象 → 基础设施验签适配器 → 应用服务幂等与回写 → Web 端点与条件装配 → 测试与联调。回滚为撤销本 change 源码改动并把配置开关恢复默认关闭，不涉及数据回滚。

## Open Questions

（无。密钥来源与开关默认值已按 fail-closed 固定；生产部署的密钥注入属于运维配置，不改变本 change 的行为契约。）
