---
archived-with: 2026-11-28-procuraai-business-identity-adr
status: final
---
# D-21 业务身份配置挂载方案选型 ADR 草案 Implementation Plan

<!-- comet-task-authority: openspec/changes/procuraai-business-identity-adr/tasks.md -->

> 执行方式：direct（用户已确认 direct_override=true / tdd direct / review off）。纯文档产物，逐项按任务验证。

**Goal:** 为 D-21 产出三选一方案选型 ADR 草案，推荐①（外键引用 HR 组织节点 ID），owner 裁决栏留空，不改真源/门禁/可见性矩阵。

**Design:** `openspec/changes/procuraai-business-identity-adr/design.md`

## Global Constraints

- 不改 `采购总体架构方案.md §9.1` Frozen-Draft v0.1 矩阵、不落字段/DDL、不写解析代码。
- 不新增能力码/G 卡、不碰 FULL_GATE_KEYS / A10.16 黑名单、不新增 `outputs/procuraAI-*.md`。
- 不替 owner 拍板；裁决栏保持空白。

---

<!-- comet-task-ref:79aaac1b-7f0f-48ef-9477-2917b5fe1a22 -->
### Task 1.1 新建 ADR 草案骨架（含真源引用）
- 新建 `doc/ai-product/procuraAI/decisions/business-identity-mounting-adr-draft.md`，写 D-21 背景与 `DECISION-REGISTER.md:66`、`采购总体架构方案.md:418` 引用。
- 验证：文件存在，两处行号引用准确。

<!-- comet-task-ref:8c28aea1-92df-40f6-a79d-c3e0aaac33da -->
### Task 1.2 三选一方案论证
- 逐条写①外键引用 HR 组织节点 ID（推荐）/ ②独立实体（历史已否决）/ ③标签字段（不满足两态语义），每条附 UC_007 证据与取舍。
- 验证：三方案齐全，推荐①有明确理由。

<!-- comet-task-ref:38eafd2b-c25e-4e0c-bf72-f1b3d0ccfdc8 -->
### Task 1.3 只承配置不授权边界
- 引用 `采购总体架构方案.md:405-412` 冻结矩阵，声明解析不得放宽可见性，缺失 fail-closed，标注"未裁决前不得实现"。
- 验证：文本含 fail-closed 与未裁决前不得实现。

<!-- comet-task-ref:151c25d7-00b9-4b06-a90e-2a70955efb42 -->
### Task 1.4 解析 API 草图
- 给出 `resolveBusinessIdentity(tenantId, orgId, employeeNo, roleId)` 签名与语义，仅解析配置挂载点，不返回数据可见性范围。
- 验证：无实现代码、无可见性返回。

<!-- comet-task-ref:6d8a2fa7-c069-4313-abc0-1b453040d515 -->
### Task 1.5 owner 裁决栏
- 三选一勾选 + 其他（附说明）+ 理由 + RA-2 四角色会签占位。
- 验证：全部空白，未被预填。

<!-- comet-task-ref:c9446715-9c37-458b-a8b9-9b530b2cf2db -->
### Task 2.1 文档族 A1 登记
- 在 `README.md` 文档索引与 `文档资产登记与真源裁决.md` 补登记 1 行。
- 验证：不破坏版本行/六卷登记/旧族状态表/`gateEvidenceManifest` 单行锚点。

<!-- comet-task-ref:ffa2180d-ebd2-4c68-bbd6-3ae164b345ef -->
### Task 2.2 黑名单规避
- 全族文案避开 A10.16 精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"）。
- 验证：全族扫描无命中。

<!-- comet-task-ref:13f53939-0661-4a93-b32e-f0af98a0ec8e -->
### Task 2.3 门禁复验
- 运行 `python3 tools/check_procura_alignment.py`，对比 HEAD 基线。
- 验证：退出码与基线一致、门禁不转红；记录实际输出。

## Workflow follow-up

- 交 owner 裁决；裁决前 D-21 保持 `Proposed`。
