# BONE Agent 运行态持久化 — 详细设计（待 L3 审批）

> 状态：**设计稿，未落地**。涉及 3 张新表与迁移脚本，属 L3（DDL / 依赖 / CI 脚本须架构师审批）。
> 审批前不得在代码中出现实体与仓储实现，也不得对外声称「执行可恢复」。
> 关联：[ADR-0048](./adr/0048-tool-audit-vs-evidence-separation.md)（审计与证据分表）、[Bone-Tool-Contract规范](./Bone-Tool-Contract规范.md)（TC-7/TC-8/TC-9）、[Bone-AI原生应用架构与定位](./Bone-AI原生应用架构与定位.md)（五契约现状）。

## 一、要解决的真实现象

| 现象（已核实） | 后果 |
|---|---|
| `ClaimAssistantApplicationService` 五个节点执行完**再集中落库** | 中途崩溃 ⇒ 已完成的判断全部丢失，重跑要重新调用模型（费用与延迟双倍），且审计链断在崩溃点 |
| `ToolExecutionApplicationService` 每次调用有审计，但出口是日志 | 无法回答「这个 run 第几次尝试做了什么」，日志滚动后不可追溯 |
| 幂等键已生成（`tc:` + 32 hex）但无处存储 | 「重试」与「新的一次业务动作」在执行器眼里仍无法区分 |
| 长任务（合同审查、批量履约对账）没有检查点 | 只能整段重跑，无法从第 N 步继续 |

本设计只解决「执行过程可恢复、可追溯」，**不**解决（刻意排除）：

- 不引入 Temporal / Durable Execution 引擎（缺的是节点级检查点，不是工作流引擎）；
- 不做多 Agent 协作编排（单 run 串行，够用且可验证）；
- 不改 `bone-workflow-engine`（审批人任务仍归它；本设计只管执行轨迹）。

## 二、三条不变式

设计里的每个取舍都从这三条推出来，评审时也应先争这三条：

| 不变式 | 含义 | 为什么必须 |
|---|---|---|
| **I1 单 run 单活跃 step** | 同一 run 同一时刻最多一个 `RUNNING` 的 step | 有了它就不需要分布式锁与 `SELECT ... FOR UPDATE`（AGENTS 明令禁止）；并发窗口被结构消除，而不是靠锁兜 |
| **I2 step 只允许一次状态收敛** | step 行除「`RUNNING` → 终态」外不可变；收敛用条件更新（`WHERE status='RUNNING'`） | 审计要能回答「第几次尝试」，所以不能像业务表那样反复覆盖；条件更新天然幂等，重复收敛 0 行即已收敛 |
| **I3 恢复 = 续跑，不是重放** | 恢复只读最新 checkpoint，从 `step_no + 1` 继续；重放仅用于审计复盘与对账 | 「重放」会把已产生的副作用再做一遍。语义混淆是这类系统最常见的事故来源 |

## 三、表设计（DDL 草案）

类型与列风格对齐 `数据库开发规范`：`id BIGINT`（Snowflake）、`tenant_id BIGINT`、时间 `DATETIME(3)`、软删 `deleted TINYINT(1)`；聚合根表带 `version` 走 `@Version` 乐观锁，append-only 表不设 `version`（参照 `t_claim_case_track` 先例）。

### 3.1 `agent_run`

一次 Agent 执行。有状态迁移 ⇒ 需要乐观锁。

