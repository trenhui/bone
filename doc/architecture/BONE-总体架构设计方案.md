# BONE 总体架构设计方案

## —— 企业级原生 AI 应用开发平台

> **文档性质**：`doc/architecture/` 目录下**平台总体**架构与技术方案权威文档；本版在 v2.0 整合稿基础上，按 **C4、SRE（SLO/SLI）、Well-Architected、API 工程化、韧性模式、零信任与 SDL、数据一致性模式** 等公开方法论补齐了相应章节。  
> **文档沿革**：2026-05-15 起，原并行 `doc/arch` 方案已废止并合并至本文；2026-05-15 起本文迁入 `doc/architecture/`，与前端架构、UI 规范同目录索引；后续架构变更仅维护本文。  
> **与实现关系**：愿景、分层、能力边界与非功能基线以本文为准；**具体 API 路径、表名 DDL** 与仓库不一致时以 **OpenAPI、`bone-init.sql`、各模块代码** 为准；**§7** 给出 Maven 模块映射。  
> **版本**：v2.2 | **日期**：2026-05-15 | **最近修订**：2026-05-27 | **状态**：发布

---

## 文档元信息

| 项目 | 内容 |
|------|------|
| 产品名称 | Bone / BONE 企业级原生 AI 应用开发平台（**Bone** 与 **BONE** 为同一产品，文档与营销书写可并存） |
| 产品口号 | Build Once, Natively Everywhere |
| 文档类型 | 战略 + 领域 + C4/逻辑/物理架构 + NFR/SLO + 技术栈 + API 工程化 + 数据与安全 + 韧性运维 + 治理演进 |

---

## 目录

