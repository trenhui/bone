# Proposal：procuraAI Finance 跨域 ACL 运行期触发

## Why

`procurement/invoice-submission` 规格当前明确写「Finance 匹配结果回写（本轮端口预留、运行期不触发）」，代码侧只有 `FinanceAclPort` 的默认 fail-closed 桩（`bone-procurement-fulfillment/.../FinanceAclPort.java:3-9`），D-05 因此长期停留在 `Accepted + 外部依赖`。按 X12 810→997/835、SAP MIRO/LIV 的采购侧边界，采购域只提交发票、只回写 Finance 匹配结论，不自行裁决三单匹配；但「只回写」必须在运行期可触发且可验证，否则端到端链路无法联调。

## What Changes

- 在 `bone-procurement-fulfillment` 增加 Finance INBOUND 事件接入：验签（HMAC）、租户锚定、事件 ID 幂等、未知来源/无签名/不可用一律 fail-closed。
- `InvoiceMatched` 的 `MATCHED` / `EXCEPTION` / `REVIEW` 按事件结论回写；`EXCEPTION` / `REVIEW` 只生成或更新 IR 例外，不放行；语法回执 997/999 只能推进到 `MATCH_PENDING`，不得置 `MATCHED`。
- 保持采购侧越权红线：采购接口不得把 `BLOCKED` 改为 `MATCHED`；AI 建议不得进入状态迁移。
- 补正向/负向测试与端到端联调证据：合法回写、重复事件、跨租户事件、伪造签名、语法回执越级、Finance 不可用、采购侧越权放行。
- 验收后把 `DECISION-REGISTER` 的 D-05 从 `Accepted + 外部依赖` 更新为 `Landed`（附源码与测试证据）。

## Capabilities

### New Capabilities

- （无。复用既有能力边界，不新建近似重复 capability。）

### Modified Capabilities

- `procurement/invoice-submission`: 把「Finance 匹配结果回写（本轮端口预留、运行期不触发）」改为「运行期可触发的 fail-closed ACL 回写」，保留采购域不裁决匹配的红线。

## Impact

- 后端：`bone-procurement-fulfillment` 领域端口/应用服务/基础设施事件适配器与 Web 端只读投影；沿用登录态租户与统一 `ApiResponse`，不新增权限种子。
- 测试：采购 reactor 单测 + 事件链路负向断言 + procuraAI 主门禁；以测试与源码双证据验收。
- 文档：delta spec、design、tasks；D-05 状态同步。
- 非目标：不接生产 MQ、不新增 DDL/迁移脚本、不执行生产库操作、不改 CI 三入口判据集合、不做评测转正/真实模型接入/法务或财务结论/压测数值冻结。
