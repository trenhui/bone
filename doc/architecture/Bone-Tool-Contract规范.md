# BONE Tool Contract 规范

> 版本：v1（2026-12-05）｜性质：**强制规范正文**（Agent 可调能力的唯一契约面）
> 代码位置：`bone-ai/bone-ai-orchestration`（`com.bone.aiorch.domain.tool` / `com.bone.aiorch.application`）
> 定位与路线见 [Bone-AI原生应用架构与定位.md](./Bone-AI原生应用架构与定位.md)；分层与门禁真源见 [Bone-DDD-最终实践方案.md](./Bone-DDD-最终实践方案.md)

## 一、适用范围

任何「由模型/Agent 发起、会读到或改动业务数据」的调用，都必须走本规范。典型形态包括：

- Agent 调用业务能力（查合同、算差额、起草订单）；
- 编排器按计划逐步执行（`bone-ai-orchestration` 的规则预检 → LLM → 闸门链路）；
- 未来的 MCP / 外部工具接入（**当前为零实现**，属本规范之下的传输层适配）。

不适用：纯内存计算、纯文本生成、不触及业务数据的提示词处理。

## 二、术语

| 术语 | 含义 |
|---|---|
| 工具（Tool） | 一个具名的业务能力入口，由 `name@version` 唯一标识 |
| 契约（Contract） | 工具的声明式描述：做什么、收什么还什么、多危险、能不能重试 |
| 注册表（Registry） | 契约的集合；**不在表内即不可达** |
| 执行器（Executor） | 唯一执行入口：授权 → 挂起/校验 → 超时 → 审计 |
| 委托人（Caller） | 本次调用以谁的名义、在什么风险上限内执行 |
| 风险等级（Risk level） | R0–R4，决定谁能调用，不描述工具「聪明程度」 |

## 三、强制条款

条款编号用于评审与测试引用；每条都应能对应到一个可执行断言。

### TC-1 唯一入口

Agent 可调能力**必须**注册为契约并经执行器调用。代码中不得再出现按 `toolId` 分支的执行逻辑——现有的 `ClaimAssistantApplicationService` 中的 `switch (toolId)` 属存量，迁移完成前不得新增同类写法。

### TC-2 契约完整性

`ToolContract` 的八项必须全部有值（构造期校验，缺项直接抛 `IllegalArgumentException`）：

| 字段 | 约束 | 缺了会怎样 |
|---|---|---|
| `name` | 非空、不含 `@`（`@` 是 `name@version` 分隔符） | 注册键歧义 |
| `version` | 非空；同名不同版本是**两个独立工具** | 无法灰度与回滚 |
| `description` | 非空、面向调用方说明业务语义 | 模型无法判断何时该用 |
| `riskLevel` | R0–R4，不得为空、不得默认 | 无法授权 |
| `idempotent` | 显式声明；决定超时后能否重试 | 重试可能重复产生副作用 |
| `timeoutMs` | `0 < timeoutMs ≤ 60000` | 0 表示立即失败或永不超时 |
| `inputSchema` | JSON Schema 文本（受控子集，见 TC-6） | 无法校验模型输出 |
| `outputSchema` | JSON Schema 文本 | 下游无法断言结果形状 |

### TC-3 风险分级与命名降级拦截

| 级别 | 语义 | 执行策略 | 示例 |
|---|---|---|---|
| R0 | 只读查询 | 授权后执行 | `contract.get` `po.list` `policy.lookup` |
| R1 | 分析与分类 | 可自主执行，记录证据 | `contract.risk.analyze` |
| R2 | 生成草稿 | 执行后须人工确认才可保存 | `po.draft.create` `contract.review.draft` |
| R3 | 提交与发起 | **执行器不执行**，返回 `PENDING_APPROVAL` 由 HITL 接管 | `contract.review.submit` `po.approve.request` |
| R4 | 签署/付款/授标/赔付/账户变更 | **任何委托都拒绝**，保留注册只为工具面可见 | `contract.sign` `payment.release` |

构造期有一道**命名降级拦截**（`ToolContract` 内实现）：按工具名**最后一段动词**判定，与 review 纪律互为补充：

| 动词后缀 | 要求 | 违反时 |
|---|---|---|
| `sign` `pay` `payment` `payout` `disburse` `transfer` `refund` `award` `settle` `settlement` `void` | 必须 R4 | 抛异常 |
| `release` | 至少 R3 | 抛异常 |
| `get` `list` `status` `draft` … | 不受限 | — |

只认最后一段，是为了不误伤 `payment.status.get` 这类读工具。两个方向的代价不对称：误拦只是改名或升等级，误放可能是一次真实付款。

### TC-4 执行顺序固定

```
注册（编译 schema，失败不留半条契约）
  → 授权（ToolAuthorization.permits：R4 恒拒 + 等级上限比较）
  → R3 挂起（返回 PENDING_APPROVAL，不调用实现）
  → schema 校验（ToolSchemaValidator：必填/类型/额外字段）
  → 超时控制（按契约 timeoutMs 中断）
  → 审计（ToolCallAuditPort：终态 + 入参指纹 + 幂等键）
```

