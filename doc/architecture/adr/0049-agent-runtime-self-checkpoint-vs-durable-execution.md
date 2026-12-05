# ADR-0049：Agent 运行态 — 自建 Checkpoint vs Durable Execution（当前自建，三条件触发重评）

| 项 | 内容 |
|----|------|
| **状态** | **提议（Proposed）** — 待架构师审批；本 ADR 只定决策与触发条件，不含 DDL/代码实施（相关 DDL 见关联文档，属 L3） |
| **日期** | 2026-12-05 |
| **决策者** | 架构师（待） |
| **关联** | `Bone-Agent运行态持久化-详细设计-待L3审批.md`（四表 DDL 草案）、[ADR-0048](./0048-tool-audit-vs-evidence-separation.md)（审计与证据分表）、[ADR-0031](./0031-sdk-optimistic-lock-and-async-tenant-context.md)（乐观锁）、`Bone-Tool-Contract规范.md` TC-9 |
| **业界依据** | Temporal《Durable Execution / Durable AI》官方定位（长运行有状态 Agent loop、HITL Signal、崩溃续跑）；Anthropic《Building Effective Agents》「从最简单方案开始」 |

---

## 背景

### 1. 原方案的判断是对的，但写成结论就有风险

统一最佳方案写「不上 Temporal（当前缺的是 SLA Timer，不是 Durable Execution 全栈）」。这个判断经 BONE 代码实证成立：

- `bone-workflow-engine` 已有状态机 / 任务 / CAS / Outbox 重试 / 恢复，独立于 Integration；缺的是 **SLA Timer 自动流转**，不是整套 Durable Execution。
- Java 侧 Agent / Tool / MCP **零实现**，运行态语义（幂等键 / 确定性边界 / HITL 等待）尚未成形，此时引入完整 Temporal 属于「先上平台再找场景」。

但「不上」是一个**结论**，不是**判据**。当运行态需求超出自建能力时，缺少升级路径，容易长期自研踩坑。

### 2. 自建 checkpoint/replay 的真实复杂度（不能低估）

诊断报告已指出：「运行态逐步落库」低估了手写 checkpoint/replay 的复杂度——SynapClaim「完成后集中写」的教训是不能复制的。自建必须先把三条契约定死，否则比集中写更容易翻车：

| 契约 | 不定义就翻车的具体表现 |
|---|---|
| 幂等键 | 重试产生双写；同一 `tc:` 幂等键在 `agent_step` 折叠掉越权试探（ADR-0048 已明确审计表**不加**唯一约束） |
| 确定性边界 | 回放时 LLM 重新调用得到不同结果，轨迹无法复现；必须把非确定性输出在 step 落库时固化 |
| HITL 等待持久化 + 超时升级 | 进程重启后等待态丢失；无人批准时永久挂起（需 24h 提醒 / 72h 升级） |

---

## 决策

### D1. 当前不引入完整 Temporal，保留自建 Checkpoint + 适配层接口

理由：① 缺的是 SLA Timer 而非 Durable Execution；② Agent 语义未成形，先自建才能明确契约；③ `bone-workflow-engine` 已覆盖状态机与 Outbox 重试，重复建设无收益。

### D2. 定义三个触发条件，任一命中即重新评估引入（写进 ADR 而非口头约定）

| # | 触发条件 | 判定证据（可观测） |
|---|---------|-------------------|
| T1 | Checkpoint 语义需跨版本迁移 | 已落库的 run 在新版本代码中无法按旧语义回放，需 `Workflow.getVersion` 类机制；出现第一次因语义变更导致的历史 run 回放失败 |
| T2 | 出现多日人工等待 + 复杂补偿（Saga）场景 | 单个 HITL 等待 > 72h 且失败后需跨多步反向补偿；`workflow-engine` 的 SLA Timer + 简单补偿已不够 |
| T3 | 自建运行态的幂等 / 确定性 / 回放测试成本超过引入成本 | 为三条契约编写的测试与排障工时，持续高于引入 Durable Execution 的迁移与运维工时（以季度为单位评估，需有真实数据） |

