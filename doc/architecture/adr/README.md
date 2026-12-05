# 架构决策记录（ADR）

破坏性变更 DDD / API 门禁时，在 `doc/architecture/adr/` 新增记录，并同步 [Bone-DDD-最终实践方案.md](../Bone-DDD-最终实践方案.md) E-0.3 所列下游文档。

命名建议：`NNNN-short-title.md`（递增序号）。

| ADR | 标题 |
|-----|------|
| **0001~0010** | **IAM 模块演进**（以下 10 个 ADR 记录 bone-iam 的架构决策轨迹） |
| [0001](./0001-database-ddl-single-source.md) | 数据库 DDL 单轨真源（`bone-init.sql`） |
| [0002](./0002-iam-rbac-jwt-authorities.md) | 默认 RBAC + 权限码作为 JWT authorities |
| [0003](./0003-iam-five-layer-policy.md) | 五层权限模型分阶段交付 |
| [0004](./0004-iam-authz-service-evolution.md) | PolicyEvaluator 进程内 → 独立 authz-service |
| [0005](./0005-iam-jwt-rs256-jwks.md) | JWT HS256 → RS256/EdDSA + JWKS 轮换 |
| [0006](./0006-iam-tenant-isolation-modes.md) | 多租户隔离三模式切换策略 |
| [0007](./0007-iam-platform-audit-bus.md) | 平台审计总线（AOP + WORM）实现路径 |
| [0008](./0008-iam-argon2id-password-hash.md) | 密码哈希 BCrypt → Argon2id 迁移 |
| [0009](./0009-iam-audit-log-schema-split.md) | `iam_audit_log` 扩列 vs 平台审计总线职责 |
| [0010](./0010-iam-account-direct-permission.md) | 账号直连权限是否纳入 MVP |

