---
archived-with: 2026-12-03-procuraai-poc-evidence-2026
status: final
---
# ProcuraAI POC 证据与 G10 骨架 Implementation Plan

<!-- comet-task-authority: openspec/changes/procuraai-poc-evidence-2026/tasks.md -->

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans（本 change build_mode=autonomous，由主会话按计划实施）。Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 Comet 0.5.8 修复后的干净工具链上，交付 G10 品类分类纯 domain 规则骨架（TDD）、POC 证据矩阵、外部依赖材料包，并确认工具链升级基线不回退。

**Architecture:** G10 骨架严格限定在 `bone-procurement-ai-advisory` 的 domain 层（值对象 + 纯规则），不挂能力码、不进 evalset/CI、不接模型、不新增 REST 端点。证据矩阵与材料包为纯文档，落 `docs/superpowers/reports/`，规避 A10.27。

**Tech Stack:** Java 21 + JUnit 5（advisory 模块单测）；Markdown 报告；Comet CLI 0.5.8。

**Spec:** `openspec/changes/procuraai-poc-evidence-2026/design.md` + 两份 delta spec（`specs/procurement/category-classification-skeleton/spec.md`、`specs/procurement/poc-evidence-matrix/spec.md`）+ `tasks.md`。

## Global Constraints

- D3-v2 §1.1 仅八能力码；D-20 禁增第九码；A14 做「文档真源↔capabilityCodes↔cases」三方比对 ⇒ 骨架不得出现能力码枚举、evalset 条目、CI 判据变更。
- D-16：冻结前工程只做三态 fail-closed / 披露 / rules_only 骨架，不接真实模型、不声明效果达标。
- A10.27 扫描 `outputs/procuraAI-*.md` ⇒ 新增报告落 `docs/superpowers/reports/`，不落 outputs。
- Comet 0.5.8；JDK21 `/Users/renhui.trh/tools/jdk/jdk-21.0.5.jdk/Contents/Home`；Maven `~/.m2/wrapper/dists/apache-maven-3.6.3-bin/1iopthnavndlasol9gbrbg6bf2/apache-maven-3.6.3/bin/mvn`。
- 测试前置：`mvn -o -f <module>/pom.xml test`；spotless 绑 validate，改代码先 `spotless:apply`。
- 完成状态以 `tasks.md` 为准，用 `comet state task-complete` 勾选，不复制 checkbox 到本计划。

## Review Focus

- 空/全空白关键词 ⇒ 不可判定态，不得臆造品类（Task 1 测试覆盖）。
- 多品类命中 ⇒ 歧义态，不选定单一品类（Task 1）。
- 缺证据引用或规则标识 ⇒ 不可判定、不出域（Task 1）。
- 骨架不得引入能力码/evalset/CI 依赖（Task 1.3 静态核验）。
- 报告不得替外部责任方伪造结论/数值（Task 5 验收）。

---

<!-- comet-task-ref:5ad56ed2-0277-46f4-a76d-9c7ddbbc3eca -->
### Task 1.1 RED — CategorySuggestionTest

**Files:**
- Test: `bone-apps/bone-procurement/bone-procurement-ai-advisory/src/test/java/com/bone/procurement/advisory/domain/model/categoryclassification/CategorySuggestionTest.java`

**Interfaces:**
- Consumes: 无。
- Produces: 对 `CategoryClassificationRules.suggest(Set<String> keywords, List<Rule> rules)` 与 `CategorySuggestion` 三态 API 的测试契约。

- [ ] **Step 1: 写失败测试**（唯一命中建议态、多品类歧义回落、空/空白/无命中 fail-closed、双标识、缺标识不出域）
- [ ] **Step 2: 运行确认 RED**：`mvn -o -f bone-apps/bone-procurement/bone-procurement-ai-advisory/pom.xml -Dtest=CategorySuggestionTest -Dsurefire.failIfNoSpecifiedTests=false test` ⇒ 编译失败（类不存在）

