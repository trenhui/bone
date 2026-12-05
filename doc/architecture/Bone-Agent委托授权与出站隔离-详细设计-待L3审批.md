# BONE Agent 委托授权与出站隔离 — 详细设计（待 L3 审批）

| 项 | 内容 |
|----|------|
| **状态** | **提议（Proposed）** — 待 L3 架构审批；本文件是设计契约，不是实施许可，不冒充后端能力已上线 |
| **日期** | 2026-12-05 |
| **覆盖** | 诊断报告 O5（Agent 认证 / 委托 token exchange）、O8（RAG 文档级权限）、O10（egress 隔离 + DDL 审批前置） |
| **关联** | [ADR-0041](./adr/0041-bone-ai-unified-authentication.md)（bone-ai 统一鉴权，只解决「接入既有鉴权层」，不含委托链）、[ADR-0003](./adr/0003-iam-five-layer-policy.md)（IAM 五层策略）、`Bone-Tool-Contract规范.md` TC-1~TC-8、[ADR-0049](./adr/0049-agent-runtime-self-checkpoint-vs-durable-execution.md) |
| **业界依据** | RFC 8693（OAuth 2.0 Token Exchange：subject_token + actor_token → `act` claim，delegation 非 impersonation）、RFC 9700（OAuth 安全最佳实践：最小权限 + audience 限定）、OWASP LLM06:2025（Excessive Agency 三根因：功能过多 / 权限过大 / 自主过高）、OWASP Agentic Top 10（ASI01 目标劫持 / ASI02 工具滥用 / ASI03 身份与权限滥用）、OWASP LLM08（向量与嵌入弱点：RAG 跨用户泄露）、OWASP LLM10（无节制消耗 / 成本失控） |

---

## 通用原则：为什么这三项必须一起设计

OWASP LLM06 把「过度代理」的根因归为三类：功能过多、权限过大、自主过高。O5/O8/O10 正好一一对应：

| 优化 | 对应根因 | 不做的后果 |
|---|---|---|
| O5 委托 token exchange | 权限过大（共享超级凭证 / token passthrough） | 提示注入一旦命中，花光 Agent 的全部权限；审计只记录服务，不记录「人 + Agent」 |
| O8 RAG 文档级权限 | 功能/数据范围过大 | RAG 命中越权文档，把别人的合同/理赔材料喂给模型（LLM08） |
| O10 egress 隔离 | 开放式 URL-fetch / 自主过高 | 「Lethal Trifecta」：私域数据访问 + 不可信内容 + 外部通信能力三者齐备即可被外带 |

三者共用一条判据：**Agent 权限不得大于委托用户，且每次调用都要重新校验**（不是注册时校验一次）。

---

## 一、O5：Agent 委托授权（token exchange）

### 1.1 现状（代码实证）

- ADR-0041 已确认：bone-ai 全模块零安全依赖、零 `@PreAuthorize`，其决策是「引入 `bone-security` + `ai:*` 权限码」。**这解决的是「用户怎么认证进 AI 应用」，不是「Agent 代用户调工具时凭什么」。**
- 全仓搜索 `DelegationContext` / `AgentGrant`：**零命中**（Java 侧无实现）。
- 前端 v7 已把三步 token exchange 作为**契约演示**呈现在护栏页（用户 JWT → DelegationContext → 受限 Agent token），但无后端。

### 1.2 决策（D5-1 ~ D5-4）

**D5-1. 采用 RFC 8693 委托语义，禁止两种错误形态。**

| 错误形态 | 为什么不行 |
|---|---|
| 共享服务账号 / 管理员 API key | API 看不到委托人，无法应用用户权限；提示注入花光 Agent 全部权限（confused deputy） |
| Token passthrough（把用户 token 原样转给工具） | token 对所有 audience/scope 有效，第三方工具可读可重放；审计只记录服务 |

**D5-2. 每次工具调用前由「LLM 改不了的 broker」做 exchange。**