| [0011](./0011-aggregate-root-inheritance.md) | AggregateRoot 继承 AbstractEntity |
| [0012](./0012-system-exception-hierarchy.md) | SystemException 归属基础设施异常链 |
| [0013](./0013-extension-studio-repository-read-side.md) | extension-studio 仓储读侧拆 ReadPort |
| [0014](./0014-extension-rollout-traffic-canonical.md) | 扩展灰度字段收敛 — `config_json.traffic` 唯一语义源 |
| [0015](./0015-metadata-runtime-jdbc-via-engine.md) | 元数据模式 B 运行时 JDBC（engine） |
| [0016](./0016-metadata-catalog-abstract-entity-tenant.md) | 元数据 catalog AbstractEntity + tenantId |
| [0017](./0017-masterdata-catalog-sync.md) | 业务元数据实体（`meta_*`）→ 主数据实体（`mdm_*`）同步范式 |
| [0018](./0018-iam-localdatetime-audit.md) | bone-iam LocalDateTime 审计策略 |
| [0019](./0019-id-generation-contract-respect-non-null-id.md) | ID 生成契约 — SDK `insert` 尊重非空 id（**已接受 / 已实现**） |
| [0020](./0020-anti-anemia-weak-form-strong-behavior.md) | 反贫血机制 — 弱约束代码形式、强约束行为（**提议**） |
| [0021](./0021-outbox-and-consumer-idempotency-platformization.md) | Outbox 与消费端 `eventId` 幂等平台化（**提议**） |
| [0022](./0022-external-callback-signature-verification-port.md) | 外部回调验签端口化 — 由支付样板推广为全局硬规则（**提议**） |
| [0023](./0023-core-domain-smart-metadata.md) | Bone 当前核心域定为 Smart Metadata（**已接受**） |
| [0024](./0024-ddd-v5-rule-semantics-and-document-split.md) | DDD v5.0 规则语义校准与文档分册（**已接受**；分册结构已被 [0026](./0026-ddd-single-document-consolidation.md) 取代） |
| [0025](./0025-ddd-v5-0-2-implementation-alignment.md) | DDD v5.0.2 规则标识与实现状态对齐（**已接受**） |
| [0026](./0026-ddd-single-document-consolidation.md) | DDD v5.1.0 单文档整合（**已接受，取代 ADR-0024 的分册决定**） |
| [0027](./0027-module-layer-semantics-before-physical.md) | 模块层级语义先立、物理结构后收（Kernel/Framework/Engine/Platform，**已接受**） |
| [0028](./0028-application-service-first-selective-cqrs.md) | Application Service First + Selective CQRS（**已接受**） |
| [0029](./0029-sdk-auto-tenant-filter.md) | SDK 查询/更新/删除自动注入 tenant_id（落实多租户规范 §3，**已接受 / 已实现**） |
| [0030](./0030-domain-repository-read-merge.md) | 单一仓储 + 外置 `.sql` 优先 + `@TenantScope` 自动租户注入（**已采纳 / Accepted**，正文与 DDD 规范 G-1.6 均按已采纳引用） |
| [0031](./0031-sdk-optimistic-lock-and-async-tenant-context.md) | 写路径租户护栏补全 + SDK 原生乐观锁（`@Version`）+ 异步入口租户声明（**提议 · D0 已实现，D1~D3 待批准**） |
| [0032](./0032-controlled-batch-convergence.md) | 受控批量收敛通道 — 一次性批量重构的授权与登记（**已采纳**，含 bone-iam 2026-09-20 先例） |
| [0033](./0033-application-collaboration-service.md) | 应用层协作服务（`application/service`）的定位与落点判据（**已撤销**，由 [0035](./0035-application-layer-keeps-only-application-service.md) 取代） |
| [0034](./0034-tenant-scope-explicitness-and-all-entry-gate.md) | 租户隔离显式性 — SQL 通道启动期 fail-fast + 全租户入口单一判据（**已采纳**，首轮抓出 IAM 登录入口与 integration 定时任务两处问题） |
| [0035](./0035-application-layer-keeps-only-application-service.md) | 应用层只保留 ApplicationService — 撤销 ADR-0033 的第三类构件（**已采纳**，含三条结构门禁；存量基线经 ADR-0032 收敛，截至 2026-09-23 已清零 `violations: {}`） |
| [0036](./0036-domain-model-package-single-standard.md) | domain 分组形态统一为 `domain/model/{聚合}/` — 收敛 E-10 双形态条款（**已采纳**；D1 形态 / D2 值对象子包名已确认，全平台迁移、D5 布局门禁与 D6 生成模板均已实现） |
| [0037](./0037-integration-engine-single-module.md) | 集成引擎单模块收敛 — 仅保留 `bone-platform/bone-integration`，删除 `bone-engine/bone-integration`（**已实现**） |
| [0038](./0038-platform-model-template-and-scope.md) | 平台模型层 — 模板 + 三层归属 + 租户实例化（**已接受 / 已实现最小切片**，2a §G3） |
| [0039](./0039-release-package-with-approval-and-rollback.md) | 发布包 — 以模块为单元的变更集、审批与回滚（**已接受 · 分批落地**，2a §G4） |
| [0040](./0040-external-client-sdk-generated-from-openapi.md) | 对外客户端 SDK — 以 OpenAPI 规范为唯一真源生成，不手写占位模块（**已接受**，2026-10-03 架构组裁定；生成与烟测已落地，空壳 `bone-sdk` 整棵移除，门禁 #16/#18/#19/#21 以其为依据） |
| [0041](./0041-bone-ai-unified-authentication.md) | bone-ai 接入统一鉴权层 — 依赖 `bone-security` + `ai:*` 权限码 + 14 写端点 `@PreAuthorize`（**提议**，L3 待审批；实测 bone-ai 零认证、14 POST 无授权声明，且刻意不扩 `check-controller-authorization` 扫描根——无 security starter 时 `@PreAuthorize` 是安全剧场） |
| [0042](./0042-evidence-idempotency-unique-index.md) | 证据链消费幂等兜底 — `ai_trace_snapshot` 建 `(trace_id, input_hash, deleted)` 唯一索引，把"查重幂等"升级为存储保证（**提议**，L3 待审批；查重已落地但并发窗口未兜，MQ 化前必须补） |
| [0043](./0043-enum-option-source-layered-truth.md) | 枚举选项源选型 — 四层真源分层 + 字段单向引用（`meta_field.enum_source`）+ 发布物化 + 版本协商 SWR（**已接受 / 已实现**，2026-10-21 终验归档；否决「三方合并 / UI 层自建 / live 直连 / 物理外键」四路备选） |
| [0044](./0044-approver-id-field-semantics-contract.md) | 审批人字段 `approver_id` 语义契约 — FIELD 专用指定审批人 + 类型 REFERENCE→iam_account + 组织策略改读 `manager_id`/`leader_id`（LINE_MANAGER/DEPT_HEAD/LEVEL_UP）+ expand/contract 兼容 v1/v2 + 自审批上溯（**已接受 / 已实现**，2026-10-31 收口归档；否决「删列 / 共用列 / 当组织真源 / 跳过节点 / 保持 STRING」五路） |
| [0045](./0045-org-modeling-frontend-backend-integration-defect-closure.md) | 组织建模前后端联调缺陷闭环 — IAM 账号列表「所属部门」恒显未归属 / 部分更新抹掉真实姓名手机号 / 邮箱被静默丢弃 三处**已修**（单测 + 变异验证锁定）；审批人待办摘要恒空（行级 ACL 语义混用）与审批端点授权口径漂移（注解层仍写死旧粗码）**待决**，只出方案不擅动（**部分已实现 / 部分待决**，2026-11-01；附 API 层 32 项 + UI 层 23 项双证据源 E2E 资产与幽灵审批人种子债） |
| [0046](./0046-claim-ocr-selection-and-trusted-parsing.md) | 智能理赔 OCR 技术选型与可信文档解析架构 — 分层选型（PaddleOCR 3.7.x 基础底座 + GLM-OCR VLM 主力候选 + MiniCPM-OCR/Jev 质量评估）、Jev 非终判、专用识别+通用解析+字段级可信度+规则校验+人工审核、五层可信度、DDD 独立边界、三阶段落地（**已接受**，2026-11-06；取代初版「PaddleOCR 唯一主引擎」结论） |
| [0047](./0047-claim-report-case-one-to-many-implementation-selection.md) | 报案 1:0..N 赔案拆分 — 保留 `ClaimIntakePort` 单事务收口（不用无事务 Orchestrator）+ `report_id NOT NULL` + 接口面 `/api/v1/claims/reports/…`（复用既有网关白名单，零网关改动）+ 弃冗余列 `t_claim_case.report_no`（0140 清理）（**已接受**，2026-11-22；否决「保留对方 / 两套并存 / 换前缀 / 回退 1:1 / 迁移按环境择一」五路） |
| [0048](./0048-tool-audit-vs-evidence-separation.md) | 工具审计不复用证据表 — 审计（尝试序列，每次尝试一行）与证据（结论依据，一次调用一条）分表；复用 `ai_trace_snapshot` 会被 ADR-0042 的唯一索引折叠掉越权/重试证据（**提议**，L3 待审批；配套设计见 `Bone-Agent运行态持久化-详细设计-待L3审批.md`） |
| [0049](./0049-agent-runtime-self-checkpoint-vs-durable-execution.md) | Agent 运行态：当前自建 Checkpoint + 适配层，不引入完整 Temporal — 定义三个重评触发条件（跨版本迁移 / 多日 Saga / 自建成本超引入成本），把「不上 Temporal」从结论改为带判据的决策（**提议**，待架构师审批；不含 DDL/代码实施） |

**非编号附录**

| ADR | 标题 |
|-----|------|
| [ADR-生产数据库增量迁移策略](./ADR-生产数据库增量迁移策略.md) | 生产环境增量迁移 — expand/contract 模式（**已接受**，2026-06-19；被 [数据库开发规范](../数据库开发规范.md) 与 [0001](./0001-database-ddl-single-source.md) 概念性引用） |