- [第一部分 战略与范围](#第一部分-战略与范围)
- [第二部分 架构愿景与原则](#第二部分-架构愿景与原则)
- [第三部分 核心能力与价值流](#第三部分-核心能力与价值流)
- [第四部分 逻辑与物理架构](#第四部分-逻辑与物理架构)
- [第五部分 领域与数据战略](#第五部分-领域与数据战略)
- [第六部分 技术栈](#第六部分-技术栈)
- [第七部分 与当前仓库对齐](#第七部分-与当前仓库对齐)
- [第八部分 API 与路由](#第八部分-api-与路由)
- [第九部分 数据模型](#第九部分-数据模型)
- [第十部分 安全与合规](#第十部分-安全与合规)
- [第十一部分 性能与扩展性](#第十一部分-性能与扩展性)
- [第十二部分 部署与可观测性](#第十二部分-部署与可观测性)
- [第十三部分 DevOps、灾备与高可用](#第十三部分-devops灾备与高可用)
- [第十四部分 工程治理与技术债务](#第十四部分-工程治理与技术债务)
- [第十五部分 实施、测试与发布](#第十五部分-实施测试与发布)
- [第十六部分 风险与依赖](#第十六部分-风险与依赖)
- [第十七部分 演进与 AI 契约](#第十七部分-演进与-ai-契约)
- [第十八部分 研发 WBS](#第十八部分-研发-wbs)
- [第十九部分 AI 可执行规范示例](#第十九部分-ai-可执行规范示例)
- [第二十部分 ADR 与术语](#第二十部分-adr-与术语)
- [第二十一部分 典型交互时序（详细）](#第二十一部分-典型交互时序详细)
- [第二十二部分 命令—API 映射与 OpenAPI 片段](#第二十二部分-命令api-映射与-openapi-片段)
- [第二十三部分 C4 架构视图与边界](#第二十三部分-c4-架构视图与边界)
- [第二十四部分 非功能需求与 SLO/SLI](#第二十四部分-非功能需求与-slosli)
- [第二十五部分 API 工程化规范](#第二十五部分-api-工程化规范)
- [第二十六部分 韧性工程与流量治理](#第二十六部分-韧性工程与流量治理)
- [第二十七部分 数据一致性与集成模式](#第二十七部分-数据一致性与集成模式)
- [第二十八部分 威胁建模与安全开发生命周期](#第二十八部分-威胁建模与安全开发生命周期)
- [第二十九部分 成本、容量与多区域](#第二十九部分-成本容量与多区域)
- [第三十部分 架构质量门禁与外部参考](#第三十部分-架构质量门禁与外部参考)

---

## 第一部分 战略与范围

### 1.1 系统定位与价值主张

构建 **元数据驱动、AI 原生** 的企业级应用开发与运行平台，将交付模式从「纯代码驱动」转为 **模型 + 配置 + 可验证契约**，并原生内置 **Bone AI 能力中台**（LLM 网关 / RAG / 智能体编排 / AI 观测治理），支撑私有化、信创与规模化扩展。与根目录 **README** 中的「四大引擎 + Bone AI 能力中台」叙述一致；本文 **§3.1～3.2** 同时给出「三大核心能力」收敛视角，二者为同一产品的互补表述，**无能力范围冲突**；**§3.5** 专述 AI 原生层。

### 1.2 能力边界

| 做 | 不做 |
|----|------|
| 元数据建模、代码生成、主数据治理、集成编排、插件扩展、多租户、API/SDK、K8s 化部署与可观测 | 不承载客户具体业务线全量业务数据；不提供 RTC 音视频会议；不提供大模型训练平台 |

### 1.3 目标用户与阅读路径

| 角色 | 优先章节 |
|------|----------|
| 高管 / 产品 | 第一、三、十五、十六部分 |
| 架构师 | 第四、五、七、十、二十三～二十七、三十部分 |
| 开发 / TL | 第六、七、八、九、十四、二十五部分 |
| 运维 / SRE | 第十二、十三、二十四、二十九部分 |
| 安全 / 合规 | 第十、二十八部分 |
| AI 工程 | 第三（§3.5）、十七、十九部分 |

### 1.4 核心 KPI 与痛点映射（摘要）

| 业务痛点 | 优先级 | 技术方向 | 量化目标（规划） |
|----------|--------|----------|------------------|
| 重复编码、交付慢 | P0 | 元数据 + 代码生成 | 生成覆盖与周期基线对比 |
| 系统集成复杂 | P0 | 连接器 + 流程编排 + 可观测 | 标准对接工时上限 |
| 权限粗放、合规风险 | P1 | RBAC 基线 + ABAC/ReBAC 演进、审计 | 越权 0、权限生效时延 |
| 定制周期长 | P2 | 扩展点 + 隔离执行 + API 开放 | 定制交付周期 |
| 多租户隔离 | P2 | tenant_id + 网关注入 + 拦截器 | 隔离抽检通过率 |

### 1.5 演进阶段（痛点驱动，可裁剪）

| 阶段 | 目标 |
|------|------|
| MVP | 元数据建模 + 基础 IAM + 最小主数据/系统 |
| 安全基线 | 审计、租户抽检、密钥外置、弱口令治理 |
| 集成增强 | 连接器库、流程模板、执行大盘 |
| 扩展与插件 | 插件规范、隔离强化、开放 API 策略 |

### 1.6 硬约束（规划级）

- **SLA 目标**：核心域 99.99%、支撑域 99.9%（按业务合同调整）。  
- **技术主栈**：Java 21 + Spring Boot 3.5 + Spring Cloud 2025.0.x + React 18；新增业务服务默认 Java 21（真源 `bone-parent/pom.xml`：`java.version=21`、`spring-boot.version=3.5.16`）。  
- **合规方向**：等保三级对齐、国密（SM2/SM3/SM4）按需启用、审计日志留存策略可配置。

---

## 第二部分 架构愿景与原则

### 2.1 设计原则（强制执行级）

| 原则 | 说明 |
|------|------|
| **模块化** | 引擎 / 平台 / 框架分层，依赖单向；应用层禁止直连基础设施实现（依赖倒置）。 |
| **可扩展** | 扩展点 + 插件；**配额与超时优先**于无限逻辑。 |
| **安全默认** | 最小权限、默认拒绝、敏感配置外置、关键操作可审计。 |
| **可观测** | 日志、指标、追踪与业务审计分层。 |
| **可演进** | 限界上下文与 API 版本化；重大变更 ADR + 兼容期。 |
| **标准化** | 统一 `ApiResponse`/`PageResult`、错误码、租户与审计字段。 |
| **向后兼容** | 公共 API 变更遵循 semver/弃用期；破坏性变更须 ADR + 双轨运行窗口。 |
| **可测试** | 核心领域逻辑可单测；跨边界通过契约测试与 Testcontainers 类集成测试。 |

### 2.1.1 产品级设计原则（对齐 [README](../../README.md)）

下列原则与根目录 README **设计原则** 一致，指导 PRD 与各模块详设；**不因单版本实现进度而削弱**：

| 原则 | 架构落点 |
|------|----------|
| **元数据先行** | 统一 `meta_*` + 扩展字段三模式（预留列默认/JSON/EAV，见 §7）；应用生成含 **模式 A（生成式）** 与 **模式 B（运行时）**（§3.1、§7、§8.3.2） |
| **开闭原则（ExtPoint）** | 行业差异走扩展点 + JAR 插件，**禁止** fork 主干交付变体（§8.3.4、[扩展详设](../design/modules/5.%20扩展管理模块详细设计方案.md) §1.5） |
| **单一可信数据源** | 主数据平台治理核心对象；元数据 catalog 与 `mdm_*` 边界见 [元数据能力对照](../design/modules/元数据能力-实现映射与竞品对照.md) §8 |
| **契约化集成** | 连接器、编排、幂等、可观测（§8.3.5、第二十七部分） |
| **契约化 API** | 对外统一 **`/api/v1/{domain}/**`**（§8.2、[Bone-API-规范](./Bone-API-规范.md)） |
| **工程诚实** | 愿景在 README/PRD；As-Is 以 OpenAPI、`bone-init.sql`、代码与 [P0 看板](../wiki/07-P0-TODO看板.md) 为准 |

### 2.2 云架构五大支柱（对齐 Well-Architected 思想）

| 支柱 | BONE 对应做法 |
|------|----------------|
| **卓越运维** | IaC、可观测三板斧、Runbook、混沌与演练 |
| **安全** | 零信任、最小权限、密钥外置、供应链安全（SBOM/扫描） |
| **可靠** | SLO、多副本、熔断限流、数据备份与 RPO/RTO |
| **性能效率** | 缓存与异步、连接池、容量规划与压测基线 |
| **成本优化** | 非生产降配、日志/指标采样与保留分级、冷热分层（见第二十九部分） |

### 2.3 十二要素与配置（摘要）

- **配置与代码分离**：所有环境差异来自环境变量/配置中心，禁止将生产密钥写入镜像。  
- **无状态进程**：会话与上传进度外置 Redis/OSS；水平扩展依赖无本地粘性（或显式会话亲和策略）。  
- **管理进程**：数据库迁移、批处理与 Web 进程分离 Job/CronWorkload。

---

## 第三部分 核心能力与价值流

### 3.1 三大核心能力（产品收敛）

| 能力 | 用户价值 | 主要承载 |
|------|----------|----------|
| **应用生成** | 少写重复代码，模型即资产 | 元数据建模、**sdk/server/engine**、**studio-generator**（见 [元数据能力对照](../design/modules/元数据能力-实现映射与竞品对照.md)） |
| **企业集成** | 异构系统可编排、可回放 | 集成引擎、连接器、流程 |
| **扩展运行时** | 核心稳定、个性化外置 | 扩展点、插件生命周期、隔离执行 |

**智能元数据 · 双模式交付**（同一 `meta_*`，按实体 `delivery_mode` 选型，**可并存**）：

| 模式 | 路径 | 主责模块 | As-Is |
|------|------|----------|-------|
| **A · 生成式** | 元数据 → 生成源码 → 编译部署 | `studio-generator` + `bone-metadata-server`（catalog） | ✅ 主线 |
| **B · 运行时** | 元数据 → 解释执行动态 API | `bone-metadata-engine` + `sdk` | ⚠️ 规划（META-002B） |

标准 CRUD：**模式 B 成熟后不必为每实体生成 Controller**；生成器收窄为 DDD 骨架、信创审计、ExtPoint 织入等「逃逸舱」。详见 PRD §4.4、[元数据详设](../design/modules/2.%20元数据管理模块详细设计方案.md) §0.1。

### 3.2 四大引擎（对外表述）

| 引擎 | 职责 | 与三大能力关系 |
|------|------|----------------|
| **智能元数据引擎** | 统一元模型 + 双模式应用生成 | 承载「应用生成」 |
| **企业主数据平台** | 唯一可信源、质量、发布 | 消费 catalog 中主数据类实体 |
| **ExtPoint 扩展引擎** | 稳定接口 + 插件实现行业差异 | 承载「扩展运行时」；**不替代** 元数据标准 CRUD |
| **集成引擎** | 连接器与流程编排 | 承载「企业集成」 |

协同顺序（README）：**元数据定义骨架 → 主数据保质量 → ExtPoint 注入差异 → 集成连外部**。ExtPoint 与元数据分工见 [扩展详设](../design/modules/5.%20扩展管理模块详细设计方案.md) §1.5。

### 3.2.1 扩展管理模块实现符合度（As-Is 快照，2026-05-27）

> **详设真源**：[扩展管理详设 v2.5](../design/modules/5.%20扩展管理模块详细设计方案.md) §2；**机器证据**：[`doc/_generated/extension/`](../_generated/extension/)（`collect.py --check`）；**未实现**：[`backlog.yaml`](../../tools/extension-compliance-collector/backlog.yaml)。

| 层次 | 仓库 | As-Is（可验收） | 未完成（[Target]/[Vision]） |
|------|------|-----------------|---------------------------|
| **运行时 SDK** | `bone-extension-sdk` | 四级路由、`ExtensionExecutionGuard` 舱壁/超时、宿主 `@EnableExtensionPoints` | 按插件熔断、Micrometer RED、字节码热载 |
| **控制面 API** | `bone-extension-studio` :**8088** | 扩展点/插件 CRUD、JAR 上传、`:deploy` LRO、`:publish-runtime`、幂等 409、If-Match 412、审计/执行日志游标、ArchUnit | PATCH、Redis 集群幂等、`deployment_status` DDL、制品鉴权下载 |
| **控制台微应用** | `bone-extension-app` :**3008** | 概览/扩展点/插件管理（含 `:bind`/`:unbind` 弹窗、未绑定时部署按钮自动禁用）、观测「沙箱」页（执行日志+审计，**非** Wasm）；`extensionApi` 覆盖 deploy/LRO/upload/rollback/simulate/bind/unbind；Vitest + 可选 e2e | 制品鉴权下载入口（依赖后端 `:download` [Target]）；Wasm「沙箱」属 [Vision] |
| **网关** | `bone-gateway` :**8888** | `/api/v1/extension/**` 转发 Studio | — |

**结论**：在详设 **As-Is 边界**内，扩展模块**后端控制面 + SDK 运行时 + 控制台主流程已实现**；**不等于**产品全量（字节码热载、插件市场、Wasm、RED 指标等见 Backlog）。JAR 上传**仅归档**，实现类须已在宿主 classpath（见详设 §1.1/§4.2）。

**容器视图**（C4 Container · 与 [扩展详设 §5.2](../design/modules/5.%20扩展管理模块详细设计方案.md#52-架构as-is) 同源）：

```mermaid
flowchart TB
  User((运维 / 开发者))

  subgraph CP["管控面 Control Plane"]
    FE["bone-extension-app :3008"]
    GW["bone-gateway :8888"]
    ST["bone-extension-studio :8088"]
  end

  subgraph INF["基础设施"]
    DB[(MySQL · exts_*)]
    Redis[(Redis · 选配)]
  end

  subgraph DP["数据面 Data Plane（业务宿主 JVM）"]
    Host["Host App"]
    SDK["bone-extension-sdk<br/>四级路由 + 舱壁"]
    Host -. "嵌入" .- SDK
  end

  User -->|浏览器| FE
  FE -->|/api/v1/extension/**| GW --> ST
  ST --> DB
  ST -->|publish-runtime| Redis
  Redis -. "订阅路由元数据" .-> SDK
  SDK -->|execution-logs:ingest| ST
```

**关键边界**：业务请求**不经过** `ST`；`ST` 只承担管控与日志聚合。`Redis` 不可用时退化为单进程内存同步（仅 Studio JVM 内可见）。

### 3.3 七大价值流与关键事件

| ID | 价值流 | 关键事件链（摘要） |
|----|--------|-------------------|
| V1 | 元数据与交付 | EntityCreated → Published →（**A**）TemplateSelected → CodeGenerated /（**B**）RuntimeApiEnabled |
| V2 | 权限与安全 | UserLogin → PermissionChecked → AuditLogged |
| V3 | 集成编排 | ConnectorConfigured → FlowDesigned → FlowTested → FlowActivated |
| V4 | 插件扩展 | ExtensionPointDefined → PluginUploaded → PluginDeployed → PluginExecuted |
| V5 | 主数据治理 | MasterEntityDefined → QualityRuleConfigured → DataImported → QualityChecked → Published |
| V6 | 平台运维 | Deployed → ConfigChanged → MetricAlerted → BackupExecuted |
| V7 | 开放能力 | APIRegistered → ThirdPartyIntegrated → CustomLogicApplied |

### 3.4 架构红牌（限期评审）

| 编号 | 风险 | 缓解方向 |
|------|------|----------|
| H-001 | 实体发布后生成物与模型版本不一致 | 生成锁定实体版本 |
| H-002 | 插件拖垮主进程 | CPU/内存配额、超时熔断、隔离运行时 |
| H-003 | 信创/Schema 升级停机 | 双写兼容、独立迁移、灰度 |
| H-004 | AI/自动化越权访问 | 权限快照、双重过滤、契约校验 |
| H-005 | 多租户资源抢占 | 租户分级与配额 |
| H-006 | 事件乱序致状态错乱 | 序列号、幂等、补偿查询 |
| H-007 | 模板渲染失败 | 异步重试、DLQ、人工干预 |
| H-008 | 权限索引与实时决策不一致 | 最终一致 + 对账任务 |

### 3.5 Bone AI 能力中台（AI 原生层）

> **定位**：与 `bone-engine` / `bone-platform` 同级的 **Bone AI 能力中台**，补齐 LLM 运行时与 AI 治理面空白，让 AI 能力成为平台的一等公民，而非外挂组件。与根目录 **README**「Bone AI 能力中台」章节口径一致。

| 模块 | 职责 | 当前状态 |
|------|------|----------|
| `bone-ai-gateway` | 统一 LLM 网关：多模型路由、限流、token / 延迟 / 首字 metrics | 基础已落地，多模型治理演进中 |
| `bone-ai-rag` | RAG 检索 + `GroundingGuard` 接地守卫（防幻觉）+ 金标准评测门禁 + 负向探针 | 检索 / 接地守卫 / 评测门禁已交付 |
| `bone-ai-orchestration` | 智能体 / 工作流编排，结合元模型与扩展点 | 编排基础已实现，深度 Agent 演进中 |
| `bone-ai-trace` | AI 链路追踪，对齐 OpenTelemetry `gen_ai.*` 语义约定 | 映射与自校验已落地 |
| `bone-ai-rules` / `-document` / `-notification` / `-integration` / `-ledger` / `-server` / `-app` | 规则、文档、通知、集成、账本（成本 / 配额）、服务与前端 | 模块已建立，随能力中台持续完善 |

**与四大引擎的关系**：元数据引擎为 AI 应用提供统一模型与数据面；主数据、扩展、集成在消费链路与 AI 能力中台协同；AI 能力中台在上述企业底座之上，提供「模型接入 → 检索增强 → 编排 → 观测治理」的端到端能力。

> **两类 AI 关系（避免混淆）**：
> 1. **Bone 作为 AI 原生平台** —— 上述能力中台让使用 Bone 构建的应用**原生具备** LLM / RAG / Agent 能力（交付给用户的产物）。
> 2. **Bone 自身以 Agentic Engineering 研发** —— 本文 **§17、§19** 所述「用 AI 治理软件交付」，是平台**研发方式**（意图先落成契约，再由 CI 与门禁裁决产出），二者正交，不互相替代。

**相关代码**：[`bone-ai/`](../../bone-ai/)（构件 `bone-ai`，含 11 个子模块）

---

## 第四部分 逻辑与物理架构

### 4.1 三层强约束

| 层级 | 职责 | 典型形态 |
|------|------|----------|
| **前端层** | UI、微前端组装 | React + Qiankun |
| **平台服务层** | API、鉴权、用例编排 | Spring Boot 服务 |
| **引擎层** | 可复用计算与协议能力 | SDK + Starter / 独立引擎模块 |

单模块内：**DDD + CQRS**：`adapter` → `application` → `domain` ← `infrastructure`。

### 4.1.1 模块层级归属与依赖规则（Kernel / Framework / Engine / Platform）

> 与 §4.1 的运行时三层（前端 / 平台服务 / 引擎）视角互补：本节定义**模块依赖方向**的层级语义，约束跨模块依赖，防止 Engine / Platform 分类持续漂移。

**四层语义与当前归属**：

| 层级 | 定义 | 当前归属 | 允许依赖 |
|------|------|----------|----------|
| **Kernel** | 跨模块共享契约与抽象（实体基类、统一响应、租户上下文、`*Api` 契约、事件 Envelope） | `bone-core`、各模块 `api` / `contract` 包、共享内核白名单 | 无（JDK + Bone 最小领域抽象） |
| **Framework** | 横切基础能力（Web 封装、Security、异常、数据源、缓存、事件、可观测） | `bone-framework/*` | Kernel |
| **Engine** | 可嵌入的运行时引擎（建模 / 扩展 / 生成），提供 SDK 底座与引擎内核 | `bone-engine/*` | Kernel、Framework |
| **Platform** | 可独立部署的业务服务（自有 API、Domain、Data） | `bone-platform/*` | Kernel、Framework、Engine 的 SDK 底座 |

**依赖方向（强制）**：`Platform → Engine(SDK 底座) → Framework → Kernel`；禁止 `Kernel → Platform`、`Engine → Platform`。执行载体见门禁规则 `engineModulesMustNotDependOnPlatform`、`platformMustNotDependOnEngineApps`。

**角色与物理位置的三处例外（认可现状，物理收敛列入 MVP 后中期项）**：

1. `bone-metadata-sdk` / `bone-extension-sdk` 物理位于 `bone-engine`，但角色是**被任意层依赖的底座**（当前仅依赖 bone-core）。规则上承认其 SDK 底座地位，不因物理位置视为引擎应用。
2. `bone-metadata-server` / `bone-extension-studio` / `studio-generator` 是可独立部署的**应用壳**，物理位于 `bone-engine`。规则上按 Platform 层约束（不得被 platform 其他服务依赖、不得依赖 platform），物理收敛列入 MVP 后。
3. `bone-integration` 的 Camel 编译与 Flow 执行能力以**平台服务**形态交付（已收敛为唯一集成服务），不再作为独立 engine 演进。

### 4.2 逻辑架构（平台视角）

```mermaid
flowchart TB
  subgraph 前端层
    Shell[Shell 控制台]
    Apps[微应用: IAM/元数据/主数据/集成/系统/扩展]
  end
  subgraph 接入层
    GW[API 网关]
  end
  subgraph 平台服务层
    IAM[IAM]
    MD[主数据]
    SYS[系统]
    INT[集成]
    META[元数据]
    EXT[扩展]
  end
  subgraph 引擎层
    ME[元数据/SmartMeta]
    EE[扩展引擎]
    IE[集成引擎]
  end
  subgraph 基础设施
    Reg[注册/配置中心]
    MQ[消息队列]
    Redis[(Redis)]
    OBS[对象存储]
  end
  subgraph 数据层
    DB[(关系型数据库)]
  end
  Shell --> Apps --> GW --> IAM & MD & SYS & INT & META & EXT
  META --> ME
  MD --> ME
  EXT --> EE
  INT --> IE
  IAM --> Redis
  ME & IE & MD --> DB
  INT --> MQ
```

### 4.3 物理拓扑：客户端—网关—服务—引擎—数据（纵向）

```mermaid
flowchart TD
  Client[客户端] --> Gateway[API 网关]
  Gateway --> Svc[平台服务集群]
  Svc --> Eng[引擎能力]
  Eng --> Repo[仓储抽象]
  Repo --> DS[数据源]
  DS --> DB[(数据库)]
  Eng --> Cache[(缓存)]
  Eng --> MQ2[(消息队列)]
```

### 4.4 核心组件职责表

| 组件 | 职责 | 技术要点 |
|------|------|----------|
| API Gateway | 路由、限流、TLS 终结、租户头注入 | Spring Cloud Gateway / Kong / Nginx 组合选型 |
| 元数据相关服务 | 实体/字段/关系/模板/生成任务 | Spring Boot + Bone Metadata SDK + bone-datasource（动态/多库路由） |
| 主数据服务 | 主数据实体、质量、记录、发布 | 同上（持久化与查询以 Metadata SDK 为主路径） |
| 集成服务 | 连接器、流程、执行历史 | 编排引擎（如 Camel）与团队封装 |
| 扩展服务 | 扩展点、插件元数据、发布回滚 | **As-Is**：元数据热更 + 四级路由 + 执行舱壁（[`bone-extension-engine`](../../bone-engine/bone-extension-engine/README.md)）；**[Target]** 字节码热载/独立 ClassLoader；**[Vision]** Wasm — 见 [扩展管理详设 v2.5 §4.4/§12](../design/modules/5.%20扩展管理模块详细设计方案.md#44-隔离与治理) |
| IAM 服务 | 认证、授权、审计 | `bone-platform/bone-iam`：**Spring Security + JWT**（见模块 `pom.xml`）；行业包等可另用 **SA-Token**（如 `bone-business/tpa-saas`），勿在文档中混为同一默认栈 |
| 各引擎 | 领域内核计算 | 与平台服务 Jar 依赖或进程分离 |

### 4.5 典型数据流（五条）

1. **用户操作**：UI → 网关 → 平台服务 → 引擎 → DB/缓存 → 响应。  
2. **代码生成**：建模 → 发布 → 选模板 → 异步生成任务 → 产物存储（DB/对象存储）→ 下载。  
3. **集成执行**：配连接器 → 设计流程 → 测试 → 激活 → 运行监控与执行日志。  
4. **主数据**：定义实体与质量规则 → 导入 → 质检 → 发布 → 对外 API 消费。  
5. **扩展**：事件触发扩展点 → 引擎按 `BizContext` 四级路由调度实现 → **As-Is** 同进程舱壁/超时执行 → 结果回传与观测（**[Target]** 独立 ClassLoader / 熔断；**[Vision]** Wasm，见 [扩展管理详设 §4.4](../design/modules/5.%20扩展管理模块详细设计方案.md#44-隔离与治理)）。

---

## 第五部分 领域与数据战略

### 5.1 限界上下文

| 上下文 | 类型 | 职责 |
|--------|------|------|
| 元数据域 | 核心 | 模型、模板、生成流水线 |
| 权限 / IAM | 核心 | 身份、授权、审计 |
| 集成域 | 核心 | 连接器、流程、执行与日志 |
| 扩展域 | 核心 | 扩展点、插件元数据、生命周期 |
| 主数据域 | 核心 | 主数据模型、质量、发布 |
| 系统与运维 | 支撑 | 配置、监控、日志、通知 |
| 部署适配 | 支撑 | 多环境、信创、迁移 |

### 5.2 数据边界死守

| 上下文 | 允许存储 | 严禁混入 |
|--------|------------|----------|
| 元数据域 | 实体定义、字段、关系、模板 | 用户凭证、权限位图明文、业务密钥 |
| 权限中台 | 主体/角色/权限、审计、密钥密文 | 业务实体全量内容 |
| 集成域 | 连接器配置、流程定义、执行日志 | 用户密码、无关业务表 |
| 扩展域 | 插件制品元数据、扩展点定义 | 用户凭证 |
| 主数据域 | 主数据记录、质量规则与报告 | 权限策略详情 |

### 5.3 核心聚合与领域事件（摘要）

| 聚合根 | 上下文 | 关键职责 |
|--------|--------|----------|
| Entity（元数据） | 元数据 | 版本、发布、字段与关系 |
| CodeTemplate | 元数据 | 模板版本与生成 |
| IntegrationFlow | 集成 | 激活/停用、定义快照 |
| Plugin | 扩展 | 部署、回滚、版本 |
| MasterDataEntity | 主数据 | 质量规则、记录生命周期 |

| 事件 | 触发时机 | 建议分区键 |
|------|----------|--------------|
| EntityPublished | 实体发布 | tenant_id |
| CodeGenerated | 生成完成 | tenant_id |
| PermissionChanged | 权限变更 | tenant_id |
| FlowActivated | 流程激活 | tenant_id |
| PluginDeployed | 插件部署 | tenant_id |

### 5.4 业务不变量（强一致）

| 上下文 | 不变量 | 手段 |
|--------|--------|------|
| 元数据 | 已发布实体不可原地改字段，须新版本 | 写时复制 / 版本链 |
| 权限 | 授权更新幂等 | 幂等键 + 乐观锁 |
| 集成 | 激活前须测试通过 | 前置校验 |
| 扩展 | 部署前安全扫描 | 沙箱 / 扫描器 |

### 5.5 超大规模扩展（可选目标架构）

当实体规模达 **十亿级** 时考虑：`entity_id` 为雪花 ID，`shard = hash(entity_id) % N`；物理库表拆分与 **TiDB/OceanBase** 等选型通过独立 ADR。**默认交付**以 MySQL 单库或有限分片为主，避免过度设计。

### 5.6 跨上下文编排（Saga 思想）

跨域删除、发布等长事务采用 **可补偿步骤 + 幂等探测 + DLQ**；Saga 状态机与步骤定义以各限界上下文 **ADR + 模块设计** 为准，实现时与各服务事务边界对齐。

---

## 第六部分 技术栈

### 6.1 前端

| 技术 | 版本（规划） | 用途 |
|------|----------------|------|
| React | 18+ | UI |
| TypeScript | 5.x | 类型 |
| Ant Design | 5.x | 组件 |
| Redux Toolkit | 2.x | 状态 |
| React Router | 6.x | 路由 |
| Vite | 4/5 | 构建 |
| Vitest | 2.x | 测试 |
| Qiankun | 2.x | 微前端 |
| Axios | 1.6+ | HTTP |
| Monaco / 图编辑 | 按需 | 建模与编排 |

### 6.2 后端

| 技术 | 版本（规划） | 状态 | 用途 |
|------|----------------|------|------|
| Java | 21 | ✅ 已实现 | 语言（真源 `bone-parent/pom.xml`：`java.version=21`） |
| Spring Boot | 3.5.x | ✅ 已实现 | 应用框架（真源 `bone-parent/pom.xml`：`spring-boot.version=3.5.16`） |
| Spring Cloud / Alibaba | 2025.0.x | ✅ 已实现（BOM，配对 Boot 3.5.16） | 微服务 |
| Bone Metadata SDK | 1.x | ✅ 已实现 | 元数据持久化与仓储扩展（唯一 ORM，禁止 MyBatis / JPA） |
| RocketMQ | 5.2 | 🟡 可选（integration outbox `BONE_INTEGRATION_OUTBOX_MQ_ENABLED` 开启） | 消息 |
| Seata | — | ⛔ **未实现**（由 outbox + 最终一致替代；规划中，需 ADR 定案） | 分布式事务 |
| Redis | 7.x | ✅ 已实现 | 缓存 |
| Redisson | 3.27 | 🟡 部分（缓存/锁按需；未全模块启用） | 分布式协调 |
| Sentinel | — | ⛔ 未实现（gateway 限流/熔断用 Spring Cloud CircuitBreaker + resilience4j） | 限流熔断 |
| Apache Camel | — | 🟡 部分（integration `CamelFlowRuntime` 已启用） | 集成编排 |
| LiteFlow | — | ⛔ 未实现 | 规则编排 |
| SpEL | Spring 6.x | ✅ 已实现（extension / metadata 表达式） | 规则与表达式 |

> **状态说明（2026-08 补充）**：状态列区分「已实现 / 部分 / 可选 / 未实现」；⛔ 项为规划中或已被替代方案，实现前不视为平台能力承诺。

### 6.3 中间件与数据存储

| 技术 | 用途 |
|------|------|
| Nacos | 注册发现、配置 |
| Prometheus + Grafana | 指标与大盘 |
| ELK 或 Loki 等 | 日志检索 |
| MySQL 8.0+ | 主存储 |
| PostgreSQL / 达梦 / 人大金仓 | 多库或信创 |
| MinIO / 云 OBS | 对象存储 |

---

## 第七部分 与当前仓库对齐

| 逻辑组件 | Maven / 目录示例 |
|----------|-------------------|
| 元数据能力族 | **sdk**（数据面，A+B 共用）· **server**（catalog + 扩展字段，:9001）· **engine**（模式 B，选配）· **studio-generator**（模式 A）— [对照](../design/modules/元数据能力-实现映射与竞品对照.md) §1.3 |
| 元数据 `delivery_mode` | `meta_entity.delivery_mode`：`0` GENERATIVE / `1` RUNTIME（As-Is 已落库；RUNTIME 动态 API 见 META-002B-02） |
| 扩展引擎 | `bone-engine/bone-extension-engine/*`（`bone-extension-sdk` 运行时 + `bone-extension-studio` 控制面 **8088**） |
| 扩展控制台微应用 | `bone-frontend/apps/bone-extension-app`（Qiankun 子应用 **3008**，代理网关 **8888**） |
| 集成引擎 | `bone-platform/bone-integration` |
| IAM、主数据、系统、网关等 | `bone-platform/bone-iam`、`bone-masterdata`、`bone-system`、`bone-gateway` 等 |
| 框架 | `bone-framework/*` |
| DDD 蓝图 | `bone-blueprint/`（是否纳入根 `pom.xml` 以仓库为准） |

**易混点**：引擎与平台下可能存在同名业务域（如 integration），文档、日志与监控指标须用 **全限定模块名**。`bone-iam` 默认 HTTP 端口以 **`bone-platform/bone-iam/src/main/resources/application.yml` 中 `server.port` 为准**（当前仓库为 **8081**），勿与 `bone-masterdata` 的 **8084**、`bone-extension-studio` 的 **8088** 等混用（全表见 wiki/03）。**各模块默认端口总表**见 [doc/wiki/03-本地开发与构建.md](../wiki/03-本地开发与构建.md)「常见服务端口」。

**端口（2026-08 校正）**：`bone-integration`=**8085**、`studio-generator`=**8086**、`bone-masterdata`=**8084**（以各模块 `application.yml` 为准）；统一入口走 `bone-gateway`（**8888**），由网关按 `/api/v1/{domain}` 转发。端口总表见 [wiki/03](../wiki/03-本地开发与构建.md)。

---

## 第八部分 API 与路由

### 8.1 前端路由（控制台）

| 路径前缀 | 模块 |
|----------|------|
| /dashboard | 控制台 |
| /metadata | 元数据 |
| /masterdata | 主数据 |
| /extension | 扩展（微应用 `bone-extension-app`） |
| /extension/point | 扩展点管理（As-Is） |
| /extension/plugin | 插件（扩展实现）管理：上传、部署 LRO、回滚、运行时发布、`:bind`/`:unbind` 弹窗（As-Is） |
| /extension/sandbox | 执行日志与审计观测（As-Is；**非** Wasm 运行时，见 [扩展详设 §7.5](../design/modules/5.%20扩展管理模块详细设计方案.md#75-可观测与审计-api)） |
| /integration | 集成 |
| /iam | IAM |
| /system | 系统管理 |

### 8.2 API 版本策略

- **规范真源**：对外统一 **`/api/v1/{domain}/**`**（见 [Bone-API-规范](./Bone-API-规范.md)）。
- **As-Is**：各服务 Controller 以 `/api/v1/...` 为契约；网关 `bone-gateway` 按域转发。
- **弃用**：历史无版本前缀（如 `/api/iam`、`/api/console`、`/v1/metadata`）**不再作为新集成入口**；存量调用须迁移至 v1（历史治理台账 T27，**已完成**；该台账文件已删除，需追溯请查 Git 历史）。
- **演进**：未来 `v2` 须 ADR + 双轨窗口；网关可保留版本剥离能力。

### 8.3 核心 API 一览（契约级索引）

> 下列路径为**设计约定**；与代码不一致时以各服务 **OpenAPI / Controller** 为准。

#### 8.3.1 认证与授权（IAM）

| API 路径 | 方法 | 功能 | 权限 |
|----------|------|------|------|
| `/api/v1/iam/login` | POST | 登录 | 匿名 |
| `/api/v1/iam/logout` | POST | 登出 | 已认证 |
| `/api/v1/iam/refresh` | POST | 刷新令牌 | 已认证 |
| `/api/v1/iam/accounts` | GET/POST | 账号列表/创建 | 管理员 |
| `/api/v1/iam/accounts/{id}` | PUT/DELETE | 更新/删除账号 | 管理员 |
| `/api/v1/iam/roles` | GET/POST | 角色 | 管理员 |
| `/api/v1/iam/roles/{id}` | PUT/DELETE | 更新/删除角色 | 管理员 |
| `/api/v1/iam/roles/{id}/permissions` | POST | 分配权限 | 管理员 |
| `/api/v1/iam/permissions` | GET | 权限列表 | 管理员 |
| `/api/v1/iam/sso/config` | GET | 获取 SSO 配置（占位） | 管理员 |
| `/api/v1/iam/sso/callback` | GET | SSO IdP 回调（**Stub / [Target]**） | 匿名 |
| `/api/v1/iam/audit/logs` | GET | 审计日志 | 管理员 |
| `/api/v1/iam/audit/settings` | GET/PUT | 审计设置（**PUT [Target]**） | 管理员 |
| `/api/v1/iam/tenants` | GET/POST | 租户管理（**[Target]** / 商业版） | 系统管理员 |

> **As-Is/Target 边界**：`sso/config` 当前仅返回占位配置；企业 IdP 联邦 = **[Target]**（IAM 详设 §1.4）。SSO 写入与回调实现见 [IAM 详设](../design/modules/6.%20IAM%E8%B4%A6%E5%8F%B7%E6%9D%83%E9%99%90%E7%AE%A1%E7%90%86%E6%A8%A1%E5%9D%97%E8%AF%A6%E7%BB%86%E8%AE%BE%E8%AE%A1%E6%96%B9%E6%A1%88.md) §5.1。

#### 8.3.2 元数据

> **分 As-Is / [Target] / Vision**（真源：[元数据能力对照](../design/modules/元数据能力-实现映射与竞品对照.md) §5）。**As-Is**：`bone-metadata-server` :9001 上 catalog REST + `fields:*`（扩展字段三模式 API）。实体含 **`delivery_mode`**（GENERATIVE / RUNTIME）。**模式 A** 生成统一走 **`/api/v1/generator/**`**（`studio-generator`，见 [Bone-API-规范 §13.1.1](./Bone-API-规范.md#1311-代码生成generator规范路径)；旧 `/api/v1/generate` 已下线）。**模式 B** 动态 CRUD 由 `bone-metadata-engine` 提供（`/api/v1/runtime/entities/{code}/records`，META-002B-02）。建模字段**嵌套**在实体下，避免与扩展字段 `fields:*` 冲突。

| API 路径 | 方法 | 功能 | 模式 |
|----------|------|------|------|
| `/api/v1/metadata/entities` | GET/POST | 实体列表/创建（含 `delivery_mode`） | A+B |
| `/api/v1/metadata/entities/{id}` | GET/PUT/DELETE | 详情/更新/删除 | A+B |
| `/api/v1/metadata/entities/{id}/publish` | POST | 发布实体 | A+B |
| `/api/v1/metadata/entities/{entityId}/fields` | GET/POST | 建模字段（catalog） | A+B |
| `/api/v1/metadata/entities/{entityId}/fields/{fieldId}` | GET/PUT/DELETE | 字段维护 | A+B |
| `/api/v1/metadata/relationships` | GET/POST | 实体关系 | A+B |
| `/api/v1/metadata/relationships/{id}` | GET/PUT/DELETE | 关系维护 | A+B |
| `/api/v1/generator/data-sources` | GET/POST | 生成器数据源 CRUD（**studio-generator**，模式 A） | A |
| `/api/v1/generator/templates` | GET/POST | 代码模板（细节见 [API §13.1.1](./Bone-API-规范.md#1311-代码生成generator规范路径)） | A |
| `/api/v1/generator/code-generation` | POST | 代码生成**唯一入口**（`?sync=true` 同步 / 默认 LRO 202 + `GET /operations/{id}`；原 `/generation-tasks` 复用入口已移除） | A |
| `/api/v1/runtime/entities/{code}/records` | GET/POST | 动态列表/创建 **[Target]** | B |
| `/api/v1/runtime/entities/{code}/records/{id}` | GET/PUT/DELETE | 动态详情/更新/删除 **[Target]** | B |
| `/api/v1/metadata/templates` | GET/POST | 元数据侧模板（阶段 0；与 generator 模板分离） | Vision |
| `/api/v1/metadata/templates/{id}` | PUT/DELETE | 元数据侧模板维护 | Vision |

#### 8.3.3 主数据

| API 路径 | 方法 | 功能 |
|----------|------|------|
| `/api/v1/masterdata/entities` | GET/POST | 主数据实体 |
| `/api/v1/masterdata/entities/{id}` | PUT | 实体维护 |
| `/api/v1/masterdata/fields` | GET/POST | 字段 |
| `/api/v1/masterdata/records` | GET/POST | 记录/导入 |
| `/api/v1/masterdata/records/{id}/publish` | POST | 发布记录 |
| `/api/v1/masterdata/quality/rules` | GET/POST | 质量规则 |
| `/api/v1/masterdata/quality/check` | POST | 执行质检 |

#### 8.3.4 扩展

> **OpenAPI 真源**：[extension-v1.yaml](./openapi/extension-v1.yaml)；**完整路径表**见 [扩展详设 §7](../design/modules/5.%20扩展管理模块详细设计方案.md#7-api设计)。下列为平台索引（**As-Is** 已实现 unless 标注 [Target]）。

| API 路径 | 方法 | 功能 | As-Is |
|----------|------|------|-------|
| `/api/v1/extension/points` | GET/POST | 扩展点列表/创建（201+Location） | ✓ |
| `/api/v1/extension/points/{id}` | GET/PUT/DELETE | 详情/更新（If-Match）/删除（204） | ✓ |
| `/api/v1/extension/points/{id}` | PATCH | 部分更新 | [Target] |
| `/api/v1/extension/points/{id}:enable`、`:disable` | POST | 启停 | ✓ |
| `/api/v1/extension/plugins` | GET/POST | 扩展实现（插件）列表/创建 | ✓ |
| `/api/v1/extension/plugins:upload` | POST | JAR 上传（multipart，归档） | ✓ |
| `/api/v1/extension/plugins/{id}` | GET/PUT/DELETE | 详情/更新/删除 | ✓ |
| `/api/v1/extension/plugins/{id}/versions` | GET | 制品版本列表 | ✓ |
| `/api/v1/extension/plugins/{id}:deploy` | POST | 部署（默认 **202** LRO；`?sync=true` → 200） | ✓ |
| `/api/v1/extension/operations/{operationId}` | GET | LRO 轮询 | ✓ |
| `/api/v1/extension/plugins/{id}:undeploy` | POST | 卸载 | ✓ |
| `/api/v1/extension/plugins/{id}:rollback` | POST | 回滚 | ✓ |
| `/api/v1/extension/plugins/{id}:bind`、`:unbind` | POST | 绑定/解绑扩展点 | ✓（API + 控制台 UI） |
| `/api/v1/extension/plugins/{id}:publish-runtime` | POST | 发布路由元数据（Redis/内存） | ✓ |
| `/api/v1/extension/plugins/{id}:simulate` | POST | 沙箱模拟调用 | ✓ |
| `/api/v1/extension/overview` | GET | 控制台概览统计 | ✓ |
| `/api/v1/extension/execution-logs` | GET | 执行日志（游标） | ✓ |
| `/api/v1/extension/execution-logs:ingest` | POST | SDK 上报 | ✓ |
| `/api/v1/extension/audit-logs` | GET | 审计日志（游标） | ✓ |
| `/api/v1/extension/sandbox/config` | GET | 观测策略配置 | ✓ |
| `/api/v1/extension/plugins/{id}/versions/{ver}:download` | GET | 鉴权制品下载 | [Target] |

#### 8.3.5 集成

| API 路径 | 方法 | 功能 |
|----------|------|------|
| `/api/v1/integration/connectors` | GET/POST | 连接器 |
| `/api/v1/integration/connectors/{id}` | PUT/DELETE | 连接器维护 |
| `/api/v1/integration/connectors/{id}/test` | POST | 测试连接 |
| `/api/v1/integration/flows` | GET/POST | 流程 |
| `/api/v1/integration/flows/{id}` | PUT/DELETE | 流程维护 |
| `/api/v1/integration/flows/{id}/test` | POST | 测试流程 |
| `/api/v1/integration/flows/{id}/activate` | POST | 激活 |
| `/api/v1/integration/flows/{id}/deactivate` | POST | 停用 |
| `/api/v1/integration/executions` | GET | 执行记录 |
| `/api/v1/integration/executions/{id}/logs` | GET | 执行日志 |

#### 8.3.6 系统管理

| API 路径 | 方法 | 功能 |
|----------|------|------|
| `/api/v1/system/config` | GET/PUT | 系统配置 |
| `/api/v1/system/health` | GET | 健康检查 |
| `/api/v1/system/metrics` | GET | 指标 |
| `/api/v1/system/alert` | GET/POST | 告警规则 [As-Is 单数] |
| `/api/v1/system/alert/{id}` | PUT/DELETE | 规则维护 |
| `/api/v1/system/logs` | GET | 系统日志 |

### 8.4 领域事件与消息 Topic 规范

> **可执行真源**：**[Bone-消息与事件规范.md](./Bone-消息与事件规范.md)**（Topic 命名、信封、注册表、DLQ、Webhook）。下列为摘要；**HTTP 契约测试**见 **[Bone-API-规范.md](./Bone-API-规范.md) §15**。

#### 8.4.1 Topic 命名

格式（小写、点分、**末尾主版本**）：

```text
{scope}.{domain}.{resource}_{action}.v{major}
```

| 段 | 取值 | 示例 |
|----|------|------|
| `scope` | `domain`（领域内） / `platform`（横切） | `domain` |
| `domain` | 引擎或平台域 | `metadata`、`authz`、`integration`、`extension` |
| `resource_action` | 蛇形：资源 + 过去式动作 | `entity_published`、`plugin_deployed` |
| `v{major}` | 不兼容 payload 时递增 | `.v1` → `.v2` |

**禁止**：空格、驼峰、无版本后缀、与 REST 路径 1:1 混用（如 `POST /api/v1/users` 直接当 Topic）。

**分区键**：默认 `tenant_id`；同一租户内顺序敏感的事件（如「配置发布链」）使用同一 key。全局事件可用 `biz_identity_code` 或固定 `platform`。

#### 8.4.2 消息信封（Envelope）

所有 Bone 出站/入站领域事件建议使用统一 JSON 信封（与 REST `traceId` 对齐）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `eventId` | string (UUID) | 幂等键，消费者去重 |
| `eventType` | string | 与注册表 `event` 列一致，如 `EntityPublished` |
| `topic` | string | 实际 Topic 全名 |
| `occurredAt` | string (ISO-8601 UTC) | 事件发生时间 |
| `tenantId` | string | 租户 |
| `traceId` | string | 与 HTTP MDC 一致 |
| `schemaVersion` | string | 载荷 schema，如 `1.0` |
| `payload` | object | 领域载荷 |

**消费**：至少一次投递；处理逻辑必须 **幂等**（`eventId` 或业务唯一键落库去重）。

#### 8.4.3 注册表示例

```yaml
event_mapping:
  - event: EntityPublished
    topic: domain.metadata.entity_published.v1
    partition_key: tenant_id
  - event: CodeGenerated
    topic: domain.metadata.code_generated.v1
    partition_key: tenant_id
  - event: PermissionChanged
    topic: domain.authz.permission_changed.v1
    partition_key: tenant_id
  - event: FlowActivated
    topic: domain.integration.flow_activated.v1
    partition_key: tenant_id
  - event: PluginDeployed
    topic: domain.extension.plugin_deployed.v1
    partition_key: tenant_id
  - event: PluginExecutionFailed
    topic: domain.extension.plugin_execution_failed.v1
    partition_key: tenant_id
```

新增事件：**先登记本表（或模块详设附录）→ 再实现 Producer**；禁止临时 Topic 名。

#### 8.4.4 与 MQ / 集成的关系

| 能力 | 约定 |
|------|------|
| 中间件 | RocketMQ / Kafka 等由部署选型；Topic 名与上表一致 |
| 死信 | `{original_topic}.dlq` 或平台统一 `platform.dead_letter.v1` |
| 对外 Webhook | HTTP 回调，载荷可复用 `payload`；签名见 API 规范 §14.5 |

### 8.5 租户隔离强制规则

- `tenant_id` **必须从可信身份**（JWT/网关会话）解析，**禁止**仅信任请求体中的租户字段覆盖。  
- 网关向下游注入 `X-Tenant-Id` 或等价 metadata；业务层 `TenantContext` 与数据访问拦截器一致化。

### 8.6 REST API 工程化约定

> **完整契约**（URL、响应、错误码、日志、分页、迁移）：见 **[Bone-API-规范.md](./Bone-API-规范.md)**。下列为摘要。

| 主题 | 约定 |
|------|------|
| **资源建模** | 名词复数、层级不宜过深；子资源用 `/parents/{id}/children` |
| **HTTP 语义** | GET 幂等无副作用；POST 创建；PUT/PATCH 全量/部分更新；DELETE 软删时返回 204 或带 body 的 200（团队统一） |
| **统一响应** | 业务成功体为 `data`；错误带 **稳定 `code`**（机器可读）+ `message`（人类可读）+ 可选 `details[]` |
| **错误与 RFC 7807** | 对外公共 API 推荐 **Problem+JSON**（`application/problem+json`）与内部 `ApiResponse` 映射层 |
| **分页** | `page`+`size` 或 `cursor`+`limit`；响应含 `total` 或 `nextCursor`；最大 `size` 上限防 DoS |
| **排序与过滤** | 白名单字段排序；过滤参数校验防注入 |
| **幂等写** | 对「重复提交敏感」接口支持 **`Idempotency-Key`** 请求头 + 服务端去重表（TTL） |
| **乐观并发** | 更新接口支持 `If-Match: {etag}` 或 `version` 字段，冲突返回 **409** |
| **限流响应** | 返回 **429** + `Retry-After`；网关与业务双层可选 |
| **Trace** | 强制 `traceparent` / `X-Request-Id` 透传，与日志、审计关联 |
| **OpenAPI** | 每个对外服务维护 **单一 OpenAPI 3.1 真源**，CI 做破坏性 diff 门禁 |

---

## 第九部分 数据模型

### 9.1 元数据 ER（概念）

```mermaid
erDiagram
    Entity ||--o{ Field : contains
    Entity ||--o{ Relationship : has
    Entity ||--o{ ValidationRule : has
    Entity ||--o{ EntityVersion : has
    Entity ||--o{ CodeGeneration : generates
    CodeTemplate ||--o{ TemplateVersion : has
```

| 概念表 | 说明 | 典型字段 |
|--------|------|----------|
| entity | 业务实体 | id, name, description, status, type, created_at, updated_at |
| field | 字段 | id, entity_id, name, type, length, required, default_value |
| relationship | 关系 | source_entity_id, target_entity_id, type, cardinality |
| validation_rule | 校验 | field_id, type, expression, message |
| entity_version / field_version | 版本快照 | entity_id/field_id, version, content |
| code_template / template_version | 模板 | name, type, content, version |
| code_generation | 生成任务 | entity_id, template_id, status, download_url |

### 9.2 主数据 ER（概念）

```mermaid
erDiagram
    MasterDataEntity ||--o{ MasterDataField : contains
    MasterDataEntity ||--o{ DataQualityRule : has
    MasterDataEntity ||--o{ MasterDataRecord : has
    MasterDataRecord ||--o{ DataQualityResult : has
```

| 概念表 | 说明 |
|--------|------|
| master_data_entity / field | 主数据模型 |
| data_quality_rule | 质量规则 |
| master_data_record | 业务记录 JSON |
| data_quality_result / quality_check / quality_report | 质检与报告 |

### 9.3 IAM 与系统（概念）

- **IAM**：account、role、permission、account_role、role_permission、audit_log、policy、refresh_token（物理表为 `iam_account`、`iam_account_role` 等；历史 `user` / `user_role` 命名已淘汰，见 [API §13.2 迁移表](./Bone-API-规范.md#132-废弃与迁移)）。  
- **系统**：sys_config、sys_log、sys_alert_rule、sys_alert_event。  
- **扩展（Extension Studio）**：exts_extension_point、exts_extension_impl、exts_plugin_version、exts_plugin_execution_log、exts_audit_log。  
- **集成**：int_connector、int_flow、int_flow_node、int_flow_connection、int_execution_log、int_dead_letter、int_outbox、int_template。

**物理表名** 以 `bone-init.sql` 与各模块迁移脚本为准（必含 `tenant_id` 等多租户字段，详见 [数据库开发规范](./数据库开发规范.md)）；本节用法仅为概念视图。

---

## 第十部分 安全与合规

### 10.1 零信任与身份

- **默认不信任网络位置**：每请求校验身份与策略；服务间 **mTLS**（服务网格或 Sidecar）为推荐演进方向。  
- **认证**：JWT + 刷新、短期 access；SSO（OAuth2/OIDC/SAML/LDAP）对接企业 IdP。  
- **会话固定与重放**：登录后轮换会话标识；关键操作二次确认（按风险分级）。

### 10.2 授权与策略

- **RBAC 基线**；演进 **Owner / Deny / ABAC / ReBAC / Default** 五层模型须 **独立 ADR** 与分阶段交付。  
- **管理平面与数据平面** API 分离路由或独立网关，缩小暴露面。

### 10.3 数据与密码学

- **传输**：TLS 1.2+（推荐 1.3）。  
- **存储**：敏感字段信封加密/KMS；密钥与数据 **职责分离**。  
- **脱敏**：日志、导出、非生产环境默认脱敏或合成数据。

### 10.4 网络与运行时

- **K8s NetworkPolicy**、入口 WAF、限流；插件/脚本 **资源边界**（CPU/内存/超时）。  
- **供应链**：依赖与镜像漏洞扫描、**SBOM**（CycloneDX/SPDX）、生产镜像 **签名验签**（Cosign 等）。

### 10.5 审计与合规

- 关键操作全量审计（谁、何时、租户、资源、结果、traceId）；留存可配置；等保与国密按合同启用。

### 10.6 密钥与配置

- 生产 **禁止** 弱默认密码与镜像内明文密钥；**fail-fast** 未配置关键项则拒绝启动；轮换流程文档化。

---

## 第十一部分 性能与扩展性

### 11.1 前端

代码分割（`React.lazy`）、缓存与压缩、关键路径预加载、`memo`/`useMemo`、HTTP/2。

### 11.2 后端

异步化、Redis 热点缓存、连接池、HPA、JVM 与 GC 调优、批量写。

### 11.3 数据库

合理索引、避免 N+1、读写分离、分库分表（见 5.5）、归档冷数据。

### 11.4 插件与 Wasm（增强路线）

沙箱执行、**CPU/内存/超时配额**、热部署与回滚、恶意代码扫描；Wasm 引擎选型需 PoC 与 ADR。

### 11.5 多租户模式

独立库 / 独立 Schema / **共享 Schema + tenant_id**（当前仓库常见）；租户级配置与资源配额。

---

## 第十二部分 部署与可观测性

### 12.1 容器化与 Helm **[Vision]**

> **As-Is**：仓库**无** `bone-chart/` Helm 目录；部署以 Spring Boot 可执行 JAR + 环境变量为主（见 [wiki/03 §部署](../wiki/03-本地开发与构建.md)）。

**[Vision]** 推荐 **Kubernetes + Helm**；Chart 包含 Deployment、Service、Ingress、ConfigMap、Secret、HPA、ServiceAccount。示例：`helm install bone ./bone-chart --set database.host=...`（Chart 待放入 `doc/deployment/`）。

### 12.2 环境

| 环境 | 说明 |
|------|------|
| dev | 单集群或本地，可内嵌中间件 |
| test | 独立中间件，自动化为主 |
| staging | 生产级参数，验收 |
| prod | 多 AZ、密钥外置、审计全开 |

### 12.3 监控告警与日志

基础设施与应用黄金指标；Prometheus 告警规则对接邮件/IM；**分布式追踪**可选用 SkyWalking、OpenTelemetry + Tempo/Jaeger 等，与 README 中「全链路可观测」表述一致；日志集中检索（ELK 等），**保留期**（如 180 天）可配置。

### 12.4 健康检查与就绪（Kubernetes）

| 探针 | 用途 | 建议 |
|------|------|------|
| **liveness** | 进程死锁/僵死重启 | 轻量、勿依赖外部 DB（可用本地 ping） |
| **readiness** | 是否接流量 | 检查 DB/Redis 等关键依赖；失败则摘除 Service |
| **startup** | 慢启动 JVM | 长启动应用启用，避免误杀 |

### 12.5 SLO 与错误预算（摘要）

与 **第二十四部分** 配套：核心 API 延迟与可用性定义 SLO，用错误预算驱动发布节奏（预算耗尽则冻结功能、优先可靠性）。

---

## 第十三部分 DevOps、灾备与高可用

### 13.1 CI/CD 流程

提交 → **Spotless/格式** → 单元测试与覆盖率门禁 → 构建镜像/JAR → **OWASP Dependency-Check** 等安全扫描 → **OpenAPI 破坏性 diff（若有）** → 部署测试环境 → 人工/自动审批 → 灰度/蓝绿发布生产。

### 13.2 高可用与灾备

多副本、健康检查、跨 AZ；RPO/RTO 目标文档化；**定期恢复演练**；配置与制品分离。

### 13.3 发布与回滚

- **蓝绿 / 金丝雀**：Ingress/服务网格按权重切流；**自动回滚**条件：5xx 比例、P99 延迟、业务黄金指标异常。  
- **数据库迁移**：expand/contract 模式，先向后兼容扩展 schema，再切换代码，最后收缩旧列。

---

## 第十四部分 工程治理与技术债务

| 手段 | 说明 |
|------|------|
| 格式 | Spotless + Google Java Format |
| 静态分析 | Checkstyle、PMD、SpotBugs（模块级绑定） |
| 测试与架构 | JUnit 5、Mockito、**ArchUnit** 分层规则 |
| **Docs-as-Code** | 模块 As-Is 由收集器扫描 → `doc/_generated/{module}/` + CI `--check`（首发：[扩展](../design/modules/5.%20扩展管理模块详细设计方案.md)、[蓝图](../../bone-blueprint/README.md)；模板：[Docs-as-Code-模块合规模板](./Docs-as-Code-模块合规模板.md)） |
| 覆盖率 | 核心模块阈值与 CI 联动，逐步提高 |
| 依赖 | 锁定 BOM、定期升级与安全基线 |
| **SBOM 与签名** | 构建产出 CycloneDX SPDX；镜像 **cosign** 签名，部署前校验 |
| **机密扫描** | gitleaks / trufflehog 类工具纳入 CI |
| 技术债务 | backlog + 严重项 ADR；季度还债窗口 |

---

## 第十五部分 实施、测试与发布

### 15.1 开发阶段（示例）

| 阶段 | 核心任务 |
|------|----------|
| 阶段 0 | 控制台、元数据、IAM |
| 阶段 1 | 主数据、扩展管理（**As-Is**：扩展 Studio/SDK + `bone-extension-app` 主流程已实现，见 §3.2.1；[Target] 见扩展 Backlog） |
| 阶段 2 | 集成、系统管理 |
| 阶段 3 | 插件与开放 API（Wasm 市场、字节码热载等 [Vision]，见扩展详设 §12） |

### 15.2 测试矩阵

单元（核心覆盖阈值）、集成、性能、安全扫描、发布前全量回归。

### 15.3 发布与灰度

内部小流量灰度 → 友好客户中比例 → 全量；每阶段定义回滚预案与监控看板。

---

## 第十六部分 风险与依赖

### 16.1 风险示例

| ID | 描述 | 缓解 |
|----|------|------|
| R001 | 元数据学习曲线 | 向导式 UI、文档与视频 |
| R002 | 生成代码不满足复杂场景 | 模板扩展、后置钩子 |
| R003 | 连接器适配成本高 | 标准库 + 自定义连接器规范 |
| R004 | 性能瓶颈 | 缓存、异步、扩展读 |
| R005 | 安全漏洞 | 最小权限、渗透与依赖扫描 |
| R006 | 信创兼容 | 提前矩阵测试 |
| R007 | 插件恶意行为 | 沙箱 + 扫描 + 权限模型 |

### 16.2 关键依赖

Spring Boot/Cloud、Bone Metadata SDK、Nacos、RocketMQ、Redis 等 —— **版本随 `bone-parent` 锁定**；重大升级须回归与 ADR。

---

## 第十七部分 演进与 AI 契约

> 本节历史上只覆盖**工程侧 Agent**（AI 写代码）。运行侧 Agent（AI 跑业务）的契约面自 2026-12 起独立成文，见
> [Bone-AI原生应用架构与定位.md](./Bone-AI原生应用架构与定位.md) 与 [Bone-Tool-Contract规范.md](./Bone-Tool-Contract规范.md)。
> 两条线共享租户、权限与可观测性，但风险模型与验收口径不同，不得互相套用。

### 17.1 三层协议（可选：Agentic 工程）

| 层级 | 产物 | 作用 |
|------|------|------|
| Layer 0 意图 | intent.yaml | 目标、约束、成功标准 |
| Layer 1 契约 | architecture_contract.yaml、code_contract.yaml | 不可违反的架构与生成规则 |
| Layer 2 执行 | agent-plan.yaml、task-graph.json | 多 Agent 分解与校验闭环 |

详见 [doc/agenticx/Bone-Agentic-Engineering.md](../agenticx/Bone-Agentic-Engineering.md) 与仓库 `.claude/`。

### 17.2 闭环

Intent → Plan → Generate → Validate → Self-Heal → Human Review → Learn。

### 17.3 运行侧 Agent 的契约面（已落地部分）

业务 Agent 不直接改状态：它经**工具契约**调用既有领域能力，由执行器统一做授权、校验、超时与审计。当前落地状态：

| 契约 | 载体 | 状态 |
|---|---|---|
| 工具契约 | `bone-ai-orchestration` 的 `ToolContract` / `ToolRegistry` / `ToolExecutionApplicationService` | 已落地（114 个用例，含装配测试；尚无真实业务消费者） |
| 命令契约 | 工具 schema 校验 + 领域二次校验 | 部分（schema 已校验，领域校验按用例补） |
| 状态契约 | `agent_run` / `agent_step` / `checkpoint` | 未落地（设计稿已出，待 L3 审批） |
| 证据契约 | `ai_trace_snapshot`（LLM 调用级三元组）+ `ToolResult.evidenceRef` | 部分（文档级偏移、规则/知识版本、人工裁决未落） |
| 评测契约 | 标注集 + 回归门禁 | 未落地 |

风险分级 R0–R4 与「签署/付款永不自动」的判定规则在 [Bone-Tool-Contract规范.md](./Bone-Tool-Contract规范.md) 第三节，本文不复制。

---

## 第十八部分 研发 WBS

### 18.1 引擎组（示例）

| 任务 ID | 任务 | 说明 |
|---------|------|------|
| ENG-001 | 智能元数据引擎（`bone-metadata-engine`） | **模式 B**：动态 CRUD、规则/表达式/SmartQL；catalog 与 **模式 A 生成** 见 `server` + `studio-generator` |
| ENG-002 | 主数据平台 | 质量与发布 |
| ENG-003 | 扩展引擎 | 扩展点与执行隔离 |
| ENG-004 | 集成引擎 | 连接器与编排 |
| ENG-005 | 权限决策组件 | 与 IAM 协同 |

### 18.2 平台组

| 任务 ID | 任务 | 说明 |
|---------|------|------|
| PLAT-001 | 管理服务 / 控制台 | 聚合入口 |
| PLAT-002～006 | 各域 API | 对应元数据、主数据、扩展、集成、IAM |
| PLAT-007 | 前端微应用 | Qiankun 子应用联调 |

### 18.3 集成组

连接器开发、流程模板、插件样例、系统集成与性能测试。

---

## 第十九部分 AI 可执行规范示例

### 19.1 实体（Entity）CRD 风格示例

```yaml
apiVersion: bone.io/v1
kind: Entity
metadata:
  name: User
  description: 用户实体
spec:
  attributes:
    - name: id
      type: Long
      primaryKey: true
    - name: username
      type: String
      unique: true
    - name: email
      type: String
      unique: true
  relations:
    - name: roles
      type: ManyToMany
      target: Role
```

### 19.2 扩展点（ExtensionPoint）

```yaml
apiVersion: bone.io/v1
kind: ExtensionPoint
metadata:
  name: userCreated
  description: 用户创建后触发
spec:
  type: POST
  target: User
  parameters:
    - name: user
      type: User
```

### 19.3 服务与部署（片段）

```yaml
apiVersion: bone.io/v1
kind: ServiceConfig
metadata:
  name: metadata-service
spec:
  replicas: 3
  resources:
    cpu: "2"
    memory: 4Gi
  env:
    - name: DB_URL
      value: jdbc:mysql://mysql:3306/metadata
```

```yaml
apiVersion: bone.io/v1
kind: Environment
metadata:
  name: production
spec:
  components:
    - name: mysql
      version: "8.0"
      replicas: 3
    - name: redis
      version: "7.0"
      replicas: 3
```

---

## 第二十部分 ADR 与术语

### 20.1 架构决策记录（索引）

| 决策 ID | 内容 | 结论方向 |
|---------|------|----------|
| ADR-001 | 前端框架 | React 18 + TS |
| ADR-002 | 持久化与元数据 | Bone Metadata SDK |
| ADR-003 | 服务形态 | Spring Cloud 微服务 |
| ADR-004 | 主数据库 | MySQL 8 为主，信创多引擎可选 |
| ADR-005 | 分层体系 | UI → Service → Engine |
| ADR-006 | 统一领域词汇 | Entity、Attribute、Relation、Policy、Event、ExtensionPoint |
| ADR-007 | 产品能力收敛 | 应用生成、企业集成、扩展运行时 |
| ADR-008 | 权限演进 | Policy / 五层模型分阶段 |
| ADR-009 | 插件隔离 | Sandbox / ClassLoader / Wasm 路线评估 |
| ADR-010 | 架构沟通 | C4 视图 + 本文为 `doc/architecture/` 下平台总体真源 |
| ADR-011 | 可靠性治理 | 核心路径定义 SLI/SLO 与错误预算 |

### 20.2 术语表

| 术语 | 解释 |
|------|------|
| 元数据 | 描述数据结构、规则与生成配置的数据 |
| 主数据 | 企业级共享核心业务数据 |
| 扩展点 | 核心流程可被插件挂载的锚点 |
| 连接器 | 对接外部系统的适配组件 |
| CQRS | 命令查询职责分离 |
| ADR | Architecture Decision Record |
| Policy Decision Engine | 策略决策引擎，权限与策略判定 |
| Sandbox | 插件或脚本隔离执行环境 |
| SLI | Service Level Indicator，服务水平测量指标 |
| SLO | Service Level Objective，服务水平目标 |
| SBOM | Software Bill of Materials，软件物料清单 |

---

## 第二十一部分 典型交互时序（详细）

> 下列时序描述**逻辑组件**交互；类名与分层以各模块实现为准。

### 21.1 元数据：创建实体与生成代码

```mermaid
sequenceDiagram
    participant C as 客户端
    participant GW as API 网关
    participant MC as 元数据服务
    participant EM as 实体管理/领域服务
    participant CG as 代码生成器
    participant DB as 数据库

    C->>GW: POST /api/v1/metadata/entities
    GW->>MC: 转发（带租户）
    MC->>EM: 创建实体
    EM->>DB: 持久化
    DB-->>EM: OK
    EM-->>MC: 聚合结果
    MC-->>GW: ApiResponse
    GW-->>C: 201/200

    C->>GW: POST /api/v1/metadata/generate
    GW->>MC: 提交生成任务
    MC->>CG: 异步生成
    CG->>DB: 读实体与模板
    CG-->>MC: 任务状态/产物路径
    MC-->>C: taskId / 下载信息
```

### 21.2 主数据：创建记录与质检

```mermaid
sequenceDiagram
    participant C as 客户端
    participant GW as API 网关
    participant MS as 主数据服务
    participant RM as 记录领域逻辑
    participant QM as 质量管理
    participant DB as 数据库

    C->>GW: POST /api/v1/masterdata/records
    GW->>MS: 转发
    MS->>RM: 创建记录
    RM->>DB: 保存
    RM->>QM: 触发质检
    QM-->>MS: 质检结果
    MS-->>C: ApiResponse
```

### 21.3 集成：流程测试与激活

```mermaid
sequenceDiagram
    participant C as 客户端
    participant GW as API 网关
    participant IS as 集成服务
    participant IE as 集成引擎
    participant EXT as 外部系统

    C->>GW: POST .../flows/{id}/test
    GW->>IS: 测试
    IS->>IE: 执行（沙箱/模拟）
    IE->>EXT: 可选真实探测
    EXT-->>IE: 响应
    IE-->>IS: 结果
    IS-->>C: 成功/失败详情

    C->>GW: POST .../flows/{id}/activate
    GW->>IS: 激活
    IS->>IE: 切换状态
    IE-->>IS: OK
    IS-->>C: 已激活
```

### 21.4 扩展：上传与部署插件

```mermaid
sequenceDiagram
    participant C as 客户端
    participant GW as API 网关
    participant ES as 扩展服务
    participant PM as 插件管理
    participant EE as 扩展引擎

    C->>GW: POST multipart 上传插件
    GW->>ES: 转发
    ES->>PM: 校验与存储元数据
    PM-->>ES: pluginId

    C->>GW: POST .../plugins/{id}:deploy
    GW->>ES: 部署
    ES->>EE: 加载/注册
    EE-->>ES: 状态
    ES-->>C: deployed
```

---

## 第二十二部分 命令—API 映射与 OpenAPI 片段

### 22.1 命令级映射（示例）

```yaml
command_mapping:
  - command: CreateEntity
    http_method: POST
    path: /api/v1/metadata/entities
    idempotency_key: true
    rate_limit: 50 per user per minute
  - command: GenerateCode
    http_method: POST
    path: /api/v1/metadata/generate
    async: true
  - command: GrantPermission
    http_method: POST
    path: /api/v1/authz/permissions/grant
    idempotency_key: true
  - command: CreateFlow
    http_method: POST
    path: /api/v1/integration/flows
    rate_limit: 20 per user per minute
  - command: DeployPlugin
    http_method: POST
    path: /api/v1/extension/plugins/{id}:deploy
```

### 22.2 OpenAPI 3 片段（元数据创建实体）

```yaml
openapi: 3.1.0
info:
  title: Metadata Service API
  version: 1.0.0
paths:
  /metadata/entities:
    post:
      summary: Create a new entity
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [name]
              properties:
                name: { type: string }
                fields:
                  type: array
                  items:
                    $ref: '#/components/schemas/Field'
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Entity'
components:
  schemas:
    Field:
      type: object
      properties:
        name: { type: string }
        type: { type: string }
    Entity:
      type: object
      properties:
        id: { type: string }
        name: { type: string }
        status: { type: string, enum: [draft, published, archived] }
        version: { type: integer }
```

### 22.3 服务—库—端口真源（As-Is + Vision）

**As-Is（仓库默认）** — 真源：[wiki/03 §常见服务端口](../wiki/03-本地开发与构建.md)

| 模块（Maven） | API 前缀 | MySQL 库 | 默认端口 |
|---------------|----------|----------|----------|
| `bone-iam` | `/api/v1/iam/**` | **`bone`**（共享） | **8081** |
| `bone-system` | `/api/v1/system/**` | `bone` | **8083** |
| `bone-integration` | `/api/v1/integration/**` | `bone` | **8085** |
| `bone-masterdata` | `/api/v1/masterdata/**` | `bone` | **8084** |
| `bone-metadata-server` | `/api/v1/metadata/**`、`/api/v1/runtime/**` | `bone` | **9001** |
| `bone-extension-studio` | `/api/v1/extension/**` | `bone` | **8088** |
| `bone-extension-app`（前端） | 浏览器 `/extension/**` → 代理 `/api/v1/extension/**` | — | **3008**（Vite dev） |
| `studio-generator` | `/api/v1/generator/**` | `bone` | **8086** |
| `bone-gateway` | 聚合转发 | — | **8888** |


**[Vision] 微服务拆分示例**（逻辑库拆分、独立 `*_db`、端口仅为示意，**勿作实施或文档引用依据**）：

| 上下文 | 服务名（规划） | API 前缀（规划） | 逻辑库名（规划） | 端口（示意） |
|--------|----------------|------------------|------------------|--------------|
| 元数据 | bone-metadata-server | `/api/v1/metadata/**` | metadata_db | 9001 |
| 权限 | authz-service | `/api/v1/authz` | authz_db | 8082 |
| 集成 | integration-service | `/api/v1/integration` | integration_db | 8085 |
| 扩展 | extension-service | `/api/v1/extension` | extension_db | 8088 |
| 主数据 | masterdata-service | `/api/v1/masterdata` | master_db | 8084 |
| 用户目录 | user-service | `/api/v1/users` | user_db | 8086 |
| 网关 | bone-gateway | — | — | 8888 |

当前仓库为 **模块化单体 + 多进程可选** 混合形态；上表 Vision 行与 As-Is **不一一对应**（例如无独立 `metadata_db`、无 `integration-service:8083`）。**引用端口/库名时以 As-Is 表与 `application.yml` 为准**。

---

## 第二十三部分 C4 架构视图与边界

> 采用 **C4 模型**（Context / Container / Component / Code）统一架构沟通语言；以下到 **容器级**，组件级见各模块设计文档。

### 23.1 Level 1 — 系统上下文（System Context）

| 参与者 | 关系 |
|--------|------|
| 企业用户 / 管理员 | 通过浏览器访问 BONE 控制台 |
| 企业 IdP | OAuth2/OIDC/SAML 与 IAM 集成 |
| 外部业务系统 | 通过 API/连接器与集成引擎交互 |
| 插件开发者 | 上传与维护扩展插件 |

```mermaid
flowchart LR
  User((企业用户))
  IdP((企业 IdP))
  Ext((外部系统))
  Dev((插件开发者))
  BONE["BONE 平台"]
  User --> BONE
  IdP --> BONE
  Ext <--> BONE
  Dev --> BONE
```

### 23.2 Level 2 — 容器图（Containers）

| 容器 | 职责 | 技术 |
|------|------|------|
| Web 控制台 | 微前端壳 + 子应用 | React、Qiankun、Vite |
| API Gateway | 路由、TLS、限流、租户/Trace 注入 | Spring Cloud Gateway 等 |
| 领域服务（多个） | IAM、元数据、主数据、集成、扩展、系统 | Spring Boot |
| 异步与集成运行时 | 流程执行、消息驱动步骤 | MQ、编排引擎 |
| 关系型数据库 | 事务型主存 | MySQL 等 |
| Redis | 缓存、分布式锁、会话 | Redis + 客户端 |
| 对象存储 | 大对象、生成产物、审计归档 | MinIO / S3 |

### 23.3 Level 3 — 组件（示意，单服务内）

以典型 **DDD 分层** 描述容器内逻辑组件：`adapter`（Controller）→ `application`（Handler）→ `domain`（聚合/服务）← `infrastructure`（Repository 实现）。**禁止** application 直接依赖 infrastructure 具体类（依赖倒置）。

### 23.4 Level 4 — 代码

类/包级设计见 `doc/architecture/Bone-DDD-最终实践方案.md` 与 `bone-blueprint`；不在总体方案中展开。

---

## 第二十四部分 非功能需求与 SLO/SLI

### 24.1 NFR 分类矩阵

| 类别 | 要求示例 |
|------|------------|
| **可用性** | 核心 API 月度可用性 ≥ 99.9%（按合同调整） |
| **延迟** | 核心读 P99 小于 500ms（不含复杂报表）；写路径明确超时 |
| **吞吐** | 峰值 QPS 与队列堆积上限在设计书定义 |
| **耐久性** | RPO/RTO；备份加密与异地副本策略 |
| **可维护性** | 模块圈复杂度、文档与 OpenAPI 同步 |
| **可移植性** | 信创与多数据库适配以 ADR 跟踪 |

### 24.2 SLI / SLO / 错误预算（示例，须按环境校准）

| 能力域 | SLI（怎么量） | SLO（目标） | 错误预算用途 |
|--------|----------------|-------------|--------------|
| 网关可用 | 成功 HTTP 比例 | 99.95% / 月 | 预算耗尽则冻结发布、优先修复 |
| 核心读延迟 | P99 延迟 | 小于 500ms（不含复杂报表） | 驱动缓存与索引优化 |
| 集成执行 | 流程成功率 | ≥ 99% | 驱动重试与幂等设计 |

### 24.3 容量与压测

- 上线前对 **读热点、导入批处理、集成峰值** 建立压测基线；**HPA** 指标以 CPU + 自定义 QPS/队列深度组合为佳。

---

## 第二十五部分 API 工程化规范

（与 **§8.6** 配套；以下为补充条目。）

### 25.1 版本与弃用

- URL 版本 `/api/v{n}` 与 **Header 协商**（`Accept-Version`）二选一为主，避免混用。  
- **弃用周期**：至少 **6 个月** Deprecation 响应头 + 文档公告，再下线。

### 25.2 写操作幂等与重试

- 客户端对 **超时** 应可安全重试的接口必须支持 `Idempotency-Key`。  
- 服务端以 `(tenant_id, key)` 唯一约束 + TTL 清理防表膨胀。

### 25.3 批量与导入

- 大文件导入：**异步任务** + 轮询/Webhook；限制单文件大小与行数；病毒扫描与格式校验在接入层完成。

---

## 第二十六部分 韧性工程与流量治理

| 模式 | 场景 | 实现要点 |
|------|------|----------|
| **超时与隔离** | 跨服务调用 | 每跳独立超时；线程池/舱壁隔离 |
| **重试 + 抖动** | 瞬时故障 | 仅对幂等读或可去重写重试；指数退避 + 抖动 |
| **熔断** | 下游不可用 | 失败率阈值打开熔断；半开探测恢复 |
| **舱壁（Bulkhead）** | 集成引擎拖垮主 API | 独立线程池或独立 Deployment |
| **限流与排队** | 突发流量 | 网关令牌桶 + 业务层排队上限 |
| **降级** | 依赖失败 | 只读缓存、功能开关（feature flag） |

---

## 第二十七部分 数据一致性与集成模式

### 27.1 单服务内

- **事务边界**：与 **聚合根** 一致；跨聚合用领域事件最终一致。  
- **CQRS**：命令路径与查询路径分离，读模型可异步投影。

### 27.2 跨服务

| 模式 | 适用 | 说明 |
|------|------|------|
| **Outbox** | 可靠发事件 | 本地事务 + outbox 表 + 发件进程，避免双写 |
| **Saga / TCC** | 长事务 | 可补偿步骤 + 幂等；与 **第五部分 §5.6** 一致 |
| **CDC** | 搜索索引/数仓 | Debezium 等；注意排序与幂等消费 |

### 27.3 CAP 与主从延迟

- 默认 **CP 倾向**（以业务为准）；读从库时接受 **最终一致**，敏感读走主库或版本校验。

---

## 第二十八部分 威胁建模与安全开发生命周期

### 28.1 STRIDE 速查（按域）

| 威胁类型 | 元数据/生成 | IAM | 集成/连接器 | 插件 |
|----------|-------------|-----|--------------|------|
| 欺骗 | IdP 校验 | MFA、防钓鱼 | 双向 TLS/签名 | 插件签名 |
| 篡改 | 实体版本链 | 审计与完整性 | 流程定义签名校验 | 沙箱完整性 |
| 否认 | 审计日志 | 会话与操作审计 | 执行链 trace | 执行审计 |
| 信息泄露 | 脱敏导出 | 最小权限 | 日志脱敏 connector 密钥 | 禁止读宿主敏感文件 |
| 拒绝服务 | 限流、异步生成 | 登录风控 | 流程资源上限 | 配额 |
| 权限提升 | 租户隔离 | RBAC/ABAC | 禁止脚本任意代码执行 | 能力白名单 |

### 28.2 SDL 活动

需求阶段 **隐私/数据分级** → 设计阶段 **威胁建模** → 实现阶段 **SAST/DAST/依赖扫描** → 发布前 **渗透抽检** → 运行期 **漏洞响应与补丁 SLA**。

---

## 第二十九部分 成本、容量与多区域

### 29.1 成本优化

- 非生产环境 **定时缩容**；日志/指标 **采样与分级保留**；冷数据归档对象存储降层。  
- 数据库 **右规格**（instance sizing）+ 慢查询治理，避免过度预留。

### 29.2 多区域（可选）

- **Active-Passive**：备区冷备；RTO 明确。  
- **Active-Active**：冲突解决成本高，仅在有强业务需求 + ADR 时采用；数据复制延迟写进 SLO。

---

## 第三十部分 架构质量门禁与外部参考

### 30.1 架构评审门禁（建议）

| 门禁项 | 说明 |
|--------|------|
| 分层与依赖 | ArchUnit / 包结构检查通过 |
| API 契约 | OpenAPI diff 无破坏性或未走弃用流程（见 [Bone-API-规范](./Bone-API-规范.md) §15） |
| 事件 Topic | 新 Topic 符合 §8.4.1 且已登记 §8.4.3 |
| 安全 | 依赖 CVSS 阈值、容器镜像扫描、密钥扫描 |
| 可观测 | 新服务必须暴露 metrics + 结构化日志 + trace 透传 |
| 运行手册 | 新关键路径须有 Runbook 与 on-call 路由 |

### 30.2 外部参考（非穷尽）

| 参考 | 用途 |
|------|------|
| [C4 Model](https://c4model.com/) | 架构视图 |
| [Google SRE Book](https://sre.google/sre-book/table-of-contents/) | SLO、错误预算 |
| [AWS Well-Architected](https://aws.amazon.com/architecture/well-architected/) | 五大支柱 |
| [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) | 应用安全验证 |
| [CNCF TAG Security](https://github.com/cncf/tag-security) | 云原生安全 |
| [12-Factor App](https://12factor.net/) | 应用形态 |

---

## 审批与维护

| 角色 | 姓名 | 日期 | 状态 |
|------|------|------|------|
| 架构负责人 | | | |
| 研发负责人 | | | |
| 安全负责人 | | | |

**维护说明**：本文件位于 `doc/architecture/`，作为平台总体方案；**产品理念与双模式**以根 [README.md](../../README.md) 为准；模块级细节见 [`doc/design/modules/README.md`](../design/modules/README.md) 与 **Bone-DDD 统一方案**（同目录 `Bone-DDD-最终实践方案.md`）。§22.3 端口表为**规划态微服务示例**，与当前 `bone-*` 默认端口不一致时，以 [wiki/03](../wiki/03-本地开发与构建.md) 与各模块 `application.yml` 为准。v2.1 起增补 C4、SLO/NFR、API 工程化等；**2026-05-17** 修订对齐 README 六大原则、元数据双模式与 `/api/v1` 单轨。

---

*— 文档结束 —*