```sql
CREATE TABLE agent_run (
  id             BIGINT       NOT NULL COMMENT '运行主键（Snowflake）',
  tenant_id      BIGINT       NOT NULL DEFAULT 0 COMMENT '租户ID',
  run_no         VARCHAR(64)  NOT NULL COMMENT '业务幂等号（可由调用方复算，用于重复提交去重）',
  agent_id       VARCHAR(64)  NOT NULL COMMENT 'Agent 标识',
  principal_id   BIGINT       NOT NULL COMMENT '委托人（真实自然人）',
  goal           VARCHAR(512) NOT NULL COMMENT '目标摘要（用户原话，不含 PII）',
  risk_ceiling   VARCHAR(8)   NOT NULL COMMENT '本次委托的风险上限 R0..R4',
  status         VARCHAR(24)  NOT NULL COMMENT 'RUNNING / WAITING_APPROVAL / SUCCEEDED / FAILED / CANCELLED',
  current_step_no INT         NOT NULL DEFAULT 0 COMMENT '已收敛的最大步骤号',
  started_at     DATETIME(3)  NOT NULL COMMENT '开始时间',
  finished_at    DATETIME(3)  DEFAULT NULL COMMENT '终态时间（RUNNING/等待时为 NULL）',
  failure_code   VARCHAR(64)  DEFAULT NULL COMMENT '失败/挂起原因码（不由模型生成）',
  created_by     BIGINT       DEFAULT NULL,
  created_at     DATETIME(3)  NOT NULL,
  updated_by     BIGINT       DEFAULT NULL,
  updated_at     DATETIME(3)  DEFAULT NULL,
  deleted        TINYINT(1)   NOT NULL DEFAULT 0,
  version        INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uk_agent_run_no (tenant_id, run_no, deleted),
  KEY idx_agent_run_status (tenant_id, status, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent 运行主表';
```

`uk_agent_run_no` 是「重复提交」的第一道结构防线：调用方带同一个 `run_no` 重试，只会得到一行。

### 3.2 `agent_step`

一次工具调用尝试（**审计即执行轨迹，不另建审计表**）。append-only + 一次收敛。

```sql
CREATE TABLE agent_step (
  id               BIGINT       NOT NULL COMMENT '步骤主键（Snowflake）',
  tenant_id        BIGINT       NOT NULL DEFAULT 0,
  run_id           BIGINT       NOT NULL COMMENT '所属运行',
  step_no          INT          NOT NULL COMMENT '步骤序号（从 1 递增）',
  attempt_no       INT          NOT NULL DEFAULT 1 COMMENT '同一步骤的第几次尝试（超时重试 +1）',
  tool_key         VARCHAR(128) NOT NULL COMMENT 'name@version',
  risk_level       VARCHAR(8)   NOT NULL COMMENT 'R0..R4（当时的等级，不随契约变更改写）',
  status           VARCHAR(24)  NOT NULL COMMENT 'RUNNING / SUCCEEDED / FAILED / DENIED / PENDING_APPROVAL / TIMEOUT / UNKNOWN',
  input_digest     CHAR(64)     NOT NULL COMMENT '入参 SHA-256（ToolInputDigest）',
  idempotency_key  VARCHAR(64)  NOT NULL COMMENT '幂等键 tc:+32hex',
  caller_tag       VARCHAR(192) NOT NULL COMMENT 'tenant:user:agent（审计用，不含凭证）',
  trace_id         VARCHAR(64)  NOT NULL COMMENT '回链到 LLM/证据链',
  evidence_ref     VARCHAR(256) DEFAULT NULL COMMENT '结论依据（文档哈希+偏移），无结论时为空',
  duration_ms      INT          NOT NULL DEFAULT 0,
  note             VARCHAR(512) DEFAULT NULL COMMENT '非成功态说明（含后果，不含入参原文）',
  started_at       DATETIME(3)  NOT NULL,
  finished_at      DATETIME(3)  DEFAULT NULL COMMENT '收敛时间',
  created_at       DATETIME(3)  NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_agent_step_attempt (run_id, step_no, attempt_no),
  KEY idx_agent_step_idem (tenant_id, idempotency_key),
  KEY idx_agent_step_tool (tenant_id, tool_key, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent 步骤（工具调用尝试，append-only）';
```

三个刻意的选择：

1. **`status='RUNNING'` 先落行，再调工具**（写前记账）。崩溃时这行就是「有一次尝试，结果未知」的证据；若反过来（执行完再写），崩溃点之前的一切都无记录——这正是当前 `ClaimAssistantApplicationService` 的问题。
2. **不存入参原文**，只存 `input_digest`。与 TC-8 同一口径：审计不做敏感数据的第二份副本。
3. **`risk_level` 落当时值**。契约后续升/降级不得改写历史行的等级，否则「当时是否越权」无法复盘。

