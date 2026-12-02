# Tasks

## 1. 领域端口与事件对象

- [x] 1.1 在 `FinanceAclPort` 增加 `verifyAndDecode(rawBody, signature, expectedTenant)` 与 `FinanceMatchEvent`（tenantId/invoiceNo/vendorPartyId/matchStatus/eventId），保留 `isAvailable()` 默认 false；`FinanceAclPortTest` 验证未知 matchStatus 与空报文返回 empty，模块单测通过 <!-- comet-task:37f59900-0352-456d-a1bd-0c3609a35b28 -->
- [x] 1.2 在 `InvoiceStatus` 状态机上补充从 `MATCH_PENDING` 到 `MATCHED`/`BLOCKED` 的合法迁移与 `BLOCKED` 不可自行回写约束断言；`FulfillmentStatusMachineTest` 新增负向场景并通过 <!-- comet-task:ad7ce709-79ca-48a3-b1fd-d666b7c09748 -->

## 2. 基础设施验签适配器

- [x] 2.1 实现 `FinanceAclAdapter`：HMAC-SHA256 验签、租户一致性、JSON 字段白名单；空密钥/缺签名/验签失败一律 empty，`FinanceAclAdapterTest` 以注入密钥验证正负例，模块单测通过 <!-- comet-task:fe94337d-2559-4170-9c89-e0cd2e2c7b3f -->
- [x] 2.2 将 `FailClosedAclAdapters.FinanceStub` 保留为配置缺失时的默认实现，新增条件装配使显式配置后才启用 `FinanceAclAdapter`，`FinanceAclWiringTest` 双态断言通过 <!-- comet-task:d9173771-3b98-488f-9028-5870857df9ad -->

## 3. 应用服务幂等与回写

- [x] 3.1 在 `InvoiceSubmissionApplicationService` 增加 `receiveFinanceMatch(...)`：校验事件租户/供应商、`finance_event_id` 幂等、调用 `applyFinanceResult`，`FinanceMatchApplicationServiceTest` 覆盖 MATCHED/EXCEPTION/REVIEW 与重复事件，模块单测通过 <!-- comet-task:cba995bf-7fbf-44aa-bf66-d36a90181b4a -->
- [x] 3.2 EXCEPTION/REVIEW 只生成或更新 IR 例外且不把发票置为 `MATCHED`，`FinanceMatchIrExceptionTest` 验证例外数量与状态，模块单测通过 <!-- comet-task:19888949-0203-43c8-afce-38485e0268e5 -->
- [x] 3.3 采购侧越权放行入口与语法回执越级均被拒绝，`InvoiceSubmissionApplicationServiceTest` 断言 `31505`/`31506` 与状态不变，模块单测通过 <!-- comet-task:65c0c292-0209-4632-a9d1-4f3b46088f15 -->

## 4. Web 入口与联调

- [x] 4.1 新增签名 Webhook 端点（默认关闭），复用统一 `ApiResponse` 与既有权限码，请求体自报 `vendor_id`/`tenant_id` 一律不作为权威；`FinanceMatchControllerContractTest` 验证 401/403/200 与零数据回显，模块单测通过 <!-- comet-task:76fe4b4f-d7cb-4adc-a07c-b62ea42430ae -->
- [x] 4.2 运行采购 reactor `mvn -o -f bone-apps/bone-procurement/pom.xml test` 与 `tools/check_procura_alignment.py`，记录测试数/失败数/门禁 exit code，全绿 <!-- comet-task:2b44344f-5689-4815-b8b7-33088122f32a -->
- [x] 4.3 以真实 HTTP 注入合法签名事件与四类负向事件，直查内存仓储/响应确认只回写一次且异常只生成 IR 例外，记录端到端证据 <!-- comet-task:b01a0f3f-eae4-47ed-adde-61be0c6fb103 -->
- [x] 4.4 `DECISION-REGISTER` D-05 依源码与测试证据从 `Accepted + 外部依赖` 更新为 `Landed`，主门禁复跑 10/10 通过 <!-- comet-task:22764541-7f81-485d-8af2-08194738ed16 -->

## Workflow follow-up

- 完成独立审查后按 Comet 流程归档，并在用户授权下提交并 PUSH 当前 dev 分支全部相关代码。