**重评流程**：命中任一条件 → 先写一份 PoC ADR（对比自建扩展 vs Temporal Activity/Signal）→ 架构评审 → 通过才迁移；不做「一边跑一边换引擎」。

### D3. 三条契约做成适配层接口，未来可替换而不改业务代码

```
AgentRuntimePort（业务只依赖此接口）
  ├─ startStep(runId, step) / completeStep(stepId, outcome)
  ├─ recordCheckpoint(stepId, deterministicInputs, outputHash)
  ├─ awaitHumanApproval(stepId, policy, ttl)   // 当前 → workflow-engine SLA Timer
  └─ replayRun(runId)                          // 当前 → agent_step 表按 seq 回放
```

- 当前实现：SDK 仓储 + `agent_*` 三表（DDL 待 L3）。
- 未来替换：Temporal Activity / Signal 实现同一 Port，业务代码零改动。
- **禁止**：业务层直接依赖 SDK 表或 Temporal SDK，否则适配层形同虚设。

### D4. HITL 等待当前走 workflow-engine SLA Timer，不走 Temporal Signal

24h 提醒 / 72h 升级复用既有 SLA Timer 能力；G4 的补偿复杂度上升即触发 T2 重评。

### D5. 「不做」的表述从教条改为带触发条件的决策

原方案第七节「不上 Temporal」改为「当前不上；T1/T2/T3 任一命中时按 D2 重评」。多 Agent / Marketplace / A2A 启动前，先补 OWASP Agentic Top 10 威胁建模。

---

## 影响面与风险

| 项 | 评估 |
|----|------|
| 代码变更 | 本报告不改任何 Java 代码；适配层接口定义待 O6 DDL 审批通过后实施 |
| DDL | 无（本 ADR 不引入新表）；`agent_*` 三表仍属 L3，未获批前不得建表 |
| 架构风险 | 适配层接口若被业务绕过（直接调 SDK 仓储），T1~T3 命中时替换成本回退到「重写」；需架构测试钉死依赖方向 |
| 工期风险 | 自建三条契约的测试成本需纳入 P0 排期，否则 T3 会被人为低估 |

## 验收门禁

1. 架构测试：`adapter/application` 层不得直接依赖 `bone-ai-*` 仓储实现，只允许依赖 `AgentRuntimePort`（新增门禁项，待 L3 审批后纳入 `scripts/check.sh`）。
2. 三条件有可观测证据来源（回放失败日志 / HITL 时长埋点 / 测试工时记录），不是主观判断。
3. 本 ADR 批准前，不得以「已决定自建」为由跳过 O6 的三条契约定义。

## 备选方案

| 方案 | 未采纳原因 |
|---|---|
| A. 现在引入完整 Temporal | Agent 语义零实现、缺的是 SLA Timer；平台先行会在契约未定时锁死实现方式（违反 Anthropic「从最简单开始」） |
| B. 永远自建、不设触发条件 | 把当前判断教条化；跨版本迁移与 Saga 场景出现后会被动重写，正是诊断报告中「长期自研踩坑」的风险 |
| C. 直接用 workflow-engine 当 Agent Runtime | workflow-engine 管审批 / 人任务 / 超时，语义是业务流程；Agent 的确定性边界 / checkpoint 语义与之不同，强行复用会污染流程引擎 |

## 后果

- **正面**：升级路径显式化；业务与运行态实现解耦；避免「不上 Temporal」变成无法质疑的教条。
- **负面 / 风险**：维护一层适配接口的成本；三条件的「成本比较」需要真实工时数据，早期可能只能定性判断。
- **边界声明**：本 ADR 是**决策记录**，不是实施许可。相关 DDL、依赖与代码须另行按 L3 审批，不得以本 ADR 已写为由自行执行。
