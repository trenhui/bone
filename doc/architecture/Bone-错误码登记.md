# Bone 平台错误码登记

> **文档性质**：全平台**稳定业务错误码**（`errorCode`）的命名、号段、登记流程与**台账真源**。  
> **更新**：2026-05-17  
> **关联**：[Bone-API-规范.md](./Bone-API-规范.md)（HTTP 信封、`ProblemDetail` 结构）、[openapi/components/ProblemDetail.yaml](./openapi/components/ProblemDetail.yaml)

---

## 1. 与 HTTP 错误模型的关系

| 层级 | 载体 | 说明 |
|------|------|------|
| HTTP | 4xx / 5xx | 表达错误**类别**（客户端/服务端/网关） |
| 信封 | `ApiResponse` | `success: false`，`code` **仅镜像 HTTP** |
| 业务 | `data.errorCode` | **稳定字符串**，供 i18n、告警、契约测试 |

失败响应结构（`ProblemDetail`）见 [Bone-API-规范 §4.2](./Bone-API-规范.md#42-失败响应结构对齐-rfc-7807)。**禁止**把 HTTP 码与业务码混为同一个整数。

---

## 2. 设计原则

| 原则 | 说明 |
|------|------|
| 稳定 | 已发布 `errorCode` **禁止**改含义；废弃用新码 + 文档标注 |
| 可聚合 | 监控/告警按 `errorCode` 分组，禁止仅依赖中文 `message` |
| 可 i18n | 前端以 `errorCode` 为键；`message` 为默认中文 fallback |
| 安全 | `detail` 禁止 SQL、堆栈、内部路径；未知异常 → `COMMON_INTERNAL_ERROR` + 日志记堆栈 |
| 单一登记 | 新增码必须出现在本文 **§6 台账**；PR 不得只改码常量 / 状态表不改本文 |

---

## 3. 命名与号段

### 3.1 字符串业务码（新接口强制）

```
{DOMAIN_PREFIX}_{SNAKE_CASE_REASON}
```

| 前缀 | 域 | 服务 | 示例 |
|------|-----|------|------|
| `COMMON_` | 平台公共 | — | `COMMON_VALIDATION_FAILED` |
| `IAM_` | 身份 | bone-iam | `IAM_LOGIN_FAILED` |
| `META_` | 元数据 | metadata-server | `META_ENTITY_PUBLISHED` |
| `MD_` | 主数据 | bone-masterdata | `MD_RECORD_DUPLICATE` |
| `EXT_` | 扩展 | bone-extension-studio | `EXT_PLUGIN_NOT_DEPLOYED` |
| `INT_` | 集成 | bone-integration | `INT_CONNECTOR_TEST_FAILED` |
| `SYS_` | 系统 | bone-system | `SYS_CONFIG_LOCKED` |
| `GEN_` | 代码生成 | studio-generator | `GEN_TEMPLATE_INVALID` |
| `BP_` | 蓝图样板 | bone-blueprint | `BP_ORDER_NOT_FOUND` |

域注册与 URL `domain` 对齐，见 [Bone-API-规范 §2.3](./Bone-API-规范.md#23-域domain注册表)。

### 3.2 整数码（存量，逐步迁移）

| 范围 | 用途 |
|------|------|
| `0` | 历史成功码，**废弃** → HTTP 200 |
| `400–599` | 与 HTTP 对齐（`GlobalErrorCodeConstants`） |
| `1_000_000_000+` | 历史业务整型（`ErrorCode.java`） |
| `2000–6999` | 模块预留整型段；**新模块优先字符串码** |

---

## 4. Java 实现约定

**每个模块两个构件，同放 `com.bone.{module}.common`**（示例取样板模块 `bone-blueprint`；全仓 6 个模块的实际形态一致）：

```java
// ① 码常量类：只承载「稳定码字符串 + 语义」，不承载状态、不承载文案
public final class BlueprintErrorCodes {
    /** 订单不存在（含跨租户不可见）。 */
    public static final String ORDER_NOT_FOUND = "BP_ORDER_NOT_FOUND";

    private BlueprintErrorCodes() {}
}

// ② 状态表 + 工厂：「码 → HTTP 状态」的唯一真源
public final class BlueprintErrors {
    private static final Map<String, Integer> DEFAULT_HTTP_STATUS =
        Map.ofEntries(
            Map.entry(BlueprintErrorCodes.ORDER_NOT_FOUND, 404),
            Map.entry(BlueprintErrorCodes.ORDER_STATUS_CONFLICT, 409));

    static { checkEveryCodeRegistered(); }   // 类加载即反射校验，漏登记启动失败

    /** 抛业务异常：状态由表提供，抛出点只表达业务语义。 */
    public static BizException of(String errorCode, Object detail) { /* ... */ }

    /** 供 Optional.orElseThrow(...) 用的延迟构造器（不为正常分支付构造栈开销）。 */
    public static Supplier<BizException> supplier(String errorCode, Object detail) { /* ... */ }
}

// ③ 抛出点：不写状态数字
throw BlueprintErrors.of(BlueprintErrorCodes.ORDER_NOT_FOUND, orderId);
```

| 模块 | 码常量类 | 状态表（「码 → 状态」真源） |
|------|----------|----------------------------|
| bone-blueprint | `BlueprintErrorCodes` | `BlueprintErrors` |
| bone-iam | `IamErrorCodes` | `IamErrors` |
| bone-system | `SystemErrorCodes` | `SystemErrors` |
| bone-masterdata | `MasterDataErrorCodes` | 待建 |
| bone-extension-studio | `StudioErrorCodes` | 待建 |
| bone-metadata-server / metadata-engine | `MetaErrorCodes` / `ErrorCodes` | 待建 |

**为什么拆两个类**

1. `BizException` 的首参是 **HTTP 状态**（int），业务码只能以字符串拼进 message——「码」与「状态」天然是两份数据。散在各抛出点手写 `new BizException(404, 码 + ": " + 说明)` 时，任一处不一致都没有机制发现。
2. 状态表集中一处 + 类加载期**反射校验**（`checkEveryCodeRegistered()`）⇒ 漏登记不可能溜到运行期，而不是被全局处理器悄悄兜底成 400/500。
3. `BizException(String)` 的默认码是 **500**：绕过工厂手写消息，等于把「查不到 / 状态冲突 / 参数错」都报成服务端故障。

**约定**

1. 新功能**只加字符串码**；抛出走 `{Module}Errors.of(码[, 上下文])`，`Optional` 分支用 `supplier(码, 上下文)`。
2. 未登记状态即 **fail fast**（`IllegalStateException`）；**禁止**给状态表加「默认 400」的兜底。
3. message 形如 `{码}: {上下文}`（无上下文时仅 `{码}`）⇒ 前端 / 监控 / i18n 以码为键，中文只是 fallback。
4. 单测同时钉住**状态**与**码**：`hasFieldOrPropertyWithValue("code", 404)` + `hasMessageContaining(码常量)`。

`GlobalExceptionHandler` 组装 `ProblemDetail` 写入 `ApiResponse.data`；**禁止** `catch (Exception e) { return error(e.getMessage()) }` 吞掉业务码。

> **本文旧版 §4 描述的是枚举形态**（`{Module}ErrorCode` 枚举持 `errorCode/httpStatus/defaultMessage`，包 `common.exception`），
> **该写法在全仓零实现**（6 个模块 0 个枚举）：实际已统一收敛为「常量类 + 状态表」。继续把它写成「目标态」会让每个新模块都要在两种写法之间猜，故 2026-09-20 按实际实现形态改写。若日后要改回枚举，须先在一个模块实现，再同步本节与 §5 流程。

---

## 5. 新增错误码流程（PR 必做）

```
1. 在模块 {Module}ErrorCodes 定义码常量（码字符串 + 语义 javadoc）
2. 在模块 {Module}Errors 的 DEFAULT_HTTP_STATUS 登记「码 → HTTP 状态」（漏登记则启动失败）
3. 在前端 zh-CN / en-US 的 errors 段同步该码译文（两语言必须同时加；只加一侧用户会在另一语言下看到裸露的 errorCode 字符串）
4. 在本文 §6 对应域表格追加一行
5. OpenAPI @Operation 或 x-errorCodes 补充该码
6. PR 描述写明「新增 EXT_XXX，HTTP 409」
7. 单测：断言响应含 errorCode、traceId，并钉住抛出点的 code + 业务码
```

> **第 3 步为什么补进来（2026-11-08 核实）**：流程原先只写到后端两处，但前端 `bone-frontend/packages/shared-utils/src/i18n/locales/{zh-CN,en-US}.json` 的 `errors` 段实际已为理赔域登记 **51 个 `SC_CLAIM_*` 译文**、中英零差集——**做是做了，流程没写**，属于规范落后于实践。后端 `checkEveryCodeRegistered()` 只守常量↔HTTP 状态，**漏译文在编译期和运行期都不会暴露**，只有用户触发该错误时才看到原始码，因此必须显式列为 PR 必做。
>
> **机检（目前仅理赔域）**：`doc/ai-product/synapClaim/tools/_check_error_code_i18n.py` 把 `ClaimErrorCodes` 常量 ↔ `ClaimErrors.DEFAULT_HTTP_STATUS` ↔ 前端双语 `errors.*` 三者锁成双向对账，含中英键集合零差集；新增 `SC_CLAIM_*` 漏任一环即判红。**其他模块暂未覆盖**，仍需按第 3 步人工补齐，勿据此处宣称全平台已有门禁。

| 禁止 | 原因 |
|------|------|
| `throw new BizException("xxx失败")` 无码 | 前端/监控无法聚合 |
| 用 `COMMON_INTERNAL_ERROR` 掩盖已知业务失败 | 掩盖根因 |
| 修改已发布 `errorCode` 含义 | 破坏 i18n 与告警 |
| 对外返回含 SQL/堆栈的 `detail` | 安全风险 |

---

## 6. 全平台错误码台账（真源，随 PR 更新）

新增码前先检索本节，避免重复。模板：`| \`DOMAIN_REASON\` | 4xx | 说明 |`

### COMMON_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `COMMON_VALIDATION_FAILED` | 400 | 参数校验失败（含字段级明细，见 `ProblemDetail.errors`） |
| `COMMON_PRECONDITION_FAILED` | 412 | common precondition failed |
| `COMMON_MALFORMED_REQUEST` | 400 | 请求体无法解析（JSON 格式错误 / 类型不匹配） |
| `COMMON_UNAUTHORIZED` | 401 | 未认证 |
| `COMMON_FORBIDDEN` | 403 | 无权限 |
| `COMMON_NOT_FOUND` | 404 | 资源不存在 |
| `COMMON_METHOD_NOT_ALLOWED` | 405 | HTTP 方法不被支持 |
| `COMMON_NOT_IMPLEMENTED` | 501 | 能力未实现（连接器/适配器未实现），须与 500 区分 |
| `COMMON_UNSUPPORTED_MEDIA_TYPE` | 415 | 请求 Content-Type 不被支持（如上传端点收到 application/json） |
| `COMMON_CONFLICT` | 409 | 版本/状态冲突 |
| `COMMON_IDEMPOTENCY_CONFLICT` | 409 | 幂等键冲突且 body 不一致 |
| `COMMON_RATE_LIMITED` | 429 | 限流 |
| `COMMON_INTERNAL_ERROR` | 500 | 未预期系统错误 |

### IAM_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `IAM_LOGIN_FAILED` | 401 | 用户名或密码错误（不区分账号是否存在，避免账号枚举） |
| `IAM_ACCOUNT_LOCKED` | 423 | 连续失败次数超限导致账号锁定 |
| `IAM_ACCOUNT_DISABLED` | 403 | 账号被管理员禁用 |
| `IAM_REFRESH_TOKEN_REUSE` | 401 | 刷新令牌被复用（疑似泄露），已吊销该账号全部会话 |
| `IAM_REFRESH_TOKEN_REQUIRED` | 400 | 刷新令牌未提供 |
| `IAM_REFRESH_TOKEN_INVALID` | 401 | 刷新令牌非法 / 过期 / 信息缺失 |
| `IAM_REFRESH_TOKEN_ROTATE_FAILED` | 500 | 刷新令牌轮换未产出新令牌（服务端契约破坏） |
| `IAM_WEAK_PASSWORD` | 400 | 新密码不满足强度策略 |
| `IAM_OLD_PASSWORD_MISMATCH` | 401 | 自助改密时旧密码校验失败 |
| `IAM_ACCOUNT_NOT_FOUND` | 404 | 账号不存在（含跨租户不可见） |
| `IAM_USERNAME_CONFLICT` | 409 | 本租户内用户名已存在（唯一键 `uk_iam_account_username`） |
| `IAM_ACCOUNT_STATUS_CONFLICT` | 409 | 账号状态迁移不合法（如对已禁用账号重复禁用） |
| `IAM_ROLE_NOT_FOUND` | 404 | 角色不存在（含跨租户不可见） |
| `IAM_ROLE_ID_REQUIRED` | 400 | 授予角色权限时未提供角色 id |
| `IAM_ROLE_CODE_CONFLICT` | 409 | 同一租户下角色编码已存在（创建/改码冲突） |
| `IAM_PERMISSION_NOT_FOUND` | 404 | 权限不存在（含跨租户不可见） |
| `IAM_PERMISSION_CODE_CONFLICT` | 409 | 权限编码已存在（权限码目录全局唯一） |
| `IAM_PERMISSION_PLATFORM_ONLY` | 403 | 平台域权限码（resource_path 为 tenants/permissions/sessions）不可授予租户角色——防租户自授平台能力 |
| `IAM_AUTHORITY_RESOLVE_FAILED` | 500 | 请求鉴权时权限解析失败（数据源异常），fail-closed 拒绝，绝不回退超宽权限 |
| `IAM_SESSION_NOT_FOUND` | 404 | 会话不存在（含跨租户不可见，与「参数缺失」分属不同语义） |
| `IAM_SESSION_ID_REQUIRED` | 400 | 会话 id 未提供 |
| `IAM_DEPT_NOT_FOUND` | 404 | 部门不存在（含跨租户不可见） |
| `IAM_DEPT_REQUIRED` | 400 | 归属部门为必填项（创建账号必须指定主部门；编辑时不允许清空归属部门） |
| `IAM_MENU_NOT_FOUND` | 404 | 菜单不存在（含跨租户不可见） |
| `IAM_AUDIT_SETTINGS_REQUIRED` | 400 | 审计设置未提供或为空 |
| `IAM_PROFILE_OWNERSHIP_DENIED` | 401 | 请求主体与目标账号不一致（越权访问他人 profile） |
| `IAM_TENANT_ACCESS_DENIED` | 403 | 跨租户访问被拒绝（防 IDOR） |
| `IAM_TENANT_DELETE_FORBIDDEN` | 400 | 平台租户（id = 0）不允许删除 |
| `IAM_TENANT_NOT_FOUND` | 404 | 租户不存在 |
| `IAM_TENANT_CODE_CONFLICT` | 409 | 租户编码已存在 |
| `IAM_TENANT_QUOTA_EXCEEDED` | 400 | 租户配额（账号数 / 角色数）已达上限 |
| `IAM_TENANT_ID_REQUIRED` | 400 | 租户 id 未提供 |
| `IAM_TENANT_QUOTA_INVALID` | 400 | 租户配额入参非法（如账号数 / 角色数为负数） |
| `IAM_APPLICATION_NOT_FOUND` | 404 | 应用不存在（含跨租户不可见） |
| `IAM_MODULE_NOT_FOUND` | 404 | 模块不存在（含跨租户不可见） |
| `IAM_APPLICATION_ID_REQUIRED` | 400 | 授予应用权限时未提供应用 id |
| `IAM_USER_ID_REQUIRED` | 400 | 授予应用权限时未提供被授权用户 id |
| `IAM_APP_ROLE_INVALID` | 400 | 传入的应用内角色不是合法取值 |
| `IAM_SSO_NOT_CONFIGURED` | 501 | SSO / IdP 未配置或回调未实现 |
| `IAM_MFA_NOT_AVAILABLE` | 501 | MFA 未在当前版本 / IdP 中启用 |

> **实现范围**：码常量在 `bone-iam/common/IamErrorCodes`（只承载稳定码字符串与语义）；
> **「码 → HTTP 状态」的唯一真源是 `bone-iam/common/IamErrors` 的 `DEFAULT_HTTP_STATUS` 表**（与本表逐行对应，共 40 行），
> 抛出方走 `IamErrors.of(码, 上下文)`（或 `orElseThrow` 用的 `IamErrors.supplier(码, 上下文)`），
> **不在抛出点手写状态数字**。新增码若忘记登记状态，`IamErrors` 类加载即抛 `IllegalStateException`（fail fast）。
>
> **抛出点覆盖（2026-09-20）**：application 层的**全部裸异常**已消除（`IllegalArgumentException` /
> `RuntimeException` 共 11 处）。它们不被 `IamExceptionHandler` 的任何分支匹配，会落到 `Exception` 兜底报成 **500**
> ——把「参数错 / 查不到」说成服务端故障。现分别归入 `IAM_ROLE_ID_REQUIRED`、`IAM_DEPT_NOT_FOUND`、
> `IAM_MENU_NOT_FOUND`、`IAM_TENANT_ID_REQUIRED`、`IAM_TENANT_QUOTA_INVALID`、`IAM_AUDIT_SETTINGS_REQUIRED`，
> 并复用 `IAM_ROLE_NOT_FOUND`。
>
> **回填说明**：本节曾长期停留在一份「理想码清单」（`IAM_TOKEN_EXPIRED`、`IAM_CREDENTIAL_INVALID`、
> `IAM_USER_NOT_FOUND`、`IAM_PERMISSION_DENIED` 等），与代码里实际抛出的码**双向不一致**：清单里的码无人实现、
> 实现的码无人登记。2026-09-19 依据 `IamErrorCodes` 实际内容整体重写，并消除抛出点的无码异常
> （`new BizException(NOT_FOUND, "应用不存在")` 与 `NotFoundException.of(...)` 一并收敛到 `IamErrors`）。
>
> **删除的码**：`IAM_PASSWORD_MUST_CHANGE`(403)——全仓零抛出点、零消费方。密码到期的实际机制是**登录响应标志**
> `LoginResp.requirePasswordChange`（`AuthApplicationService` 置为 `weak || expired`，前端据此切改密页，详设 IAM-20），
> 不需要一个错误码；留着只会让人以为还有第二套机制。


### AI_GATEWAY_

| `AI_GATEWAY_REDLINE_BLOCKED` | 400 | 成本红线命中，请求在触达模型前被短路拒绝（未发起 LLM 调用、未产生用量） |
| `AI_GATEWAY_QUOTA_EXCEEDED` | 429 | 租户配额超限，窗口内请求数达上限（未发起 LLM 调用） |
| `AI_GATEWAY_OUTPUT_INVALID` | 502 | 结构化输出不合规（非合法 JSON / 空响应 / 被 markdown 围栏包裹） |
| `AI_GATEWAY_INJECTION_SUSPECTED` | 400 | 用户提示疑似注入（OWASP LLM01，默认关闭，启用方自担误伤） |
| `AI_GATEWAY_CONTENT_UNSAFE` | 400 | 模型产出含不可接受内容（OWASP LLM05/09，默认关闭，启用方自担误伤） |
| `AI_GATEWAY_PROVIDER_RESPONSE_INVALID` | 502 | provider 响应不可用（无法解析 / 无 choices / 结构不符；限流、错误页、截断） |

### AI_HITL_

| `AI_HITL_NOT_FOUND` | 404 | 人工终审项不存在或已终审 |
| `AI_HITL_ALREADY_DECIDED` | 409 | 人工终审项已裁决（重复裁决拒绝） |
| `AI_HITL_REASON_REQUIRED` | 422 | 裁决原因类型缺失（reject/modify 必带 reasonType，受控字典回流） |
| `AI_HITL_TENANT_NOT_NUMERIC` | 500 | 终审记录租户标识非数值（合规留痕 fail-closed，拒绝落租户不明的处置记录） |
| `AI_HITL_INVALID_TRANSITION` | 422 | 裁决动作不在受控集合（confirm/reject/modify/escalate） |

### AI_RULE_

| `AI_RULE_NOT_FOUND` | 404 | 规则资产不存在 |
| `AI_RULE_CODE_DUPLICATED` | 409 | 规则编码租户内重复 |
| `AI_RULE_EXPRESSION_INVALID` | 422 | 表达式编译预检失败（语法错误 / 为空） |
| `AI_RULE_REGRESSION_FAILED` | 422 | 发布回归门禁未过（正/负例任一不符，逐条回显） |
| `AI_RULE_GRAY_OUT_OF_RANGE` | 422 | 灰度比例越界（0-100） |
| `AI_RULE_VERSION_NOT_FOUND` | 404 | 回滚目标版本不存在 |
| `AI_RULE_ALREADY_CURRENT_VERSION` | 409 | 回滚目标即当前版本，无需回滚 |

### AI_RAG_

| `AI_RAG_TENANT_CONTEXT_MISSING` | 500 | 检索租户上下文缺失（fail-closed：不做无租户边情的全库检索） |
| `AI_RAG_EMBEDDING_PROVIDER_FAIL` | 502 | 嵌入推理服务调用/响应异常（共享 bge-m3 provider 故障，不静默回落零向量；检索链 catch 后降级 BM25 单路 + WARN） |
| `AI_RAG_RERANK_PROVIDER_FAIL` | 502 | 重排序推理服务调用/响应异常（共享 bge-reranker provider 故障；检索链 catch 后降级 RRF 粗序 + WARN） |
| `AI_RAG_SCOPE_OVER_LIMIT` | 422 | 检索作用域切片数超容量护栏 `bone.ai.rag.max-scan`（fail-closed：超限即拒、提示收窄 doc_scope 或调大阈值，绝不静默截断；2026-10-23 新增） |
| `AI_RAG_DOC_FORBIDDEN` | 403 | 显式 doc_scope 无文档级 ACL 归属（fail-closed：接入方提供 `RagAclPort` 受限可见集合后生效，绝不静默回落全租户检索；默认无 ACL 模型时不触发；2026-10-23 新增） |
| `AI_RAG_GROUNDING_FAILED` | 422 | 生成答案未通过接地守卫 `GroundingGuard`（无引用 / 引用序号越界即幻觉引用 / 存在无支撑句子含编造的数字）。语义是**拒答**而非服务异常：调用方应作为可控合规结果返回并透出 `GroundingVerdict`，**不要重试**（重试只会再生成一段同样无支撑的内容）；2026-10-24 新增 |
| `AI_RAG_ANSWER_GENERATION_UNAVAILABLE` | 503 | 答案生成端口 `AnswerGenerationPort` 未接入（默认 `UnavailableAnswerGeneration` 显式抛错）。宁可首次调用即失败，也不静默返回空串把「忘了接生成」混进业务结果；组合根以 `@Bean` 覆盖后不再出现；2026-10-24 新增 |

### AI_APP_

| `AI_APP_TENANT_CONTEXT_MISSING` | 400 | 生产拓扑租户上下文缺失（禁入参传租户，须经鉴权链路注入 TenantContext） |

### AI_TRACE_

| `AI_TRACE_TENANT_CONTEXT_MISSING` | 500 | 证据链落盘拒绝：租户上下文缺失或非数值（不落租户不明的合规快照，fail-closed） |
| `AI_TRACE_NOT_FOUND` | 404 | 证据回放：快照不存在（REST 回放面） |
| `AI_TRACE_TENANT_DENIED` | 403 | 证据回放：快照不属于当前租户——跨租户命中显式拒绝而非静默返空（「查不到」与「不许查」必须可区分） |

### AI_DOC_

| `AI_DOC_TOO_LARGE` | 413 | 文档超过上传大小上限（默认 50MB），边读边拒，防内存耗尽型 DoS |
| `AI_DOC_TOO_MANY_PAGES` | 413 | 文档页数超过上限（默认 1000 页），拒收以防下游切片与判定失控 |
| `AI_DOC_SIDECAR_UNAVAILABLE` | 502 | Docling sidecar 不可用：重试耗尽 / 非 2xx / 响应契约不符 / 调用被中断 |
| `AI_DOC_OCR_PROVIDER_FAIL` | 502 | OCR/视觉识别服务不可用：重试耗尽 / 非 2xx / 响应契约不符 / 调用被中断 |
| `AI_DOC_READ_FAILED` | 400 | 文档输入流为空或读取失败 |

### META_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `META_RUNTIME_RECORD_NOT_FOUND` | 404 | 运行时记录不存在（含跨租户不可见 / 软删除过滤） |
| `META_RUNTIME_ENTITY_NOT_FOUND` | 404 | 未找到已发布的 RUNTIME 实体（catalog 查不到） |
| `META_RUNTIME_INVALID_QUERY` | 400 | 查询约束非法（fields/sort/q 含未建模列、格式错） |
| `META_RUNTIME_VALIDATION_FAILED` | 400 | 字段校验失败（必填缺失 / 类型不匹配） |
| `META_RUNTIME_DUPLICATE` | 409 | 唯一约束冲突（字段值已存在） |
| `META_RUNTIME_INVALID_IDENTIFIER` | 400 | 标识符非法（表名 / 列名不符合 `[a-zA-Z][a-zA-Z0-9_]*`） |
| `META_RUNTIME_ACTION_NOT_FOUND` | 404 | 非法动作：动作定义不存在或未注册 Handler |
| `META_RUNTIME_ACTION_ILLEGAL_TRANSITION` | 409 | 状态机推进非法：当前状态与 `from_status` 不匹配或已终态 |
| `META_RUNTIME_ACTION_INVALID_PARAMS` | 400 | 动作入参校验失败（必填缺失 / 非法值） |
| `META_RUNTIME_ACTION_IDEMPOTENCY_REQUIRED` | 400 | 资金类动作缺少 Idempotency-Key（防重放二次记账；开发宽限期可配，生产强制） |
| `META_RUNTIME_FIELD_PROTECTED` | 422 | 直写实体的 `state_field` 受保护字段（状态推进唯一合法入口是动作端点，§4.5） |
| `META_RUNTIME_ENTITY_FORBIDDEN` | 403 | 无实体级权限：需要 `runtime:{entityCode}:read` / `runtime:{entityCode}:write`（或通配 / platform.admin，§4.7） |
| `META_RUNTIME_FORBIDDEN_ACTION` | 403 | 无动作级权限：需要 `runtime:{entityCode}:{actionCode}` 或动作定义声明的 `permission_code`（逃逸动作门禁，§4.6） |
| `META_RUNTIME_FIELD_NOT_VISIBLE` | 403 | 字段级角色不可见：写请求体含当前用户角色不可见的字段（UI 协议 `control.props.roles` 的服务端强制，读写双侧闭环，N7） |
| `META_RUNTIME_ACTION_ORPHANED` | 409 | 动作执行孤儿态：副作用已发出、状态流转未完成，幂等重放被拒，须对账作业或人工确认后续转（§4.8.1） |
| `META_RUNTIME_REFERENCE_NOT_FOUND` | 422 | 引用/关联指向的目标记录不存在（含跨租户不可见/软删除过滤，G10） |
| `META_RUNTIME_RELATION_CONFIG_INVALID` | 500 | 关联关系声明配置非法（缺 targetEntityCode / 子表实体无 deleted 列等建模侧错误，需修正 validation_rules） |
| `META_RUNTIME_CHILD_RELATION_NOT_FOUND` | 404 | 调用方给定的子实体码在父实体上无对应 CHILD_TABLE 声明（`/records/{id}/children/{childEntityCode}`）；与上一行 500 的区别是修复主体为调用方（换子实体码）而非建模者 |
| `META_PRECONDITION_FAILED` | 412 | 乐观锁版本冲突（If-Match 与当前记录不一致） |
| `META_DOMAIN_ERROR` | 409 | 发布期物理结构漂移：模型类型与物理列类型不兼容（doc2a §328） |
| `META_UI_SCHEMA_INVALID` | 400 | 界面 schema 非法（schemaVersion≠1 / minor 非法 / JSON 非法 / UI-REF-xx 引用校验失败） |
| `META_UI_SCHEMA_VERSION_CONFLICT` | 409 | 界面 schema 并发写冲突（If-Match 锁版本不一致或 SDK 乐观锁失败） |
| `META_UI_SCHEMA_PRECONDITION_REQUIRED` | 412 | 缺 If-Match 且界面 schema 行已存在（防误覆盖） |
| `META_UI_SCHEMA_MERGE_CONFLICT` | 409 | 模板跟随合入时模板又发版（旧归并预览作废，需重跑） |
| `META_UI_SCHEMA_TEMPLATE_ASSET_INCOMPLETE` | 409 | 模板界面资产未补齐（跟随入口保持 disabled，不静默开放） |
| `META_UI_SCHEMA_STORE_UNAVAILABLE` | 503 | 迁移 0046 未执行（界面 schema 存储不可用，读路径降级回落） |
| `META_AUTO_NUMBER_CONFIG_INVALID` | 400 | 自动编号配置非法（`auto_number` 缺必填项 `field` / `prefix`、`reset` 不是 `none`/`daily`、或不是合法 JSON） |
| `META_ACTION_DEF_INVALID` | 400 | 动作定义入参非法（逃逸动作缺 `handlerBean` / 未声明幂等） |
| `META_ACTION_DEF_NOT_FOUND` | 404 | 动作定义不存在（含已软删） |
| `META_PUBLISH_BLOCKED` | 409 | 发布闸门拦截：实体存在 ERROR 级校验问题（命名/字段/关系/物理漂移/UI-REF 引用），不允许发布 |
| `META_ROW_POLICIES_INVALID` | 400 | 行级 ACL 策略配置非法（非 JSON / 缺 `rules` / 规则缺 `name`） |
| `META_RUNTIME_UI_RULES_VIOLATED` | 422 | 界面提交校验未通过（`submitRules`/`linkageRules` 服务端强制不通过） |

### MD_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `MD_META_ENTITY_NOT_FOUND` | 404 | 元数据实体不存在 |
| `MD_CATEGORY_CODE_DUPLICATE` | 409 | 分类编码重复 |
| `MD_CATEGORY_NOT_FOUND` | 404 | 分类不存在 |
| `MD_CATEGORY_STATE_INVALID` | 422 | 分类状态非法 |
| `MD_ENTITY_CODE_DUPLICATE` | 409 | 主数据实体编码重复 |
| `MD_ENTITY_FIELD_LIMIT_EXCEEDED` | 400 | 实体字段数超限 |
| `MD_EXPORT_LIMIT_EXCEEDED` | 400 | 导出条数超限 |
| `MD_FEEDBACK_NOT_FOUND` | 404 | 反馈记录不存在 |
| `MD_MODEL_DRIFT_NOT_FOUND` | 404 | 模型漂移记录不存在 |
| `MD_MODEL_DRIFT_NO_SOURCE` | 422 | 模型漂移缺少来源 |
| `MD_QUALITY_ISSUE_NOT_FOUND` | 404 | 质量问题不存在 |
| `MD_RECORD_SIZE_EXCEEDED` | 400 | 记录体积超限 |
| `MD_REF_SET_DUPLICATE` | 409 | 参考集重复 |
| `MD_REF_SET_NOT_FOUND` | 404 | 参考集不存在 |
| `MD_REF_VALUE_DUPLICATE` | 409 | 参考值重复 |
| `MD_RULE_NAME_DUPLICATE` | 409 | 质量规则名称重复 |
| `MD_SOD_VIOLATION` | 403 | md sod violation |
| `MD_STEWARD_ASSIGNMENT_NOT_FOUND` | 404 | 治理角色分配不存在 |
| `MD_STEWARD_DUPLICATE` | 409 | 治理角色重复 |
| `MD_STEWARD_ROLE_INVALID` | 400 | 治理角色非法 |
| `MD_SUBSCRIPTION_DUPLICATE` | 409 | 订阅重复 |
| `MD_SUBSCRIPTION_STATE_INVALID` | 422 | 订阅状态非法 |
| `MD_USER_CONTEXT_REQUIRED` | 401 | 缺少用户上下文 |
| `MD_WORKFLOW_APPROVAL_REQUIRED` | 422 | 需要工作流审批 |
| `MD_REF_PLATFORM_SET_IMMUTABLE` | 403 | 租户尝试写平台值域（建/改/归档）——值域为平台域 artifact，租户只读 |
| `MD_REF_PLATFORM_VALUE_IMMUTABLE` | 403 | 租户尝试修改/停用平台值——租户只能操作自己的私有扩展值 |
| `MD_META_ENTITY_NOT_PUBLISHED` | 422 | 仅已发布元数据实体可转换为主数据 |
| `MD_ENTITY_ID_REQUIRED` | 400 | 主数据实体ID必填（创建质量规则等） |
| `MD_ENTITY_NAME_DUPLICATE` | 409 | 主数据实体名称已存在 |
| `MD_FIELD_NAME_DUPLICATE` | 409 | 字段名称已存在 |
| `MD_DATA_STANDARD_DUPLICATE` | 409 | 同实体+字段已存在数据标准 |
| `MD_DATA_STANDARD_NOT_FOUND` | 404 | 数据标准不存在 |
| `MD_EXPORT_SERIALIZE_FAILED` | 500 | 主数据记录导出序列化失败 |
| `MD_FILE_EMPTY` | 400 | 上传的Excel文件为空 |
| `MD_FILE_FORMAT_INVALID` | 400 | 仅支持 .xlsx / .xls 格式 |
| `MD_FILE_READ_FAILED` | 400 | 读取上传文件失败 |
| `MD_FILE_PARSE_FAILED` | 400 | 解析Excel文件失败 |
| `MD_RULE_SEVERITY_INVALID` | 400 | 质量规则严重级别非法（可选 LOW/MEDIUM/HIGH/CRITICAL） |
| `MD_RULE_EXPRESSION_INVALID` | 400 | 质量规则表达式无法求值（缺 field/pattern、min-max 非数值等） |
| `MD_RULE_TYPE_INVALID` | 400 | 质量规则类型缺失或非法（须为 LIST/EXPRESSION，2026-10-26 联调补） |
| `MD_RECORD_DATA_PARSE_FAILED` | 500 | 主数据记录 data 不是合法 JSON |
| `MD_RECORD_FIELD_VALIDATION_FAILED` | 400 | 主数据记录未通过字段定义校验（必填/类型/长度/值域） |
| `MD_RECORD_CODE_DUPLICATE` | 409 | 同一租户+实体下 record_code 重复 |
| `MD_RECORD_EFFECTIVE_WINDOW_INVALID` | 400 | 记录生效期窗口非法（开始晚于结束） |
| `MD_RECORD_IMMUTABLE_DATA` | 400 | 已发布记录的 data 变更须走变更审批（导入 UPDATE 策略命中时拦截） |
| `MD_FIELD_RANGE_INVALID` | 400 | 字段数值值域定义非法（下限大于上限） |
| `MD_TEMPLATE_DOMAIN_DUPLICATE` | 409 | 领域模板编码已存在 |
| `MD_TEMPLATE_FIELD_SCHEMA_INVALID` | 400 | 模板字段结构非法 |
| `MD_TEMPLATE_NOT_FOUND` | 404 | 领域模板不存在 |
| `MD_TEMPLATE_NOT_PUBLISHED` | 422 | 领域模板未发布 |
| `MD_TEMPLATE_VERSION_DUPLICATE` | 409 | 模板版本已存在 |

### EXT_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `EXT_RESOURCE_NOT_FOUND` | 404 | Studio 资源不存在（扩展点/插件等通用） |
| `EXT_STATE_INVALID` | 409 | 扩展/插件状态非法 |
| `EXT_PLUGIN_NOT_FOUND` | 404 | 插件不存在（含跨租户不可见） |
| `EXT_EXT_POINT_NOT_FOUND` | 404 | 关联扩展点不存在（含跨租户不可见） |
| `EXT_PLUGIN_VERSION_NOT_FOUND` | 404 | 插件版本不存在，或插件尚无可用版本（回滚时） |
| `EXT_PLUGIN_VERSION_CONFLICT` | 409 | 同一插件下该版本号已存在 |
| `EXT_DEPLOY_STATE_INVALID` | 409 | 当前部署状态不允许该操作（未启用即发布、未部署即模拟调用） |
| `EXT_PLUGIN_PACKAGE_INVALID` | 400 | 插件包非法（非 JAR/ZIP 格式） |

### FILE_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `FILE_UPLOAD_FAILED` | 500 | 文件上传失败（存储不可用 / 写入中断） |
| `FILE_DOWNLOAD_FAILED` | 500 | 文件下载失败（对象不可读 / 存储异常） |
| `FILE_DELETE_FAILED` | 500 | 文件删除失败 |
| `FILE_NOT_FOUND` | 404 | 文件对象不存在 |
| `FILE_NAME_INVALID` | 400 | 文件名非法：含路径遍历片段、绝对路径或控制字符 |
| `FILE_TYPE_NOT_ALLOWED` | 400 | 文件扩展名不在白名单内 |
| `FILE_TENANT_CONTEXT_MISSING` | 400 | 缺少租户上下文，无法判定对象归属（失败关闭） |
| `FILE_ACCESS_DENIED` | 403 | 跨租户访问被拒绝：对象不属于当前调用方租户 |

### NOTIFICATION_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `NOTIFICATION_NOT_FOUND` | 404 | 站内信不存在（含跨租户不可见） |
| `NOTIFICATION_ACCESS_DENIED` | 403 | 站内信不属于当前调用方租户/用户，越权访问被拒 |
| `NOTIFICATION_INVALID_PARAM` | 400 | 入参非法：userId 为空或 limit 超出上限 |
| `NOTIFICATION_TENANT_MISMATCH` | 400 | 站内信写入缺少有效租户上下文，失败关闭（异步告警租户未传播） |
| `NOTIFICATION_ACCOUNT_REQUIRED` | 401 | 无有效已认证主体（JWT 主体缺失或不可解析为 Long），归属基准不可信，拒绝访问（IDOR 防护，2026-10-03） |

### INT_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `INT_CONNECTOR_NOT_FOUND` | 404 | 连接器不存在（含跨租户不可见） |
| `INT_CONNECTOR_NAME_CONFLICT` | 409 | 同一租户作用域内该连接器名称已存在 |
| `INT_CONNECTOR_TYPE_UNSUPPORTED` | 400 | 连接器类型不受支持（无对应 ExternalSystemClient 实现） |
| `INT_CONNECTOR_NOT_IMPLEMENTED` | 501 | 连接器能力未实现：协议客户端为 501 占位（INT-01 禁止假成功） |
| `INT_CONNECTOR_INVOCATION_FAILED` | 502 | 连接器调用失败：目标系统不可达/超时/返回错误/响应无法解析 —— 502 Bad Gateway 语义（本服务正常，是被调用方故障，调用方重试有意义）。与 `CONNECTOR_TYPE_UNSUPPORTED`（400，配置错）、`CONNECTOR_NOT_IMPLEMENTED`（501 占位）三者不可混用 |
| `INT_FLOW_NOT_FOUND` | 404 | 集成流程不存在（含跨租户不可见） |
| `INT_FLOW_NAME_CONFLICT` | 409 | 同一租户作用域内该流程名称已存在 |
| `INT_FLOW_NOT_ACTIVE` | 409 | 流程未激活：执行等动作要求流程处于 ACTIVE |
| `INT_FLOW_NODES_EMPTY` | 400 | 流程节点为空 |
| `INT_FLOW_START_NODE_MISSING` | 400 | 流程缺少开始节点 |
| `INT_FLOW_END_NODE_MISSING` | 400 | 流程缺少结束节点 |
| `INT_EXECUTION_NOT_FOUND` | 404 | 执行记录 / 执行日志不存在（含跨租户不可见） |

### SYS_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `SYS_CONFIG_NOT_FOUND` | 404 | 配置项不存在 |
| `SYS_ALERT_LEVEL_INVALID` | 400 | sys alert level invalid |
| `SYS_ALERT_RECORD_NOT_FOUND` | 404 | sys alert record not found |
| `SYS_ALERT_RULE_INVALID` | 400 | sys alert rule invalid |
| `SYS_ALERT_STATUS_INVALID` | 400 | sys alert status invalid |
| `SYS_CONFIG_KEY_CONFLICT` | 409 | sys config key conflict |
| `SYS_CONFIG_KEY_INVALID` | 400 | sys config key invalid |
| `SYS_CONFIG_ENCRYPT_KEY_MISSING` | 500 | 标记敏感（encrypted=true）但未配置加密密钥（BONE_CONFIG_ENCRYPT_KEY），拒绝以明文落库（fail-closed） |
| `SYS_CONFIG_SNAPSHOT_EMPTY` | 400 | sys config snapshot empty |
| `SYS_CONFIG_SNAPSHOT_INVALID` | 400 | sys config snapshot invalid |
| `SYS_CONFIG_SNAPSHOT_READ_FAILED` | 400 | sys config snapshot read failed |
| `SYS_CONFIG_SNAPSHOT_TOO_LARGE` | 400 | sys config snapshot too large |
| `SYS_CONFIG_TYPE_INVALID` | 400 | sys config type invalid |
| `SYS_LOG_LEVEL_INVALID` | 400 | sys log level invalid |
| `SYS_LOG_NOT_FOUND` | 404 | sys log not found |
| `SYS_SCHEDULE_TASK_CRON_INVALID` | 400 | sys schedule task cron invalid |
| `SYS_SCHEDULE_TASK_HANDLER_NOT_FOUND` | 404 | sys schedule task handler not found |
| `SYS_SCHEDULE_TASK_NOT_FOUND` | 404 | sys schedule task not found |
| `SYS_SCHEDULE_TASK_RUN_FAILED` | 500 | sys schedule task run failed |
| `SYS_SCHEDULE_TASK_STATUS_INVALID` | 400 | sys schedule task status invalid |
| `SYS_ALERT_RULE_NOT_FOUND` | 404 | 告警规则不存在 |
| `SYS_DICT_TYPE_NOT_FOUND` | 404 | 字典类型不存在（含跨租户不可见） |
| `SYS_DICT_TYPE_CODE_CONFLICT` | 409 | 同一租户作用域内该类型编码已存在 |
| `SYS_DICT_TYPE_READONLY` | 403 | 内置字典类型不可删/不可改编码，或该类型项对租户只读 |
| `SYS_DICT_TYPE_IN_USE` | 409 | 字典类型下仍有项，不允许删除 |
| `SYS_DICT_ITEM_NOT_FOUND` | 404 | 字典项不存在（含跨租户不可见） |
| `SYS_DICT_ITEM_CODE_CONFLICT` | 409 | 同一类型下该 code 已存在（uk_dict_item） |
| `SYS_DICT_ITEM_HAS_CHILDREN` | 409 | 字典项仍有子项，不允许删除 |
| `SYS_DICT_ITEM_DELETE_REQUIRES_DISABLED` | 409 | 删除被拒：仅停用（DISABLED）终态可删——删除是 breaking 变更，必须先弃用过渡（界面设计器字典打通 v1.1 §4.4） |
| `SYS_DICT_ITEM_STATE_TRANSITION_INVALID` | 409 | 生命周期状态迁移非法（生效→弃用→停用，见界面设计器字典打通 v1.1 §4.5） |
| `SYS_DICT_PARENT_NOT_FOUND` | 400 | 父项编码在同类型下不存在 |
| `SYS_DICT_HIERARCHY_NOT_FOUND` | 404 | 层级关系不存在（该项尚未挂到指定层级视图） |
| `SYS_DICT_PARENT_NOT_ALLOWED` | 400 | 非 CASCADE 类值域不允许设置父项 |
| `SYS_DICT_CYCLE_DETECTED` | 409 | 移动后会出现父子环 |
| `SYS_DICT_CASCADE_DEPTH_EXCEEDED` | 400 | 层级深度超过该值域 maxDepth |
| `SYS_DICT_CODE_INVALID` | 400 | 字典编码非法（空值/超长/含空白） |
| `SYS_DICT_CATEGORY_INVALID` | 400 | 值域分类非法（非 ENUM/LIST/CASCADE） |
| `SYS_DICT_ENUM_CLASS_INVALID` | 400 | 绑定枚举类不可用（未绑定/不存在/非枚举/非白名单包） |
| `SYS_DICT_IMPORT_TOO_LARGE` | 400 | 导入条目数超过单批上限 |
| `SYS_DICT_VALUE_INVALID` | 400 | 值不符合值域定义（数据类型或格式正则不匹配） |
| `SYS_DICT_EFFECTIVE_RANGE_INVALID` | 400 | 生效区间非法（开始时间晚于结束时间） |

### GEN_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `GEN_TEMPLATE_NOT_FOUND` | 404 | 代码模板不存在（含跨租户不可见） |
| `GEN_GENERATION_FAILED` | 500 | 代码生成执行失败（模板渲染/写盘等运行时异常） |
| `GEN_TENANT_CONTEXT_MISSING` | 400 | 租户上下文缺失：请求未携带有效租户且当前上下文取不到租户，失败关闭 |

### GW_

> 网关传输层错误码（设计稿 §4.2）。网关不产生业务错误码，仅传输层错误；信封与平台 `ApiResponse` 同形。

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `GW_UNAUTHORIZED` | 401 | 无效或缺失 token |
| `GW_RATE_LIMITED` | 429 | 触发限流（响应头含 Retry-After） |
| `GW_UPSTREAM_UNAVAILABLE` | 503 | 下游不可用 / 熔断打开 |
| `GW_ROUTE_NOT_FOUND` | 404 | 无匹配路由（预留：当前 404 由 Spring Cloud Gateway 默认产生，尚未走统一信封） |

### BP_

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `BP_ORDER_NOT_FOUND` | 404 | 订单不存在（含跨租户不可见） |
| `BP_PAYMENT_CALLBACK_SOURCE_NOT_ALLOWED` | 403 | bp payment callback source not allowed |
| `BP_ORDER_STATUS_CONFLICT` | 409 | 订单当前状态不允许该操作 |
| `BP_ORDER_STATUS_INVALID` | 400 | 订单状态查询入参非法 |
| `BP_ORDER_STOCK_INSUFFICIENT` | 409 | 下单商品库存不足（同步预校验失败） |
| `BP_ORDER_PRODUCT_NOT_PUBLISHED` | 409 | 下单商品未发布（不可下单） |
| `BP_ORDER_CHANNEL_SOURCE_INVALID` | 400 | 订单来源渠道码非法（不在字典 source_channel 已启用选项内） |
| `BP_PAYMENT_NOT_FOUND` | 404 | 支付单不存在（含跨租户不可见） |
| `BP_PAYMENT_STATUS_CONFLICT` | 409 | 支付单当前状态不允许该操作 |
| `BP_PAYMENT_SIGNATURE_INVALID` | 401 | 渠道回调签名校验失败（不可信调用方） |
| `BP_PAYMENT_CHANNEL_PREPAY_FAILED` | 502 | 渠道预下单失败（上游依赖故障） |
| `BP_CHANNEL_NOT_FOUND` | 404 | 销售渠道未注册（含跨租户不可见） |
| `BP_CHANNEL_CODE_INVALID` | 400 | 渠道码非法（不在 `ChannelCode` 枚举内） |
| `BP_CHANNEL_DISABLED` | 409 | 渠道已停用，不参与拉单 / 上架 / 发货 |
| `BP_CHANNEL_PRODUCT_NOT_FOUND` | 404 | 渠道商品不存在（该商品未上架到此渠道） |
| `BP_CHANNEL_PRODUCT_STATUS_CONFLICT` | 409 | 渠道商品当前状态不允许该操作（仅 ONLINE 可下架） |
| `BP_CHANNEL_PRODUCT_REJECTED` | 502 | 渠道侧拒绝上架 / 下架 / 库存同步（上游依赖故障） |
| `BP_CHANNEL_BROADCAST_NOT_FOUND` | 404 | 渠道广播任务不存在 |
| `BP_CHANNEL_BUYER_NOT_FOUND` | 404 | 渠道买家映射不存在（未绑定内部客户，且未开启自动建影子客户） |
| `BP_CHANNEL_BUYER_ALREADY_BOUND` | 409 | 渠道买家已绑定其它内部客户（重复绑定会污染订单归属） |
| `BP_CHANNEL_CREDENTIAL_MISSING` | 500 | 渠道开放平台凭证缺失（未配置 appKey/appSecret 即走真实通道） |
| `BP_CHANNEL_OPENAPI_FAILED` | 502 | 渠道开放平台调用失败（网络/超时/解析异常，重试通常有效） |
| `BP_CHANNEL_OPENAPI_REJECTED` | 502 | 渠道侧开放平台拒绝了本次调用（已送达被拒，重试无意义） |
| `BP_INVENTORY_NOT_FOUND` | 404 | 库存记录不存在（商品 + 仓库维度未建储） |
| `BP_INVENTORY_INSUFFICIENT` | 409 | 可用库存不足（预留数量超过可用量） |
| `BP_INVENTORY_QUANTITY_INVALID` | 400 | 库存数量非法（入库/扣减/预留/确认/释放的数量非正）—— 与「可用量不足」的 409 语义不同：调用方需修正数量参数，而非减少数量或换仓 |
| `BP_SHIPMENT_NOT_FOUND` | 404 | 发货单不存在（含跨租户不可见） |
| `BP_SHIPMENT_STATUS_CONFLICT` | 409 | 发货单当前状态不允许该操作（发货需运单号、签收需已发货） |
| `BP_SHIPMENT_TRACKING_NO_REQUIRED` | 400 | 发货缺少物流运单号 |
| `BP_REPLENISHMENT_NOT_FOUND` | 404 | 补货单不存在（含跨租户不可见） |
| `BP_REPLENISHMENT_STATUS_CONFLICT` | 409 | 补货单当前状态不允许该操作（提交/审批/入库状态机） |
| `BP_REPLENISHMENT_STATUS_INVALID` | 400 | 补货单状态值非法（查询筛选等入参） |
| `BP_REPLENISHMENT_DUPLICATE_OPEN` | 409 | 同商品+仓库已有未完结补货单（防重复开单） |

> **样板实现范围**：码常量在 `com.bone.blueprint.common.BlueprintErrorCodes`（只承载稳定码字符串与语义）；
> **「码 → HTTP 状态」的唯一真源是 `com.bone.blueprint.common.BlueprintErrors` 的 `DEFAULT_HTTP_STATUS` 表**（与本表逐行对应），
> 抛出方走 `BlueprintErrors.of(码, 上下文)`（或 `orElseThrow` 用的 `BlueprintErrors.supplier(码, 上下文)`），
> **不在抛出点手写状态数字**。新增码若忘记登记状态，`BlueprintErrors` 类加载即抛 `IllegalStateException`（fail fast）。
>
> **为何要收成一张表**：`BizException` 的首参是 HTTP 状态、业务码只能拼进 message，两者天然是两份数据。散在各抛出点手写
> `new BizException(HTTP 状态, 码 + ": " + 说明)` 时，任一处不一致都无机制发现。`BizException(String)` 的默认码是 **500**，
> 用它等于把「查不到 / 状态冲突 / 参数错」都报成服务端故障（本项目已据此修正 404、400 与库存不足 500 三处误报）。

### META_

落地范围：`bone-metadata-server` 的 `catalog` 上下文 —— `CatalogErrorCodes`（码）+ `CatalogErrors`（码→状态唯一真源 + fail-fast）。

此前该模块**只有码类没有状态表**，全部抛出点退化为 `BizException.of(...)`，而这些重载无一携带 `errorCode`
⇒ `ProblemDetail.errorCode` 恒空、前端拿不到 i18n 键、监控只能按中文聚合；且状态被兜底成 500，
把「查不到 / 冲突 / 参数非法」全报成服务端故障（污染 5xx 告警与 SLO）。2026-10-07 已收口。

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `META_ENTITY_NOT_FOUND` | 404 | 实体不存在（含跨租户不可见） |
| `META_ENTITY_CODE_CONFLICT` | 409 | 实体编码已存在（软删实体曾发布/归档时编码不可复用） |
| `META_ENTITY_TABLE_NAME_CONFLICT` | 409 | 实体表名已存在（软删实体曾发布/归档时表名不可复用） |
| `META_ENTITY_COPY_CODE_REQUIRED` | 400 | 复制实体必须提供新编码 |
| `META_ENTITY_COPY_TABLE_NAME_REQUIRED` | 400 | 复制实体必须提供新表名 |
| `META_ENTITY_NOT_RUNTIME` | 409 | 仅 RUNTIME 实体支持物理结构维护（非 RUNTIME 实体无物理表） |
| `META_FIELD_NOT_FOUND` | 404 | 字段不存在（含跨租户不可见） |
| `META_FIELD_CODE_CONFLICT` | 409 | 字段编码在同实体下已存在 |
| `META_FIELD_ALLOCATE_METADATA_INVALID` | 400 | 批量分配扩展字段入参非法（列表空 / 缺 `appCode`·`bizIdentityCode`·`entityType`·`tenantId`·`name` / `dataType` 非法 / `columnName` 预置）。守卫位置：`MetadataController#validateForAllocation` |
| `META_RELATION_NOT_FOUND` | 404 | 关系不存在（含跨租户不可见） |
| `META_TEMPLATE_NOT_FOUND` | 404 | 模板不存在（含跨租户不可见） |
| `META_TEMPLATE_CODE_CONFLICT` | 409 | 模板编码已存在 |
| `META_TEMPLATE_NOT_PUBLISHED` | 409 | 模板尚未发布，不可实例化（仅 status==1 的已发布模板可实例化） |
| `META_TEMPLATE_ID_REQUIRED` | 400 | 模板 ID 不能为空（实例化入参缺失） |
| `META_PHYSICAL_TABLE_NOT_FOUND` | 404 | 物理表不存在，无法导入（发布期物理结构不存在） |
| `META_UI_SCHEMA_INVALID` | 400 | 界面 schema 非法（结构/引用校验失败，UI-REF-xx 见校验面板） |
| `META_UI_SCHEMA_VERSION_CONFLICT` | 409 | 界面 schema 并发冲突（If-Match 锁版本与库内不一致） |
| `META_UI_SCHEMA_TEMPLATE_ASSET_INCOMPLETE` | 409 | 模板界面资产缺失（跟随入口保持 disabled） |
| `META_UI_SCHEMA_MERGE_CONFLICT` | 409 | 模板跟随合入冲突（模板又发版或草稿被并发修改，重跑归并预览） |
| `META_UI_SCHEMA_STORE_UNAVAILABLE` | 503 | 界面 schema 存储不可用（迁移 0046 未执行；写路径 503，读路径静默降级） |
| `META_UI_SCHEMA_PRECONDITION_REQUIRED` | 412 | 缺 If-Match 前置条件（行已存在时防误覆盖，刷新后重试） |
| `META_DOMAIN_ERROR` | 409 | 发布期物理结构漂移拦截：模型类型与物理列类型不兼容（doc2a §328） |
| `META_ENUM_SOURCE_INVALID` | 400 | 选项源（enum_source）声明非法：非 JSON / 缺 ref.typeCode / mode 越界（doc 11 §9） |
| `META_ENUM_SOURCE_RESOLVE_FAILED` | 502 | 选项源解析失败：字典服务不可达或返回空值域，保存/发布整体回滚——不接受「绑定成功但选项为空」（doc 11 §9） |
| `META_MIGRATE_CONFLICT_UNCONFIRMED` | 409 | L0→L1 迁移存在「同码不同义/同义不同码」告警但未确认（MDM match/merge：机器报疑、人做裁决，需 `confirmConflicts=true`；界面设计器字典打通 v1.1 §5.3） |
| `META_MIGRATE_ALREADY_BOUND` | 409 | 字段已绑定真源，不可重复迁移（会冲掉既有快照与覆写关系；v1.1 §5.3） |
| `META_MIGRATE_TARGET_UNRESOLVED` | 502 | 迁移目标值域不可达或不存在，无法做 diff ⇒ 迁移无从判定（v1.1 §5.3） |
| `META_MIGRATE_MERGE_FAILED` | 502 | 「并入字典」分支写入真源失败——fail-closed：字典侧没建成就绝不绑定（v1.1 §5.3） |

> `META_ENTITY_CODE_CONFLICT` / `META_ENTITY_TABLE_NAME_CONFLICT` 两处收口前经 `of(String)`
> 兜底成 **500**，现为 **409**——属**有意的状态纠正**，不是回归。

---

### SC_ (synap-claim 智能理赔平台)

| errorCode | HTTP | 说明 |
|-----------|------|------|
| `SC_CLAIM_NOT_FOUND` | 404 | 案件不存在或不可见（租户隔离下的统一 404 语义，防枚举） |
| `SC_CLAIM_STATUS_CONFLICT` | 409 | 状态冲突（当前状态不允许该动作） |
| `SC_CLAIM_REPORT_NOT_FOUND` | 404 | 报案不存在或不可见（1:N 的“一”，租户隔离防枚举） |
| `SC_CLAIM_REPORT_CLOSED` | 409 | 报案已关闭，不再接受新赔案（CLOSED 态分案被拒） |
| `SC_CLAIM_CONCURRENT_CONFLICT` | 409 | 乐观锁冲突（版本竞争重试后仍失败） |
| `SC_CLAIM_POLICY_NOT_ACTIVE` | 400 | 保单不存在/未生效（报案前置校验） |
| `SC_CLAIM_POLICY_KEY_REQUIRED` | 400 | 报案未提供任何保单标识（平台保单号与保司保单号均为空） |
| `SC_CLAIM_POLICY_AMBIGUOUS` | 422 | 保司保单号命中多张可用保单，无法唯一确定赔案归属（须改传平台保单号） |
| `SC_CLAIM_POLICY_NUMBER_CONFLICT` | 422 | 同一请求的平台保单号与保司保单号指向不同保单 |
| `SC_CLAIM_OUT_OF_POLICY_PERIOD` | 400 | 出险时间不在保单有效期内 |
| `SC_CLAIM_SHARED_POOL_LIMIT_CONFLICT` | 409 | 共享保额（共保）池初始额度不一致：同一被保人同一共保代码下多个责任限额冲突，fail-closed 拦住配置矛盾 |
| `SC_CLAIM_INSURED_MISMATCH` | 400 | 被保人不匹配（假名化 ID 比对失败） |
| `SC_CLAIM_REJECT_REASON_REQUIRED` | 400 | 拒赔五要素缺失（REJECTED 必填） |
| `SC_CLAIM_REVIEWER_CONFLICT` | 409 | 双人复核人必须为非第一审核人（职责分离） |
| `SC_CLAIM_EVIDENCE_NOT_FOUND` | 404 | 材料不存在或不可见 |
| `SC_CLAIM_EVIDENCE_DUPLICATED` | 409 | 重复材料（同案件同内容哈希） |
| `SC_CLAIM_EVIDENCE_LIMIT_EXCEEDED` | 400 | 材料份数超限（单案件 ≤20 份） |
| `SC_CLAIM_EVIDENCE_LOCKED` | 409 | 证据已锁定（锁定后禁止回填/补录） |
| `SC_CLAIM_EVIDENCE_DIFF_INVALID` | 400 | 影像作业台增量 diff 入参非法（空变更 / 保留键 / 非法字段码或值） |
| `SC_CLAIM_EVIDENCE_VERSION_CONFLICT` | 409 | 影像作业台版本过期（材料已被他人修改，请刷新后重试） |
| `SC_CLAIM_EVIDENCE_WORKFLOW_REJECTED` | 422 | 影像作业台批量前置不成立（空批次 / 跨案件 / 未锁定推送 / 锁定后删除等） |
| `SC_CLAIM_LIABILITY_NOT_FOUND` | 400 | 未找到有效责任配置（计划未配置或已失效） |
| `SC_CLAIM_LIABILITY_INVALID_ARGUMENT` | 400 | 责任配置数值非法（比例/免赔/额度等不可解析，已中断写入） |
| `SC_CLAIM_FLOW_CONFIG_INVALID` | 400 | 决策图流程配置非法（跳过节点不在白名单 / 配置 JSON 无法序列化），写入期拒绝 |
| `SC_CLAIM_AI_FEEDBACK_INVALID` | 400 | AI 建议回流事件非法（未知字段 / 非 AI_ASSISTED 却裁决 / 原因码缺失或越界 / 盲标禁区 / modifiedFields 白名单命中）；AI 不碰钱的服务端闸门 |
| `SC_CLAIM_AI_FEEDBACK_CONFLICT` | 409 | eventId 已落库但载荷不同，拒绝覆盖已存审计事实（幂等重放不成立） |
| `SC_CLAIM_SEARCH_KEYWORD_INVALID` | 400 | 跨键检索参数非法（关键词长度 2..64 / 危险字符 / limit 1..20），护栏显式拒绝不做静默裁剪 |
| `SC_CLAIM_TASK_NOT_FOUND` | 404 | 任务不存在（含已逻辑删除 / 跨租户按不存在处理，不泄露存在性） |
| `SC_CLAIM_TASK_CONFLICT` | 409 | 任务并发冲突：并发自领乐观锁失败（抢单撞车）或同案同类型已存在生效任务（唯一键冲突）；不重试、不静默改派 |
| `SC_CLAIM_CONFIG_RATCHET_VIOLATION` | 400 | 配置放宽被拒（相对当前生效值逐字段比较，只允许相等或更严格；先收紧后放宽同样拒绝） |
| `SC_CLAIM_CONFIG_WRITE_DISABLED` | 403 | 写 API 开关关闭或未配置（fail-closed），配置写请求一律拒绝，治理页回落只读 |
| `SC_CLAIM_CONFIG_INVALID` | 400 | 配置请求非法（未知键 / 类型错误 / 越界值），写入期拒绝而非静默忽略（配了不生效） |,
| `SC_CLAIM_REREVIEW_NOT_FOUND` | 404 | 独立复审任务不存在（含跨租户按不存在处理，不泄露存在性） |
| `SC_CLAIM_REREVIEWER_CONFLICT` | 409 | 独立复审人冲突：复审人=初审人（含空白绕过）或与登记复审人不一致；职责分离失效须单列告警，不复用复核冲突码 |
| `SC_CLAIM_ADJUST_NOT_FOUND` | 404 | 理算记录不存在 |
| `SC_CLAIM_ADJUST_STATUS_INVALID` | 422 | 理算状态不允许作为出金依据（`UNFROZEN`/`ROLLBACKED`：记录存在但该版本已作废/待重算） |
| `SC_CLAIM_ADJUST_EVIDENCE_NOT_LOCKED` | 422 | 证据未锁定即发起理算（请求合法，理算前置不成立；原登记 409 与代码不符，2026-11-02 校正） |
| `SC_CLAIM_QUOTA_NOT_FOUND` | 404 | 额度账户不存在 |
| `SC_CLAIM_QUOTA_INSUFFICIENT` | 422 | 可用额度不足（占额被拒；请求合法而业务前提不成立，原登记 400 与代码不符，2026-11-02 校正） |
| `SC_CLAIM_QUOTA_STATE_CONFLICT` | 409 | 额度状态冲突（已确认禁止清除/重算） |
| `SC_CLAIM_SETTLEMENT_NOT_FOUND` | 404 | 结算单不存在 |
| `SC_CLAIM_SETTLEMENT_CONFLICT` | 409 | 结算状态冲突（已终态不可操作） |
| `SC_CLAIM_APPEAL_NOT_FOUND` | 404 | 申诉记录不存在 |
| `SC_CLAIM_APPEAL_EXPIRED` | 422 | 申诉超出 48h 受理时限（§6.6，申诉窗口已关闭；与"参数填错"区分开） |
| `SC_CLAIM_INSPECTION_NOT_FOUND` | 404 | 抽检单不存在（后督抽检，A9） |
| `SC_CLAIM_INSPECTION_CONFLICT` | 409 | 抽检单状态冲突（已结论不可改写 / 同案重复发起） |
| `SC_CLAIM_POLICY_NOT_FOUND` | 404 | 保单不存在或不可见（配置面；租户隔离下的统一 404 语义，防枚举） |
| `SC_CLAIM_POLICY_DUPLICATED` | 409 | 保单号已存在（同租户下 `policy_no` 唯一） |
| `SC_CLAIM_POLICY_TYPE_CONFLICT` | 422 | 保单类型与被保人清单矛盾（个人保单只能有 1 名被保人） |
| `SC_CLAIM_PLAN_NOT_FOUND` | 404 | 保障计划不存在或不可见（配置面） |
| `SC_CLAIM_PLAN_DUPLICATED` | 409 | 计划编码已存在（同保单下 `plan_code` 唯一） |
| `SC_CLAIM_COVERAGE_NOT_FOUND` | 404 | 保障项/险种不存在或不可见（配置面） |
| `SC_CLAIM_COVERAGE_DUPLICATED` | 409 | 险种编码已存在（同计划下 `coverage_code` 唯一） |
| `SC_CLAIM_DECISION_NOT_FOUND` | 404 | 案件尚无决策执行记录（轨迹回放无对象，区别于案件不存在） |
| `SC_CLAIM_DECISION_ACTIVE_CONFLICT` | 409 | 同案已有活跃决策执行（不允许并发重跑；工作台「决策图」改为只读取最近轨迹，不该命中此码） |
| `SC_CLAIM_RECON_DIFF_NOT_FOUND` | 404 | 对账差异不存在或不可见（租户隔离下的统一 404 语义，防枚举） |
| `SC_CLAIM_RECON_DIFF_CONFLICT` | 409 | 对账差异状态冲突（已处置不可再次处置 / 处置结论非法；不静默幂等） |
| `SC_CLAIM_EVAL_SAMPLE_QUERY_INVALID` | 400 | 评测样本导出参数非法：时间窗缺失/倒置/跨度 >31 天，或条数超出 1..500。护栏目的是防全库扫描，**显式拒绝而非静默裁剪**（裁剪会让调用方以为拿到了全量）；单独给码而不让 `IllegalArgumentException` 冒泡，是因为全局兜底会把它翻成 500，把调用方参数错误报成服务故障并污染 SLI |
| `SC_CLAIM_AI_RUNTIME_HEALTH_QUERY_INVALID` | 400 | AI 运行期健康度查询参数非法：时间窗缺失/倒置/跨度 >31 天。与评测导出同一条护栏纪律（显式拒绝、不静默裁剪）；**单独给码而不复用评测码**，是因为运维看到 `SC_CLAIM_EVAL_SAMPLE_QUERY_INVALID` 会去查评测导出，而错误其实在健康度查询——把排查方向引错比没有码更费时间 |
| `SC_CLAIM_AI_ROLLOUT_QUERY_INVALID` | 400 | AI 放量快照查询参数非法：时间窗缺失/倒置/跨度 >31 天。与健康度、评测导出同一条护栏纪律（显式拒绝、不静默裁剪）；**单独给码而不复用健康度码**，是因为看到 `SC_CLAIM_AI_RUNTIME_HEALTH_QUERY_INVALID` 会去查轨迹聚合，而错误其实在放量窗口——排查方向被引到另一个端点比没有码更费时间 |
| `SC_CLAIM_BLIND_LABEL_NOT_FOUND` | 404 | 独立盲标任务不存在（或已逻辑删除）。跨租户读一律按不存在处理（不泄露任务存在性），与保单/案件同一条纪律 |
| `SC_CLAIM_BLIND_LABEL_CONFLICT` | 409 | 盲标任务状态冲突：重复提交（结论不可改写）/ 未提交先解盲 / 同案已有未解盲任务（两个标注人并行盲标无法归因）/ AI 快照序列化失败。与抽检冲突码同款：不静默幂等，让调用方看到为什么 |
| `SC_CLAIM_BLIND_LABEL_PAYLOAD_FORBIDDEN` | 422 | 盲标载荷含 AI 痕迹键（`FORBIDDEN_PAYLOAD_KEYS` 扫描命中）。**单独给码而非并入 409**：这是防反馈环闸门被主动绕过的信号，监控里应单列——出现即说明有人在往标注载荷里塞 AI 建议，属纪律事件不是参数手滑 |
| `SC_CLAIM_BLIND_LABEL_ANNOTATOR_CONFLICT` | 409 | 标注人与本案后督抽检质检人相同：同一人先对着 AI 建议检过再「盲标」，盲标已被既有印象污染，产出的是自我确认不是独立判定（Sculley feedback loops 的入库防线） |
| `SC_CLAIM_CONSENT_WITHDRAWN` | 422 | 被保险人已撤回同意（PIPL 第 15 条）：处理类用例（分配/初审/理算回填/核赔/复核/自动通过/补件）一律拒绝，请求本身合法而处理前提已失效；关单/挂起/申诉不受限——撤回语义是「停止新处理」而非「冻结案件」，否则案件永久悬空 |
| `SC_CLAIM_MAPPING_IMPORT_REJECTED` | 400 | 映射批量导入被整批拒绝（文件不可解析或超过单批 2000 行上限）：行级错误走结果对象不抛异常，只有「整批不可用」才用此码；覆盖项维度非法/覆盖项不存在同用此码（请求内容不合法，故 400） |
| `SC_CLAIM_BIZ_IDENTITY_INVALID` | 422 | 引用的业务主体（bizIdentityCode）不合法：主体不存在，或已停用/终止。请求本身合法，是引用的主数据前提不成立，故 422；主体码是映射层的键，挂着不存在的主体码会在该键下建出无人维护的映射队列，挂着已停用主体等于绕过「停用保司冻结映射面」的运营动作 |
| `SC_CLAIM_INSURED_BINDING_MISSING` | 403 | 服务端派生被保人标识开关开启时，当前登录主体未登记可信绑定（`bone.claim.insured-id-hash.bindings.<userId>`）。身份前提不成立即 fail-closed 拒绝建案，不回显主体 ID、不退化为采信请求体值；403 而非 500 表示这是授权前提缺失不是服务故障 |
| `SC_CLAIM_INSURED_HASH_CLIENT_CONFLICT` | 403 | 请求体携带的被保人标识与服务端派生值不一致。客户端不得覆盖身份派生结果；空值仍允许（新渠道不传该字段），非空只作一致性校验位，不一致即拒绝。403 表身份校验失败， fail-closed 不降级 |
| `SC_CLAIM_REVERSAL_REQUIRED` | 409 | 已支付案件打回前必须先完成冲正（退款回冲）：请求合法、案件状态也允许打回，缺的是「资金已冲正」这一事实前提；无签核资金路径不允许留「账上已付、案件打回重办」缺口，写入期硬拒、不事后补偿 |
| `SC_CLAIM_AGENT_CONFLICT` | 409 | 代理区间冲突：同一被代理人同一时段已有生效代理，或代理区间非法（止不晚于起/主体为空）；同款 t_claim_task 生成列唯一键口径，事前查重+唯一键兜底恰一条 ACTIVE |
| `SC_CLAIM_INSPECTION_ACTION_INVALID` | 400 | 抽检处置入参非法：结论非 PASS/REJECT/BACK，或打回（BACK）未填原因；请求内容不合法故 400，写入期拒绝而非静默登记 |
| `SC_CLAIM_EVIDENCE_UNCLEAR_BLOCKS_LOCK` | 422 | 证据集含不清晰/不完整影像，阻断锁定进入理算：请求合法、案件状态允许，缺的是「所有影像可入理算」事实前提；写入期硬拒避免「看图不清却已锁定出金」，明细（哪几张 UNCLEAR/INCOMPLETE）随 detail 返回供前端定位 |
| `SC_CLAIM_AI_GATE_BLOCKED` | 422 | AI 能力就绪闸门未通过，自动通过被守门拦截转人工：请求合法，是部署态闸门/写开关前提不成立；fail-closed 绝不因展示层绿放行资金，blocker 明细随 detail 返回 |
| `SC_CLAIM_REPORT_NOT_FOUND` | 404 | 报案不存在或不可见（与 `SC_CLAIM_NOT_FOUND` 同口径的租户隔离 404，防枚举）。报案与赔案拆分后二者是不同命名空间，**不能**用赔案号查报案 —— 前缀不匹配在入参校验即拒，本码只表达「号合法但查无此案」 |
| `SC_CLAIM_REPORT_CLOSED` | 422 | 报案已关闭，不再受理新赔案：请求合法、报案号也存在，缺的是「该案仍可追加」这一前提（报案状态 CLOSED）。422 而非 404 —— 资源在，是不允许这个动作；文案须带当前状态，否则用户会以为传错号 |
| `SC_CLAIM_REPORT_CONTEXT_MISMATCH` | 400 | 追加赔案的请求试图覆盖事故维度（保单号/计划/被保人/出险时间）：这些值一律从报案继承，允许覆盖等于允许把 A 保单的赔付挂到 B 事故上。400 而非 422 —— 请求内容本身不合法（传了不该传的字段），detail 点名字段 |
| `SC_CLAIM_REJECT_EVIDENCE_REF_INVALID` | 400 | 拒赔「证据位置」锚点格式非法（请求入参形状非法，非业务前提）：拒赔文书必须写可定位原件的位置 `EV-001` 或 `EV-001#p2`（#p 为影像页码），禁止自由文本/排序号/路径混入，否则申诉复核无法回放原件；与 `CLAIM_REJECT_REASON_REQUIRED` 同族，仅接单条决策端点（批量端点契约不带此字段） |
| `SC_CLAIM_REJECT_REASON_INVALID` | 400 | 受控拒赔原因码非法（入参形状非法）：rejectType 不在字典真源 `ClaimDictApplicationService.REJECT_REASON_CODES`（01-13/20/30/40 共 16 码）内即拒，与「缺失码」`CLAIM_REJECT_REASON_REQUIRED` 分开定位；白名单与前端 codegen 字典同源，杜绝「前端受控、后端照收」双口径 |
| `SC_CLAIM_SIGN_BATCH_NOT_FOUND` | 404 | 签收批次不存在或不属于当前租户（跨租户读一律按不存在处理，防枚举），与案件/报案同一条租户隔离纪律 |
| `SC_CLAIM_SIGN_STATUS_CONFLICT` | 409 | 签收批次状态冲突：当前状态不允许该动作（跳步/终态再操作），或并发下已被他人签收（CAS 影响行数 0）。不静默幂等，让调用方看到「请刷新」而不是错误地以为成功 |
| `SC_CLAIM_SIGN_PUSH_INVALID` | 400 | 线上签收回执入参非法：businessKey 缺失，或 Idempotency-Key 超过 64 字符（对齐 DB varchar(64)，超长写入会静默失败）。显式拒绝而非裁剪，保证重试同键语义 |
| `SC_CLAIM_SIGN_PARTICIPANTS_EMPTY` | 422 | 线下签收名单为空：请求本身合法，缺的是「至少一名赔案参与人」这一业务前提（空批次签收没有意义），故 422 而非 400 |
| `SC_CLAIM_STAKEHOLDER_NOT_FOUND` | 404 | 干系人不存在或不属于该案件/租户：与案件同口径的租户隔离 404，防枚举；禁止用跨案干系人 ID 探测人员存在性 |
| `SC_CLAIM_STAKEHOLDER_PROFILE_INVALID` | 400 | 干系人扩展信息补录形状非法：份额越界、对公主体缺企业名/信用代码、或请求试图覆盖实名/角色/账户等禁改字段（禁改字段命中即拒，不静默忽略） |
| `SC_CLAIM_BENEFIT_SHARE_INVALID` | 422 | 受益份额业务前提不成立：已登记份额合计超过 100%、合计为 0、或关联受益行跨案/自关联；请求本身合法，是合同事实不自洽 |
| `SC_CLAIM_STAKEHOLDER_VERSION_CONFLICT` | 409 | 干系人补录并发覆盖：@Version 乐观锁不匹配；必须刷新后重试，不静默覆盖他人的补录 |
| `SC_CLAIM_GAP_NOT_FOUND` | 404 | 审核缺口不存在于路径案件：gapKey 必须以路径 claimId 开头，跨案写入按不存在处理（不用 400/403，避免用它案缺口探测他案是否存在） |
| `SC_CLAIM_GAP_DISPOSITION_INVALID` | 400 | 缺口处置入参非法：处置结论越界（只允许 DEFERRED/DONE）、缺少处置人或来源、说明超长；值域由领域对象守，服务端不猜意图 |
| `SC_CLAIM_GAP_VERSION_CONFLICT` | 409 | 缺口处置并发覆盖：客户端带回的 expectedVersion 与库中最新一条不一致（他人已改）；刷新后重试，不静默覆盖他人的判断 |

---

## 7. HTTP 与业务码对照（速查）

| 场景 | HTTP | 推荐 errorCode |
|------|------|----------------|
| 参数缺失/格式错误 | 400 | `COMMON_VALIDATION_FAILED` + `errors[]` |
| 未登录 | 401 | `COMMON_UNAUTHORIZED` / `IAM_*` |
| 无权限 | 403 | `COMMON_FORBIDDEN`（平台统一）/ 域内语义码 |
| 资源不存在 | 404 | `{DOMAIN}_*_NOT_FOUND` |
| 状态不允许 | 409 | `{DOMAIN}_*_CONFLICT` / 域内语义码 |
| 乐观锁冲突 | 409 | `COMMON_CONFLICT` |
| 语义校验失败 | 422 | `{DOMAIN}_*_FAILED` |
| 限流 | 429 | `COMMON_RATE_LIMITED` |
| 依赖超时 | 504 | `{DOMAIN}_*_TIMEOUT` |
| 未知异常 | 500 | `COMMON_INTERNAL_ERROR`（日志记堆栈） |

---

## 8. 修订记录

| 日期 | 说明 |
|------|------|
| 2026-05-17 | 从 Bone-API-规范 §4 独立；台账与流程为本文真源 |
| 2026-09-19 | 重写 §6 `IAM_` 台账（原清单为未实现的理想码，与代码双向不一致）；同步 §3.1 示例与 §7 速查中的失效码 |
| 2026-09-20 | §4 按实际实现形态改写（原枚举形态全仓零实现 → 常量类 + 状态表 + fail-fast），§5 流程同步；§6 `IAM_` 新增 6 码、删除 `IAM_PASSWORD_MUST_CHANGE`，并记录 application 层裸异常收敛 |
| 2026-09-21 | §6 `MD_` 台账补齐 10 码（`MD_ENTITY_ID_REQUIRED`/`MD_ENTITY_NAME_DUPLICATE`/`MD_FIELD_NAME_DUPLICATE`/`MD_DATA_STANDARD_DUPLICATE`/`MD_DATA_STANDARD_NOT_FOUND`/`MD_EXPORT_SERIALIZE_FAILED`/`MD_FILE_EMPTY`/`MD_FILE_FORMAT_INVALID`/`MD_FILE_READ_FAILED`/`MD_FILE_PARSE_FAILED`）；对应 `bone-masterdata` 实现 `MasterDataErrors` 状态表 + 收敛 application/adapter 层裸 `IllegalArgumentException`/`IllegalStateException`/`BizException.of(String)` 静默 500 为显式状态码 |
