---
change: procuraai-finance-acl-runtime
design-doc: openspec/changes/procuraai-finance-acl-runtime/design.md
base-ref: 899dffb8b69096c5ca3a737554ac8ee2ce8004a7
---

<!-- comet-task-authority: openspec/changes/procuraai-finance-acl-runtime/tasks.md -->

# Finance ACL 运行期触发 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: 使用 superpowers:executing-plans 逐任务实施。步骤用 `- [ ]` 跟踪。

**Goal:** 让 Finance `InvoiceMatched` 结论经签名 Webhook 在运行期 fail-closed 回写采购发票，闭合 D-05/R-5，采购域不越权裁决匹配。

**Architecture:** 在 `bone-procurement-fulfillment` 扩展 `FinanceAclPort`（验签+解码事件对象），基础设施实现 HMAC 验签适配器并条件装配（默认 fail-closed 桩），应用服务加幂等回写入口并复用状态机迁移，Web 层新增默认关闭的签名端点。

**Tech Stack:** Java 21 / Spring Boot 3.5 / bone-metadata-sdk / JUnit5 + Mockito / HMAC-SHA256（JDK 原生）。

**Spec:** `openspec/changes/procuraai-finance-acl-runtime/{proposal.md,design.md,specs/procurement/invoice-submission/spec.md,tasks.md}`

## Global Constraints

- 分层：`adapter → application → domain ← infrastructure`；Controller 禁直注 domain repository/service。
- 持久化只用 bone-metadata-sdk；本 change 不新增 DDL、不改 `t_proc_*`、不改 CI 判据集合。
- `@Column` 驱动的 SDK 实体：不改 record 签名即无需 clean；改端口签名后相关模块须 `clean test`。
- 租户与审计：事件租户必须与登录态/发票归属一致；请求体自报 `tenant_id`/`vendor_id` 不作为权威。
- fail-closed：无签名/验签失败/未知状态/租户不一致/Finance 不可用 → 丢弃，发票保持 `MATCH_PENDING`，不生成放行或例外。
- 幂等键 `(tenant_id, event_id)` 复用 `InvoiceSubmission.financeEventId`，重复事件零副作用。
- 采购域无放行入口；`BLOCKED→MATCHED` 只能由 Finance 事件经 application 专用方法。
- 密钥 `bone.procurement.finance-acl.secret` 不入仓库/日志/响应；端点默认 `enabled=false`。
- 改 Java 后执行 `mvn spotless:apply`（模块级离线）。

## Review Focus

- 缺签名/伪造签名事件不得回写、不得推断匹配通过 → Task 2.1/3.1 测试覆盖。
- 跨租户/跨供应商事件（含请求体冒名 tenant/vendor）必须丢弃且零数据回显 → Task 2.1/4.1。
- `(tenant,event_id)` 重复送达不得产生第二条状态回写或第二条 IR 例外 → Task 3.1。
- 语法回执（997/999）只推进到 `MATCH_PENDING`，不得置 `MATCHED` → Task 1.2/3.3。
- `EXCEPTION`/`REVIEW` 只生成/更新 IR 例外并置 `BLOCKED`，采购侧不得放行 → Task 3.2/3.3。

---

### Task 1: 领域端口与事件对象 <!-- comet-task-ref:37f59900-0352-456d-a1bd-0c3609a35b28 -->

**Files:**
- Modify: `bone-apps/bone-procurement/bone-procurement-fulfillment/src/main/java/com/bone/procurement/fulfillment/domain/port/FinanceAclPort.java`
- Create: `.../src/test/java/.../domain/port/FinanceAclPortTest.java`

**Interfaces:**
- Consumes: 无。
- Produces: `record FinanceMatchEvent(Long tenantId, String invoiceNo, String vendorPartyId, String matchStatus, String eventId)`（嵌套在 `FinanceAclPort`）；`Optional<FinanceMatchEvent> verifyAndDecode(String rawBody, String signature, String expectedTenant)`（default 返回 empty）；保留 `default boolean isAvailable() = false`。