**先授权后校验不得调换**：反过来的话，越权调用会先被 schema「验证」一遍，日志里就会出现「有人试图调用付款工具且参数合法」这种本不该产生的信息。

### TC-5 结论用返回值表达，不用异常

工具执行的四类结局——`SUCCEEDED` / `FAILED` / `DENIED` / `PENDING_APPROVAL` / `TIMEOUT`——一律通过 `ToolResult` 返回。理由：编排器要据此分支（重试 / 升级授权 / 停等 / 人工核查），而异常栈里没有这些信息。异常只保留给编码缺陷与运行环境问题，因此本规范**不新增业务错误码**，无需走错误码登记流程。

### TC-6 schema 只支持受控子集

支持：根为 `object`；`required`；`properties.<field>.type`（`string` `integer` `number` `boolean` `array` `object` `null`）；`additionalProperties: false`。

遇到**不认识的类型（如 `uuid`、`date-time`）在注册期抛异常**，不是跳过校验。理由：跳过会让工具在「看起来有 schema」的假象下无保护运行，比没有 schema 更危险。

需要格式约束（邮箱、日期、枚举）时，在 `ToolHandler` 内做业务校验并把结论放进 `ToolResult.note`，不要指望 schema。

### TC-7 超时语义

- 超时只保证「调用方不再等待」，**不保证副作用已停止**。
- `idempotent=true`：超时返回可安全重试的提示，重试依据幂等键去重。
- `idempotent=false`：超时按「结果未知」处理，禁止自动重试，必须人工核查。
- 长耗时操作**不得**靠放大 `timeoutMs` 解决，应拆成可检查点的多个工具（上限 60s 即为此设）。

### TC-8 审计与指纹

审计记录（`ToolCallAttempt`，append-only）必须包含：工具键、`traceId`、委托人标识、终态、**入参指纹**、**幂等键**、耗时、时间、非成功原因。

| 规则 | 说明 |
|---|---|
| 不存入参原文 | 入参含证件号、账号、金额；审计只留指纹，原文留在业务证据链 |
| 指纹先算后判定 | 被拒的调用同样要留指纹，否则无法区分「反复试探同一高危入参」与「误调用一次」 |
| 指纹必须规范化 | 对象键递归排序、去空白；**数组保持原序**（顺序有业务语义） |
| 幂等键有边界 | `tc:` + 32 位十六进制 = 35 字符，落在既有 `varchar(64)` 口径内 |
| 审计失败不反噬主流程 | 否则运维为「让调用成功」会直接关掉审计，比缺失更糟 |

**当前实现是日志出口（`Slf4jToolCallAudit`），不等于满足审计要求。** 端口已显式声明 `isDurable()`：日志实现恒返回 `false`，执行器暴露 `auditDurable()` 供就绪检查与验收读取。**验收必须读这个值**，不得以「日志里能搜到」或「审计出口存在」作为交付证据——存在一个只写日志的出口，恰好是「看起来已审计」的最危险状态。

### TC-9 委托身份

`ToolCaller`（委托人 / Agent / 租户 / 风险上限）必须随每次调用传入，禁止从 `ThreadLocal` 或登录态读取：Agent 常在异步与定时恢复线程执行，那些线程没有用户登录态，退回「读上下文」会使实际生效的是平台服务账号，分级立即退化为装饰。

**未落地**（标注为 Planned，不得写成已生效）：委托链的吊销（用户降权后旧授权失效）需要 IAM 侧的 `AgentGrant`/`DelegationContext` 持久化，当前仅能校验上限，不能证明「降权即时生效」。

### TC-10 装配与关闭

执行器作为无守卫 Bean 注册（`OrchestrationAutoConfiguration#toolExecutionService`）：空注册表也是合法闸门，任何调用都以「未注册」被拒。**不得**按上游 Bean 条件装配——缺一个上游就静默退化成「无闸门」，这正是最不该出现的降级。该约束由装配测试 `OrchestrationAutoConfigurationTest` 钉住，不靠 review 记忆。

执行器实现 `AutoCloseable`：自带守护线程池，容器关闭时回收，不阻塞 JVM 退出。

## 四、接入步骤

新增一个 Agent 可调能力，按四步走完即可；缺任何一步都会在评审阶段被打回。

**第 1 步｜定级**。先回答「错了能不能撤回」：撤回得了 → R0–R2；撤回不了 → R3/R4。不要按「模型准不准」定级。

**第 2 步｜写 schema**。只支持 TC-6 的子集；把格式约束留给 handler。

**第 3 步｜写 handler**。实现 `ToolHandler`，只做业务动作，不做授权与审计（那是执行器的职责）：