### 3.3 `agent_checkpoint`

恢复的唯一入口。每次 step 收敛后追加一行。

```sql
CREATE TABLE agent_checkpoint (
  id          BIGINT      NOT NULL COMMENT '检查点主键（Snowflake）',
  tenant_id   BIGINT      NOT NULL DEFAULT 0,
  run_id      BIGINT      NOT NULL,
  step_no     INT         NOT NULL COMMENT '该检查点覆盖到第几步',
  state_hash  CHAR(64)    NOT NULL COMMENT 'state_json 的 SHA-256（防静默篡改）',
  state_json  MEDIUMTEXT  NOT NULL COMMENT '可恢复状态：已完成步骤摘要、变量、下一步动作',
  created_at  DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_agent_cp_step (run_id, step_no),
  KEY idx_agent_cp_run (run_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent 检查点（恢复入口）';
```

`state_hash` 不是装饰：恢复时会先校验 hash，不一致则拒绝续跑（转人工），避免「状态被脚本改过仍照原样执行」。

## 四、状态机与迁移

`agent_run`：

| 当前 | 事件 | 下一步 | 谁能触发 |
|---|---|---|---|
| — | 启动 | `RUNNING` | 编排器（带 `run_no` 幂等） |
| `RUNNING` | 工具返回 `PENDING_APPROVAL`（R3） | `WAITING_APPROVAL` | 编排器 |
| `WAITING_APPROVAL` | 人工批准 / 驳回 | `RUNNING` / `CANCELLED` | 工作流 + HITL |
| `RUNNING` | 全部步骤收敛 | `SUCCEEDED` | 编排器 |
| `RUNNING` | 不可恢复错误 | `FAILED` | 编排器 |
| 任意非终态 | 用户取消 | `CANCELLED` | 用户 |

`agent_step`：`RUNNING` →（`SUCCEEDED` / `FAILED` / `DENIED` / `TIMEOUT` / `UNKNOWN`）；`PENDING_APPROVAL` 为**非终态**，批准后再产生一条新 attempt。

**禁止的迁移**：终态回退（`SUCCEEDED` → `FAILED`）、`UNKNOWN` 自动改判成功。两者都只能通过人工核查后新增一条 attempt 表达。

## 五、崩溃恢复流程（这是全篇最需要评审的一段）

```
恢复(runId):
  1. run = load(runId)                     -- 不存在或已终态 ⇒ 不动
  2. cp  = findLatestCheckpoint(runId)     -- 无检查点 ⇒ 从 step 1 开始
  3. 校验 sha256(cp.state_json) == cp.state_hash  -- 不符 ⇒ 标 FAILED(STATE_TAMPERED)，转人工
  4. step = findRunningStep(runId)         -- I1 保证最多一条
  5. 有 RUNNING step ⇒ 说明崩在「已记账、未收敛」：
        - contract.idempotent == true  ⇒ 用同一 idempotency_key 再执行一次（attempt_no+1）
        - contract.idempotent == false ⇒ 收敛为 UNKNOWN，转人工（禁止自动重试）
  6. 无 RUNNING step ⇒ 从 cp.step_no + 1 继续规划
```

关键点：**恢复的判据是检查点 + RUNNING 行，不是「日志里最后一条」**。日志会被截断、会乱序、会被级别过滤。

## 六、幂等去重

| 场景 | 判据 | 行为 |
|---|---|---|
| 重复提交同一 `run_no` | `uk_agent_run_no` | 返回既有 run（不再新建） |
| 同一 `idempotency_key` 已成功 | `idx_agent_step_idem` 查 `status=SUCCEEDED` | 不再调用工具，返回「已执行」+ 原 `evidence_ref`，由调用方决定是否重取结果 |
| 同 key 处于 `RUNNING` | 同上 | 拒绝并发执行（I1 已消除该窗口，此处仅作断言） |
| 同 key 上次为 `UNKNOWN` | 同上 | 转人工，**不得**自动第三次执行 |