```
用户 JWT (subject_token)
  + Agent 自身身份 (actor_token)
  + resource = 目标 ApplicationService 的 audience
  + scope = 本次调用最小集
  → token endpoint → 短 TTL token { sub: 用户, act: { sub: Agent }, aud, scope, exp }
  → ApplicationService 用 sub 判「用户能做什么」，用 act 判「谁在做」
```

- broker 落在编排层 (`bone-ai-orchestration`) 或策略网关，**不得由 LLM 决定 audience/scope**。
- TTL ≤ 15min（与 O4 R4 硬约束一致）；audience 限定单个 ApplicationService；scope 为本次调用所需最小集。
- **delegation 不是 impersonation**：`act` 保留 Agent 独立身份，日志同时记录 `sub` + `act`。

**D5-3. 落点（待审批后实施）。**

| 组件 | 模块 | 职责 |
|---|---|---|
| `AgentGrant` 领域模型 + 仓储 | `bone-iam` | 记录委托关系（用户 / Agent / scope / TTL / 撤销状态） |
| `DelegationContext` | `bone-iam` → 由编排层构造 | 承载 `sub` / `act` / tenant / dataScope / riskScope |
| exchange broker | `bone-ai-orchestration`（或 gateway 前置） | 每次工具调用前换取受限 token；**不缓存主 token 进 workflow state**（对齐 ADR-0049 的确定性边界） |
| 校验点 | 各 `ApplicationService` | 每次调用重新校验委托有效性；用户权限变更或撤销后旧 token 即时失效 |

**D5-4. 用户撤销与权限变更的失效路径。**

- 短 TTL 是基础保障；撤销需即时生效：token 携带 grant 版本号，校验时比对 `AgentGrant` 当前版本，不一致即拒。
- 用户权限变更（角色/tenant/dataScope 变化）→ 新 exchange 按新权限签发；用 scope 收缩而非放大。

### 1.3 边界

- 本项属后端实现 + 权限目录数据（L3），**前端演示不代表已实现**。
- 不得引入长期有效的 Agent 凭证；连接器真实地址与密钥由服务端管理，Agent 永不接触（见 O10）。

---

## 二、O8：RAG 文档级权限（permission-aware retrieval）

### 2.1 现状（代码实证）

- `bone-ai-trace` 与 `bone-ai-rag` 均有 `TenantContextProviderAdapter`，空上下文 fail-closed（抛 `AI_*_TENANT_CONTEXT_MISSING`）。**这解决的是租户级隔离，不是文档级。**
- ADR-0041 已注册 `ai:rag:read` / `ai:rag:write` 权限码，但这是「能不能调 RAG 端点」，不是「能检索到哪些文档」。

### 2.2 决策（D8-1 ~ D8-4）

**D8-1. 检索期强制注入数据范围过滤，不是检索后过滤。**

- 过滤维度：tenant + 部门/组织 + 文档 ACL + 密级；与 IAM 数据范围同源（不建第二套权限真源）。
- **禁止「先召回 topK 再丢弃无权限文档」**：这会改变召回分布、泄露文档存在性，且可能被无权限文档挤占预算（OWASP LLM08）。过滤必须下推到向量库查询条件。

**D8-2. 三段注入点。**

| 阶段 | 注入 | fail-closed 行为 |
|---|---|---|
| 索引 / ingest | 每份文档写入 tenant + ACL + 密级元数据 | 缺元数据不入库 |
| 检索 / retrieve | 从 `DelegationContext`（O5）取 dataScope 构造查询过滤 | 上下文缺失抛 `AI_RAG_TENANT_CONTEXT_MISSING`，不返回任何文档 |
| 输出 / 引用 | 答案中的每个 `evidence_ref` 回查 ACL | 越权引用剔除并记审计 |

**D8-3. 不可信内容标记（与 O1 输入护栏协同）。**

- RAG 返回的文档片段一律标记「不可信数据」，防止文档内嵌的间接提示注入被当成指令（OWASP LLM01 / ASI01）。
- 文档来源、版本、哈希随片段一起返回，供证据链定位（对齐 ADR-0042 证据唯一索引）。