<!-- comet-task-ref:b3b7686a-7726-400d-98a0-ae6ecbc647e5 -->
### Task 1.2 GREEN — 纯 domain 骨架

**Files:**
- Create: `.../domain/model/categoryclassification/CategorySuggestion.java`
- Create: `.../domain/model/categoryclassification/CategoryClassificationRules.java`

**Interfaces:**
- Produces: `CategorySuggestion`（状态 enum SUGGESTED/AMBIGUOUS/UNDETERMINED + suggestedCategory + candidates + ruleId + evidenceRef）；`CategoryClassificationRules.suggest(...)` 纯静态方法。

- [ ] **Step 3: 实现最小代码**使测试转绿；三态显式，缺双标识保持 UNDETERMINED
- [ ] **Step 4: 运行确认 GREEN**：同 Step 2 命令 ⇒ PASS

<!-- comet-task-ref:49ef13e4-747c-4c00-a5db-e3aad1935572 -->
### Task 1.3 骨架边界核验

- [ ] **Step 5: 静态核验**：`grep` 确认新增源码无 CapabilityCode/evalset/CI 判据引用
- [ ] **Step 6: 模块全测**：`mvn -o -f .../bone-procurement-ai-advisory/pom.xml test` ⇒ 全绿（spotless:apply 前置）

<!-- comet-task-ref:7b12288d-24c3-4802-8edb-62d0998778d1 -->
### Task 2.1 POC 证据矩阵

**Files:**
- Create: `docs/superpowers/reports/2026-12-03-procuraai-poc-evidence-matrix.md`

- [ ] **Step 7: 写矩阵**：逐决策三态（Landed/Blocked/Skeleton）+ 机器证据（586 例 reactor、10/10 门禁、risk-alert HTTP+MySQL ID 783186998578905088）

<!-- comet-task-ref:b0491fba-a6c4-4146-835c-d17304f108e9 -->
### Task 2.2 fail-closed 负向证据

- [ ] **Step 8: 登记负向探针**：无凭证 401、只读 token 写 403、跨租户空数据、供应商缺失 PO fail-closed；如实标注 AI advisory/governance 未验证（功能开关未开）

<!-- comet-task-ref:05877fc8-0ddd-4e37-87b2-6ab73877932f -->
### Task 2.3 外部依赖材料包

**Files:**
- Create: `docs/superpowers/reports/2026-12-03-procuraai-external-dependencies.md`

- [ ] **Step 9: 写 18 项最小输入清单**：责任方/所需输入/卡点/落地路径，不填虚构数值

<!-- comet-task-ref:cd310b97-0d2d-46de-ad9d-2311c4eae816 -->
### Task 3.1 工具链升级文件确认

- [ ] **Step 10: 确认 3 文件**：`.github/hooks/comet-guard.json`（hook 路径修正）、`.comet/config.yaml`（注释）、`.github/instructions/comet-workflow-guard.instructions.md`（官方更新）

<!-- comet-task-ref:515a444a-aef2-44f6-8fa0-5c47ac5a6017 -->
### Task 3.2 基线复核

- [ ] **Step 11: 复跑**：采购 reactor 全量测试 EXIT=0 + `python3 tools/check_procura_alignment.py` 10/10

<!-- comet-task-ref:3dd1fff8-f6aa-4e7f-b947-3979eaba2979 -->
### Task 4.1 门禁校验

- [ ] **Step 12: OpenSpec validate** 本 change 1/1 + A14 三方比对不转红

<!-- comet-task-ref:3a8f898a-0112-4e6b-b15c-f23dc08d2125 -->
### Task 4.2 Verify 报告

- [ ] **Step 13: 生成 Verify 报告**：`docs/superpowers/reports/2026-12-03-procuraai-poc-evidence-verify.md`，记录 tasks 完成度与证据链