**Step 1: 写失败测试** `FinanceAclPortTest`：未知 `matchStatus`（如 `"UNKNOWN"`）与空报文 `""` 经默认端口 `verifyAndDecode` 返回 `empty`。
**Step 2: 跑测试确认失败** `mvn -o -f bone-apps/bone-procurement/pom.xml -pl bone-procurement-fulfillment -am test -Dtest=FinanceAclPortTest -DfailIfNoTests=false`，期望编译失败（方法不存在）。
**Step 3: 实现端口** 在 `FinanceAclPort` 增加嵌套 record `FinanceMatchEvent` 与 `default verifyAndDecode(...)` 返回 `Optional.empty()`；`isAvailable()` 保持默认 false。
**Step 4: 跑测试确认通过** 同 Step 2 命令，期望 PASS。
**Step 5: 提交** 精确 add 端口与测试文件，提交（`feat(procuraai): add Finance ACL event port`）。

### Task 2: 状态机迁移 <!-- comet-task-ref:ad7ce709-79ca-48a3-b1fd-d666b7c09748 -->

**Files:**
- Modify: `.../domain/model/invoice/InvoiceStatus.java`
- Modify: `.../src/test/java/.../domain/model/FulfillmentStatusMachineTest.java`

**Interfaces:**
- Consumes: 无。
- Produces: `MATCH_PENDING --invoice_matched--> MATCHED`、`MATCH_PENDING --exception_raised--> BLOCKED`；`BLOCKED` 表保持仅 `exception_raised→BLOCKED`（无 released）。

**Step 1: 写失败测试** 在 `FulfillmentStatusMachineTest` 增：`canTransition(MATCH_PENDING, invoice_matched)=true`、`canTransition(MATCH_PENDING, exception_raised)=true`、`canTransition(BLOCKED, invoice_matched)=false`（BLOCKED 不可自行回写）。
**Step 2: 跑测试确认失败** `-Dtest=FulfillmentStatusMachineTest`，期望前两条断言失败。
**Step 3: 改迁移表** `InvoiceStatus` 的 `t.put(MATCH_PENDING, Map.of(Event.invoice_matched, MATCHED, Event.exception_raised, BLOCKED))`，BLOCKED 行不动。
**Step 4: 跑测试确认通过** 同 Step 2，期望 PASS。
**Step 5: 提交**。

### Task 3: 验签适配器 <!-- comet-task-ref:fe94337d-2559-4170-9c89-e0cd2e2c7b3f -->

**Files:**
- Create: `.../infrastructure/FinanceAclAdapter.java`
- Create: `.../src/test/java/.../infrastructure/FinanceAclAdapterTest.java`

**Interfaces:**
- Consumes: `FinanceAclPort.verifyAndDecode` / `FinanceMatchEvent`（Task 1）。
- Produces: `FinanceAclAdapter implements FinanceAclPort`，构造注入 `@Value("${bone.procurement.finance-acl.secret:}") String secret`；覆写 `isAvailable()`（secret 非空）与 `verifyAndDecode`（HMAC-SHA256 校验 + 租户一致 + JSON 白名单字段 + matchStatus 枚举校验）。

**Step 1: 写失败测试** `FinanceAclAdapterTest`：注入固定密钥，构造合法签名报文（含 tenantId/invoiceNo/vendorPartyId/matchStatus=MATCHED/eventId）→ 返回对应事件；签名错误/缺签名/空密钥/租户不一致/未知 matchStatus → `empty`。
**Step 2: 跑测试确认失败** `-Dtest=FinanceAclAdapterTest`，期望编译失败（类不存在）。
**Step 3: 实现适配器** HMAC-SHA256 用 `Mac.getInstance("HmacSHA256")` + `MessageDigest.isEqual`（常量时间比较）；JSON 解析用 Jackson `ObjectMapper` 按白名单读取，缺字段/未知 status → empty；`expectedTenant` 与事件 tenantId 必须相等。
**Step 4: 跑测试确认通过** 同 Step 2，期望 PASS。
**Step 5: 提交**。

### Task 4: 条件装配 <!-- comet-task-ref:d9173771-3b98-488f-9028-5870857df9ad -->

**Files:**
- Modify: `.../infrastructure/FailClosedAclAdapters.java`
- Create: `.../src/test/java/.../infrastructure/FinanceAclWiringTest.java`

**Interfaces:**
- Consumes: `FinanceAclAdapter`（Task 3）、`FailClosedAclAdapters.FinanceStub`（现有）。
- Produces: `FinanceStub` 加 `@ConditionalOnProperty(prefix="bone.procurement.finance-acl", name="enabled", havingValue="false", matchIfMissing=true)`；`FinanceAclAdapter` 加 `@ConditionalOnProperty(prefix="bone.procurement.finance-acl", name="enabled", havingValue="true")`，二者互斥且默认桩生效。