**D8-4. 落点与验收。**

- 落点：`bone-ai-rag` 检索适配器 + `bone-iam` 数据范围提供端口。
- 验收门禁（需后端实现）：跨 tenant / 跨部门 / 低权限角色三类负向用例必须**零命中**；有权限用例召回率纳入 O7 评测口径（盲标集 + Kappa）。

### 2.3 边界

- RAG 真实 Embedding/Rerank 与 ANN 属 P1 能力建设，本设计只定权限注入点，不假装索引已重建。
- 本项需后端实现（L3），前端不冒充「已按权限过滤」。

---

## 三、O10：出站隔离（egress）与 DDL 审批前置

### 3.1 现状（代码实证 — 比诊断报告更精确）

| 项 | 实证结果 |
|---|---|
| `SsrfGuard` 位置 | 实际在 **`bone-ai/bone-ai-integration`**（诊断报告写的 `bone-integration` 路径是错的，须更正） |
| 是否死代码 | **是**。全模块仅定义文件自身出现，零调用点 |
| 防护级别 | 仅字符串级：拒非 http(s)、缺 host、localhost/`.internal`/`.svc`/`169.254.169.254` 等；**无 DNS 解析后 IP 校验**，可被 `evil.com → 127.0.0.1` 或重绑定绕过 |
| 实际出站 | `HttpExternalSystemAdapter.resolveUri()` 直接用不可信 endpoint 发 HTTP，未过 `SsrfGuard` |
| webhook 面 | `bone-ai-notification` 的 `WebhookNotificationAdapter` 自建了 host 白名单校验（同为字符串级），未复用领域 guard |

> **v11 实施更新（2026-12-05 深夜）**：上表是 v10 时点的实证。`SsrfGuard` 已在代码侧重构为唯一真源并接线：应用层 `IntegrationApplicationService.invoke()` 与基础设施 `HttpExternalSystemAdapter.call()` 双拦截；判定解析后的 IP（IPv4 私网/CGNAT/链路本地/保留段、IPv6 ULA/link-local/mapped-IPv4），任一解析结果命中即拒，DNS 失败/空结果 fail-closed；适配器内重复的字符串级实现已删除。集成模块 37/37 单测通过（含新增 10 条），bone-ai 19 模块编译通过。**仍未做**：按 `systemId` 的目标白名单、webhook 双实现合并、DNS rebinding 的解析-连接同 IP 绑定、L4 网络层 egress。

### 3.2 决策（D10-1 ~ D10-4）

**D10-1. 字符串级校验升级为 DNS/IP 解析校验 + 目标白名单。**

- 解析 endpoint 域名 → 校验所有 A/AAAA 记录均不在私网段 / 环回 / 链路本地 / 云元数据段（含 `169.254.0.0/16`、`10/8`、`172.16/12`、`192.168/16`、`::1`、`fc00::/7`）。
- 目标白名单按 `systemId` 配置（服务端管理），Agent 只能调用已注册 connector，不能给任意 URL/DB。
- 防 DNS rebinding：解析与连接使用同一 IP（或连接前复校验）。

**D10-2. 复用并接线 `SsrfGuard`：应用层 + 基础设施层双拦截。**

- 类注释已声明「应用层与基础设施层共用同一份判定」，但当前只有定义无调用。落地时：
  1. `IntegrationApplicationService` 出站前调 `SsrfGuard.validate()`（即使消费方覆盖端口实现也拦得住）；
  2. `HttpExternalSystemAdapter` / `WebhookNotificationAdapter` 出站前再调一次（纵深防御）；
  3. `bone-ai-notification` 的自建字符串校验改为复用领域 guard，消除双实现。
- **开放式 URL-fetch 工具在白名单与 DNS 校验落地前禁止注册**（OWASP LLM06「避免开放式扩展」）。

**D10-3. egress 层隔离是部署动作，SDK 内校验只是第一道。**

