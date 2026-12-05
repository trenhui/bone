# 架构设计文档（`doc/architecture`）

平台架构、工程规范与 UI 约定，要求与仓库实现保持一致。

> Agent 按需加载入口（触发场景 → 该读哪份规范）见 [doc/agents/README.md · 架构规范按需加载](../agents/README.md#架构规范按需加载)；本文件是文档全景索引与新人阅读顺序。

## 阅读顺序（新人）

| 顺序 | 文档 | 说明 |
|------|------|------|
| 0 | [根 README.md](../../README.md) | 产品理念、四大引擎、元数据双模式、演进路线 |
| 1 | [BONE-总体架构设计方案.md](./BONE-总体架构设计方案.md) | 平台总体、模块、NFR |
| 2 | [Bone-DDD-最终实践方案.md](./Bone-DDD-最终实践方案.md)（版本见文首版本行） | DDD 唯一完整入口：原则、决策、门禁、样板、版本历史；术语见 [glossary.md](../glossary.md) |
| 3 | [Bone-API-规范.md](./Bone-API-规范.md) | REST 契约、OpenAPI、契约测试 |
| 4 | [数据库开发规范.md](./数据库开发规范.md) | DDL 真源 `../../bone-init.sql` |

## 规范索引

**HTTP 与契约**：[Bone-API-规范.md](./Bone-API-规范.md) · [Bone-错误码登记.md](./Bone-错误码登记.md) · [openapi/](./openapi/)（域契约）· [Docs-as-Code-模块合规模板.md](./Docs-as-Code-模块合规模板.md) · [_generated/](../_generated/)

**可观测性与运维**：[Bone-日志规范.md](./Bone-日志规范.md) · [Bone-可观测性规范.md](./Bone-可观测性规范.md) · [Bone-配置与环境规范.md](./Bone-配置与环境规范.md) · [config/env/README.md](../../config/env/README.md) · [Bone-Comet工具链基线与升级运维.md](./Bone-Comet工具链基线与升级运维.md)（升级/回滚 SOP、完整性校验、已知上游缺陷登记）

**安全、数据与集成**：[Bone-安全开发规范.md](./Bone-安全开发规范.md) · [Bone-多租户规范.md](./Bone-多租户规范.md) · [Bone-缓存规范.md](./Bone-缓存规范.md) · [Bone-消息与事件规范.md](./Bone-消息与事件规范.md) · [module-boundary-iam-system.md](./module-boundary-iam-system.md) · [0037 集成引擎单模块收敛](./adr/0037-integration-engine-single-module.md)

> `module-boundary-iam-system.md` 界定 `iam_audit_log`（IAM 域审计）与 `sys_log`（系统日志）的写入职责边界。

**AI 与 Agent**：[Bone-AI原生应用架构与定位.md](./Bone-AI原生应用架构与定位.md)（AI 原生判据、五契约、现状实证、路线；区分「工程侧 Agent」与「运行侧 Agent」） · [Bone-Tool-Contract规范.md](./Bone-Tool-Contract规范.md)（Agent 可调能力的强制条款 TC-1～TC-10、R0–R4 定级、接入四步、验收断言）

**质量与交付**：[Bone-测试策略.md](./Bone-测试策略.md) · [Bone-版本与发布规范.md](./Bone-版本与发布规范.md) · [Bone-国际化规范.md](./Bone-国际化规范.md) · [adr/](./adr/)

**前端**：[bone-前端架构.md](./bone-前端架构.md) · [frontend/frontend-ui-spec.md](./frontend/frontend-ui-spec.md) · [SynapClaim-命名规范.md](../ai-product/synapClaim/03-contract/SynapClaim-命名规范.md)（智能理赔系统缩写 `sclaim`、浏览器 URL `/{sclaim}/{module}/{page}`、跨层命名映射；API 路径仍以 [Bone-API-规范](./Bone-API-规范.md) 为准）

**其他**：[元数据能力-实现映射与竞品对照](../design/modules/元数据能力-实现映射与竞品对照.md) · [smartmeta/README.md](./smartmeta/README.md) · [architecture-layers.svg](./architecture-layers.svg)（架构分层总览图：L1 功能层 / L2 数据层 / L3 扩展层 / L4 生态层 + 四大引擎与端口）

## 工程改造与 AI 治理蓝图

| 文档 | 说明 |
|---|---|
| [Bone-AI原生工程基础设施改造方案.md](./Bone-AI原生工程基础设施改造方案.md) | **工程侧 Agent**（AI 写代码）的基础设施收敛型改造施工蓝图 **v3（独立审查 + 业界实践对照复核）**；待审批，非规范正文、非 CI baseline |
| [Bone-AI原生应用架构与定位.md](./Bone-AI原生应用架构与定位.md) | **运行侧 Agent**（AI 跑业务）的定位、五契约、现状实证与路线；含「已落地 / 部分 / 未落地」三态表 |
| [Bone-Tool-Contract规范.md](./Bone-Tool-Contract规范.md) | 工具契约强制规范：TC-1～TC-10、R0–R4 定级与命名降级拦截、接入四步、反例、验收断言、Planned 清单 |
| [Bone-Agent运行态持久化-详细设计-待L3审批.md](./Bone-Agent运行态持久化-详细设计-待L3审批.md) | 状态契约设计稿（3 张表 + 崩溃恢复流程 + 幂等去重 + 验收用例）；**未落地，待 L3**；裁决见 [ADR-0048](./adr/0048-tool-audit-vs-evidence-separation.md) |

## 与 `doc/prd`、`doc/design` 的关系

| 目录 | 职责 |
|------|------|
| `doc/prd/` | 产品需求 |
| `doc/design/modules/` | 模块详设（API 细节以 OpenAPI + 本目录规范为准） |
| `doc/design/lowcode/` | Mode B 专题包 |
| [`reports/`](./reports/) | 人工收敛报告（非 CI 基线） |

## CI 运行工件（封箱 · 勿改路径）

下列文件被 `scripts/check-*.py` / `check.sh` **写死路径**，只改内容、**禁止**挪到子目录（含勿建 `standards/` 再下沉规范正文——`Bone-API-规范.md` 等亦被脚本与 `AGENTS.md` 引用）：

| 类型 | 示例 |
|------|------|
| baseline | `*-baseline.json`（15 个，含 error-code-landing / paging-param-ssot） |
| 门禁状态 | `gate-state.json`、`freeze-ledger.yaml` |
| 裁决权正文 | `HC-006-存量绕过裁决.md`、各 `Bone-*-规范.md`、`数据库开发规范.md` 等 |

## 审查清单

历史审查台账（T1–T37）**已全部完成**，旧文件已删除；需要追溯请查 Git 历史。