**Step 1: 写失败测试** `FinanceAclWiringTest`：用 `ApplicationContextRunner` 验证默认（无配置）注入 `FinanceStub`、`isAvailable()=false`；`bone.procurement.finance-acl.enabled=true` + secret 配置时注入 `FinanceAclAdapter`、`isAvailable()=true`。
**Step 2: 跑测试确认失败** `-Dtest=FinanceAclWiringTest`，期望断言失败（条件未加）。
**Step 3: 加条件装配注解** 按 Interfaces 在两个 bean 上标注，adapter 类上加 `@Component`。
**Step 4: 跑测试确认通过** 同 Step 2，期望 PASS。
**Step 5: 提交**。

### Task 5: 应用服务幂等回写入口 <!-- comet-task-ref:cba995bf-7fbf-44aa-bf66-d36a90181b4a -->

**Files:**
- Modify: `.../application/InvoiceSubmissionApplicationService.java`
- Create: `.../src/test/java/.../application/FinanceMatchApplicationServiceTest.java`

**Interfaces:**
- Consumes: `FinanceMatchEvent`（Task 1）、`InvoiceStatus` 迁移（Task 2）、`applyFinanceResult`（现有私有入口改为被 `receiveFinanceMatch` 调用）。
- Produces: `InvoiceSubmission receiveFinanceMatch(Long tenantId, FinanceMatchEvent event)`：校验 `event.tenantId()==tenantId`、验供应商归属 `findByDedupKey`，若 `financeEventId` 已等于 `event.eventId()` 则直接返回（幂等），否则按状态机迁移写状态并记 `financeEventId`。

**Step 1: 写失败测试** `FinanceMatchApplicationServiceTest`：MATCHED/EXCEPTION/REVIEW 三种状态分别回写为 MATCHED/BLOCKED/BLOCKED；同一 eventId 重复调用只有一次状态变更（用 Mockito verify repository.save 次数=1）。
**Step 2: 跑测试确认失败** `-Dtest=FinanceMatchApplicationServiceTest`，期望编译失败。
**Step 3: 实现 receiveFinanceMatch** 严格按 Interfaces；租户/供应商不符抛 `VENDOR_SCOPE_FORBIDDEN`（31506 对应码以 FulfillmentErrorCodes 实际为准）；复用 `repository.findByDedupKey` 与 `InvoiceStatus.transition`。
**Step 4: 跑测试确认通过** 同 Step 2，期望 PASS。
**Step 5: 提交**。

### Task 6: IR 例外联动 <!-- comet-task-ref:19888949-0203-43c8-afce-38485e0268e5 -->

**Files:**
- Modify: `.../application/InvoiceSubmissionApplicationService.java`
- Create: `.../src/test/java/.../application/FinanceMatchIrExceptionTest.java`

**Interfaces:**
- Consumes: `receiveFinanceMatch`（Task 5）、`IrExceptionService`（现有）。
- Produces: `EXCEPTION`/`REVIEW` 时调用 `IrExceptionService` 生成/更新例外（口径沿用现有服务），发票置 `BLOCKED`；`MATCHED` 不生成例外。

**Step 1: 写失败测试** `FinanceMatchIrExceptionTest`：EXCEPTION/REVIEW 各生成一条例外且发票 `BLOCKED`；MATCHED 不生成例外；重复 eventId 不重复生成例外。
**Step 2: 跑测试确认失败** `-Dtest=FinanceMatchIrExceptionTest`，期望失败。
**Step 3: 实现联动** 在 `receiveFinanceMatch` 的 EXCEPTION/REVIEW 分支调用 `IrExceptionService`，其余不变。
**Step 4: 跑测试确认通过** 同 Step 2，期望 PASS。
**Step 5: 提交**。

### Task 7: 越权与越级负向 <!-- comet-task-ref:65c0c292-0209-4632-a9d1-4f3b46088f15 -->

**Files:**
- Modify: `.../src/test/java/.../application/InvoiceSubmissionApplicationServiceTest.java`