- 「禁止 Agent 访问任意 URL/DB」最终靠网络策略（egress 白名单 / 代理）与服务端连接器实现，不是仅靠 SDK 字符串判断。
- 网络策略属 L4，AI 不自行执行；本文只给出需求清单，供运维/架构审批。

**D10-4. DDL 审批前置（消除表述张力）。**

- 原方案 P0-3「AI Trace 加唯一索引」与「不自行改共享 DDL（L3）」冲突。显式裁决：
  - **未获 L3 审批前**：以 Outbox 中继 + 应用层幂等键去重；**不得**改 `bone-init.sql` / `scripts/migration/` / `migration-manifest.json`。
  - **获批后**：按 `ADR-生产数据库增量迁移策略` 走 expand/contract；唯一索引脚本与清单同批入库，改一字即 drift。
  - 运行态四表（`agent_run` / `agent_step` / `agent_checkpoint`）同属 L3，见 `Bone-Agent运行态持久化-详细设计-待L3审批.md`。
- 不得以「已写设计」作为审计已落地的证据——`ToolCallAuditPort` 当前唯一实现仍是 `Slf4jToolCallAudit`。

### 3.3 边界

- D10-1/D10-2 的**代码侧部分**已于 v11 落地（IP 解析校验 + 应用层/适配器双拦截，单测 37/37 通过）；目标白名单与 webhook 双实现合并仍需按 L3 审批推进。
- D10-3 网络策略属 L4；D10-4 DDL 属 L3，均未执行。前端演示只呈现契约与落点，不代表网络层 SSRF 防护已生效；SDK 侧防护也不能替代 L4 egress。

---

## 四、汇总：审批清单与验收门禁

| 编号 | 内容 | 级别 | 前置条件 |
|---|---|---|---|
| O5 | `AgentGrant` / `DelegationContext` + token exchange broker | L3 | ADR-0041 统一鉴权先落地；权限码种子同批 |
| O8 | RAG 数据范围注入 + 不可信内容标记 | L3 | O5 提供 DelegationContext；索引带 ACL 元数据 |
| O10-a | SsrfGuard 接线 + DNS/IP 校验 + 白名单 | L3（代码侧已部分落地 v11） | **已完成**：integration 双拦截 + 解析后 IP 判定 + 单测；**待批**：按 systemId 白名单、webhook 双实现合并 |
| O10-b | egress 网络策略 | L4 | 运维/架构审批，SDK 校验不能替代 |
| O10-c | Trace 唯一索引 + 运行态四表 DDL | L3 | 迁移脚本 + manifest 同批；expand/contract |

**跨项验收门禁**：

1. O5：无 JWT → 401；有 JWT 无委托 → 403；委托 scope 外调用 → 403；撤销后旧 token → 401。
2. O8：跨 tenant / 跨部门 / 低权限三类负向用例零命中；RAG 片段带不可信标记。
3. O10：`evil.com → 127.0.0.1` 与 DNS rebinding 两类变异用例被拒；`SsrfGuard` 有真实调用点（非死代码）。
4. 三项在 L3/L4 批准前，前端演示数据一律标注「契约演示 · 后端未实现」，不得宣称能力上线。

---

## 五、边界声明

1. 本文基于方案文本、公开业界实践（RFC 8693/9700、OWASP LLM06/Agentic Top 10/LLM08）与 BONE 代码实证；v11 对 `bone-ai-integration` 做了 Java 实现与单测验证（37/37），但**未对生产环境、真实客户数据或 HTTP 端点做新增验证**（本机 :8091 运行 2026-10-31 旧 jar，无 `IntegrationController`）。
2. 三项均为**方案增量 + 代码实证修正**，不改变原方案主干；其中 SsrfGuard 路径与死代码状态为本次实证新发现，更正诊断报告的落点表述。
3. 涉及 DDL、凭证体系、网络策略的部分属 L3/L4，需审批后实施；本文不是实施许可。
4. 前端 v7（护栏四位置 / R4 硬约束 / token exchange 演示）、v8（目标输入页）、v9（就地 AI 输入条）只呈现契约与交互，不构成能力已上线的证据。