这里刻意**不加**「同入参唯一」约束：同一入参的多次尝试是审计要保留的事实（见 ADR-0048）。

## 七、SDK 落点（审批通过后的实施位置）

| 内容 | 位置 |
|---|---|
| 实体 | `bone-ai/bone-ai-orchestration` → `domain/run/{AgentRun,AgentStep,AgentCheckpoint}.java`，继承 `TenantAbstractEntity`；`agent_run` 加 `@Version` |
| 仓储 | `domain/run` 下三个接口（`AgentRun` / `AgentStep` / `AgentCheckpoint` 各一个 `Repository<T, Long>`）；**每个自定义方法同时提交外置 SQL 模板**（缺模板启动即 `TemplateNotFoundException`） |
| 用例服务 | `application` 层一个 `agent-run` 用例服务（命名遵循 ADR-0028 的 `*ApplicationService` 约定，覆盖启动 / 收敛 / 恢复三个用例），不新增第四类构件（ADR-0035） |
| 编排器接入 | `OrchestrationApplicationService` 在执行前后各调一次；`ToolExecutionApplicationService` 仍只负责单次调用，不感知 run（保持可独立测试） |
| DDL 与清单 | `bone-init.sql`、`scripts/migration/018X_agent_runtime.sql`、`migration-manifest.json`、`数据库开发规范.md` §2 表清单，**四处同批** |

约束提醒：业务/应用层禁止 `SELECT ... FOR UPDATE`；并发冲突用 `@Version` 与条件更新解决。`agent_step` 的收敛是条件更新（`WHERE status='RUNNING' AND finished_at IS NULL`），不是读-改-写。

## 八、验收用例（每条都要有可执行证据）

| 用例 | 做法 | 通过判据 |
|---|---|---|
| 崩溃在工具调用中（幂等工具） | 调用前 `SIGKILL`，恢复 | 新增一条 `attempt_no=2`，**业务副作用只发生一次**（用被测服务的计数断言） |
| 崩溃在工具调用中（非幂等工具） | 同上 | step 收敛为 `UNKNOWN`，恢复流程转人工，**不自动重试** |
| 崩溃在检查点写入前 | 收敛后、写 cp 前 kill | 从更早的 cp 续跑，已收敛 step 不重复执行（`attempt` 行数不增） |
| 重复提交 `run_no` | 并发两次启动 | 只有一行 `agent_run`，第二次返回既有 run |
| 状态被篡改 | 手工改 `state_json` 不改 hash | 恢复拒绝，`failure_code=STATE_TAMPERED` |
| 越权尝试留痕 | 用 R2 上限调 R4 工具 3 次 | 3 条 `DENIED` step（attempt 递增），不是 1 条 |
| 契约降级可复盘 | 事后把工具从 R4 降 R3 | 历史 step 的 `risk_level` 仍为 `R4` |

## 九、审批清单（一次说清要批什么）

1. 3 张新表 + 7 个索引（含 2 个唯一键）。
2. 1 个迁移脚本并入 `bone-init.sql` 与 `migration-manifest.json`。
3. `数据库开发规范.md` §2 的 AI 表清单新增 3 项（与纯脚本同批，否则 DDL 文档同步门禁红）。
4. ADR-0048 的裁决（审计与证据分表）——决定本设计是否继续。
5. 待决：`ToolCaller.tenantId` 是否改 `Long`（影响调用方签名，见 ADR-0048「负面/风险」）。

## 十、回滚

- 三张表均为新增，回滚 = 停写 + 删表（无数据回填、无外部系统读取）。
- 代码侧以「端口 + 开关」收敛：`bone.ai.runtime.persistence-enabled=false` 时执行器退回纯内存路径（日志审计），行为与今天一致。
- **不**在首个客户试点前开启强制持久化，避免「表没建好导致所有 Agent 调用失败」。