**Interfaces:**
- Consumes: `rejectProcurementRelease()`（现有）、`applySyntaxAck(...)`（现有）、`applyFinanceResult(...)`（现有）。
- Produces: 无新增生产代码；仅补负向断言。

**Step 1: 写失败测试** 在 `InvoiceSubmissionApplicationServiceTest` 增：`rejectProcurementRelease()` 抛 `31505`（PROCUREMENT_RELEASE_FORBIDDEN）；`applySyntaxAck` 后状态为 `MATCH_PENDING`（非 `MATCHED`，对应 31506 越级拒绝语义）；`applyFinanceResult` 在 `financeAcl.isAvailable()=false` 时不改状态。
**Step 2: 跑测试确认失败** `-Dtest=InvoiceSubmissionApplicationServiceTest`，期望新断言失败。
**Step 3: 修正代码（如需）** 仅当断言暴露真实缺陷时修生产代码，否则保留现有正确实现。
**Step 4: 跑测试确认通过** 同 Step 2，期望 PASS。
**Step 5: 提交**。

### Task 8: Webhook 端点与契约 <!-- comet-task-ref:76fe4b4f-d7cb-4adc-a07c-b62ea42430ae -->

**Files:**
- Create: `.../adapter/web/controller/FinanceMatchWebhookController.java`
- Create: `.../src/test/java/.../adapter/web/controller/FinanceMatchControllerContractTest.java`

**Interfaces:**
- Consumes: `FinanceAclPort.verifyAndDecode`（Task 1/3/4）、`InvoiceSubmissionApplicationService.receiveFinanceMatch`（Task 5）。
- Produces: `POST /api/v1/procurement/finance/inbound/invoice-match`，`@ConditionalOnProperty(prefix="bone.procurement.finance-acl", name="enabled", havingValue="true")`，`@PreAuthorize("hasAuthority('procurement:fulfillment:write')")`，接收原始 body + `X-Finance-Signature` 头 + `X-Tenant-Id` 头；返回 `ApiResponse<?>`，零数据回显。

**Step 1: 写失败测试** `FinanceMatchControllerContractTest`：无权限 403、无/错签名 200 但发票状态不变且响应无业务数据、合法签名 200 且回写一次；请求体冒名 `tenant_id`/`vendor_id` 不生效。
**Step 2: 跑测试确认失败** `-Dtest=FinanceMatchControllerContractTest`，期望编译失败。
**Step 3: 实现端点** 严格按 Interfaces；租户取登录态/头（`X-Tenant-Id`），不采信 body 自报字段；验签失败返回空成功响应（不泄露信息）。
**Step 4: 跑测试确认通过** 同 Step 2，期望 PASS。
**Step 5: 提交**。

### Task 9: 全量校验与联调 <!-- comet-task-ref:2b44344f-5689-4815-b8b7-33088122f32a --><!-- comet-task-ref:b01a0f3f-eae4-47ed-adde-61be0c6fb103 -->

**Files:** 无（验证任务）

**Step 1: 跑采购 reactor** `mvn -o -f bone-apps/bone-procurement/pom.xml test`，记录总数/失败数，期望全绿。
**Step 2: 跑 procuraAI 主门禁** `python3 tools/check_procura_alignment.py`，期望 exit=0、10/10。
**Step 3: 真实 HTTP 事件注入** 以合法签名事件 + 四类负向（错签名/跨租户/重复/未知状态）经端点注入，直查内存仓储确认：合法只回写一次、负向全部保持 `MATCH_PENDING`、EXCEPTION 只生成 IR 例外。记录响应与仓储快照。
**Step 4: 提交证据** 将测试数/门禁 RC/联调记录写入 change 目录的验证说明，提交。

### Task 10: D-05 状态收敛 <!-- comet-task-ref:22764541-7f81-485d-8af2-08194738ed16 -->

**Files:**
- Modify: `doc/ai-product/procuraAI/decisions/DECISION-REGISTER.md`

**Interfaces:**
- Consumes: Task 9 的测试与联调证据。
- Produces: D-05 状态从 `Accepted + 外部依赖` 更新为 `Landed`（附源码/测试/联调证据引用）。

**Step 1: 改状态** 按真实证据更新 D-05 行，不动其他 D-* 条目。
**Step 2: 复跑主门禁** `python3 tools/check_procura_alignment.py`，期望 exit=0、10/10（避免黑名单文本误伤）。
**Step 3: 提交**。