```java
ToolContract contract = new ToolContract(
    "contract.get",                 // name
    "1.0.0",                        // version
    "按合同 ID 取合同摘要（标题/金额/生效期）",
    RiskLevel.R0,
    true,                           // 幂等：纯查询
    3000,                           // 毫秒
    "{\"type\":\"object\",\"required\":[\"contractId\"],"
        + "\"properties\":{\"contractId\":{\"type\":\"string\"}},\"additionalProperties\":false}",
    "{\"type\":\"object\"}");

executor.register(contract, call -> {
  // call.contract() 可自检风险等级；call.caller() 可收窄数据范围；call.idempotencyKey() 可用于去重
  ContractView view = contractQueryService.load(call.caller().tenantId(), call.inputJson());
  // evidenceRef 指向「依据的文档指纹」，不是本次入参：审计已单独记入参指纹
  return ToolResult.succeeded(view.toJson(), "doc:sha256:" + view.documentSha256());
});
```

**第 4 步｜装配注册**。在业务模块自己的配置类里注入执行器并注册；注册发生在装配期，schema 非法或重复注册会在**启动时**失败，而不是等模型真的调用。

## 五、反例

| 反例 | 为什么错 |
|---|---|
| 把「超 300 万必须招标」写进提示词 | 规则一旦进提示词，模型会「判断」这单不超；规则必须由政策引擎给出确定性结论 |
| R3 工具在 handler 里自己判断「要不要审批」 | 审批是执行器与工作流的职责，放在实现里等于把闸门挪进被治理对象 |
| 用 R0 命名掩盖付款动作（如 `payment.quick`） | 命名降级拦截会按动词拦；绕过它的正确做法是改成只读语义并真的只读 |
| handler 返回 `null` | 执行器会转成 FAILED，但这属于编码缺陷，应在测试里拦住 |
| 审计里写完整入参「方便排查」 | 审计表会成为第二份敏感数据副本，违反最小化原则 |
| 用「日志里搜得到」证明审计已落地 | 日志不可查询、不可对账、会滚动丢失；审计要求可追溯，不是可搜索 |
| Agent 直接调 `ApplicationService` 而不注册契约 | 调用面不可枚举、无风险级、无超时——治理从此只能靠 code review |

## 六、验收断言

合入前逐条给出证据，不接受「应该能过」：

| 断言 | 证据形式 |
|---|---|
| 未注册工具返回 DENIED 且不抛异常 | 单测 |
| R4 在上限配到 R4 时仍被拒 | 单测（`denies_r4_even_when_delegation_ceiling_is_r4`） |
| R3 不调用实现，返回 `PENDING_APPROVAL` | 单测 + `AtomicBoolean` 未执行 |
| 超时后非幂等工具标注「结果未知」且不可自动重试 | 单测 |
| schema 含不支持类型时注册期失败，且不留半条契约 | 单测 + `contracts()` 为空 |
| 被拒调用也留下入参指纹与幂等键 | 单测 |
| 同一入参不同空白/键序得到同一指纹与同一幂等键 | 单测 |
| 幂等键长度 ≤ 64 且前缀为 `tc:` | 单测（长度断言必须先于真库联调） |
| 契约合法时实现拿到与审计一致的幂等键 | 单测 |
| 日志出口自报 `isDurable()=false`，表实现报 `true` | 单测（防止「有端口」被当成「已审计」） |
| 缺上游 Bean 时执行器仍装配，空注册表仍拒绝调用 | 装配测试（`ApplicationContextRunner`） |
| 新增/修改工具后模块测试全绿 | `mvn -o -pl bone-ai/bone-ai-orchestration test` |

## 七、未落地项（Planned，不得写成已生效）

| 项 | 阻塞原因 | 影响 |
|---|---|---|
| 审计落表 | 需新表（DDL 属 L3），裁决见 [ADR-0048](./adr/0048-tool-audit-vs-evidence-separation.md) | 「已审计」在落表前不成立；端口可自报 `isDurable()=false` |
| `AgentGrant` / 委托链吊销 | 需 IAM 侧持久化与降权事件 | 上限可校验，降权即时失效不可证明 |
| `agent_run/step/checkpoint` | 需新表（L3） | 长任务无法恢复，幂等键无处去重 |
| 证据版本三元组 | 需新实体与表 | 结论只能追到 `traceId`，追不到「哪一版规则/知识/模型」 |
| MCP 传输适配 | 依赖外部协议与安全加固（SSRF 白名单） | 外部工具接入前必须先有本规范 |
| 理赔 `runTool` 迁移 | synap-claim 未依赖本模块（加依赖属 L3） | 「两个消费者共用一份注册表」这条验收尚无真实证据 |

## 八、变更规则

- **新增工具** = 契约变更：必须过本规范第三节全部条款 + 第六节断言。
- **降级风险等级** = 高危变更：R4→R3/R2 一律拒绝，除非同时给出业务撤回路径（谁撤回、多久内可撤回）。
- **改名**：若改动最后一段动词，必须重新校验 TC-3 的命名降级规则。
- **改 schema**：属于输出契约变更，下游解析方必须同批复核；新增字段优先放宽，删字段按破坏性变更处理。
