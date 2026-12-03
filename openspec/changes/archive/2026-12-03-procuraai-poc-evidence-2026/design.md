---
comet_change: procuraai-poc-evidence-2026
role: technical-design
canonical_spec: openspec
archived-with: 2026-12-03-procuraai-poc-evidence-2026
status: final
---

# Design

## Context

用户在上一轮已全选四项收尾范围（POC 证据矩阵、fail-closed 验证、G10 骨架 POC、外部依赖材料包）。承载 change 反复被 Comet 0.5.2 的 `classic-open-revalidate` validator 死锁拦截（根因与升级见 2026-12-03 日志），现已升级至 0.5.8 并用正负探针验证 `guard open --apply` 可正常推进。本 change 在干净工具链上重建，采用 `full/current/dev` 隔离，不碰任何在途 change。

合规边界（源码实证）：
- D3-v2 §1.1 仅八能力码（M1–M7 + ORCHESTRATION），G10 未登记；D-20 禁擅增第九码；A14 做「文档真源↔capabilityCodes↔cases」三方比对。
- D-16 授权冻结前工程只做三态 fail-closed / 披露 / rules_only 骨架，不接真实模型、不声明效果达标。
- A10.27 扫描 `outputs/procuraAI-*.md`，本机新增报告须登记索引，故报告落 `docs/superpowers/reports/`。

## Goals / Non-Goals

**Goals:**
- 落地 G10 品类分类纯 domain 规则骨架（唯一命中/歧义回落/fail-closed/双标识/缺标识不出域）。
- 产出逐决策逐模块三态 POC 证据矩阵 + 外部依赖最小输入材料包。
- 登记 fail-closed 负向探针证据。
- 交付 Comet 工具链升级的 3 个必要文件改动。

**Non-Goals:**
- 真模型接入、效果达标声明、D3-v2 增第九码、evalset 条目、CI 判据变更。
- 新增 REST 端点、Spring 条件装配变更、生产数据库操作。
- 代外部责任方（法务/财务/标注/压测/owner）伪造结论或数值。

## Decisions

1. **G10 骨架只做 domain 层**：新增包 `com.bone.procurement.advisory.domain.model.categoryclassification`，含 `CategorySuggestion`（三态值对象）、`CategoryClassificationRules`（纯规则判定）。不进 application/adapter 层，不挂能力码枚举，避免触碰 A14 三方比对与能力码白名单。
2. **三态而非布尔**：建议态/歧义态/不可判定态显式建模，与既有 `AiAvailability` 三态语义对齐；不可判定态不得压成「未参与」。
3. **双标识约束**：suggestion 只有在规则标识与证据引用同时非空时才可出域，否则保持不可判定——与 P0-3「model_version 不得冒充参与证据」的合规精神一致。
4. **报告落 docs/superpowers/reports/**：规避 A10.27 索引门禁，不污染 outputs 报告族。
5. **工具链升级副作用最小化**：回退 AGENTS.md 中文段与 3 个他人 change 的 `change_id` 注入；保留 hook 路径修正（真 bug）、config 注释、guard instructions 官方更新。

## Risks / Trade-offs

- **风险**：G10 骨架虽不挂能力码，但仍属 `bone-procurement-ai-advisory` 模块源码，需保证其测试不引入能力码/evalset 依赖，否则 A14 转红。缓解：仅用 JUnit 纯单元测试，不 import 治理能力码枚举。
- **权衡**：工具链升级引入 state 投影延迟（`withClassicStateProjections`），旧 Run checkpoint 可能有细微行为差异。缓解：本 change 用全新 Run，旧探针 Run 已全部 cancel。
- **边界诚实**：15 项外部依赖无法在本 change 内闭合，材料包只给最小输入与落地路径，不伪造完成。
