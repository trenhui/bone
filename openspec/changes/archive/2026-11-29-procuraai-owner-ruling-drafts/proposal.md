# Proposal

## Why

报告《采购产品方案提炼与 procuraAI 完善建议》（2026-11-28）的 §3 十五条建议已 100% 落地并推送 `origin/dev`，但 §7/§8.3 仍留下 5 项 owner 裁决栏空白：D-21 `business_identity_id` 语义、D-24 五条候选是否入 M2 及编号、指标口径 owner 与基线、历史数字阈值转配置、新增口径是否纳入 CI 三入口判据集合（L3）。空白不是“无需裁决”，而是后续评审无法逐项签核；本轮把这些裁决从散落证据收敛为可会签的推荐草案，且不伪造 owner 结论。

## What Changes

- 新增一份 D-19…D-24 owner 裁决材料化汇总附件，逐项给出：材料证据、推荐裁决文本、未闭合风险、真源锚点、待裁决动作、会签栏；状态统一为 `Draft / 待 owner 批准`，owner 未指派写“未指派”。
- 在 D-21 ADR 草案、D-24 内控候选附件、指标字典治理附件中增加“推荐裁决草案（未签署不生效）”指针段；原有空白勾选栏与 `Proposed` 状态保持不变，不代 owner 勾选。
- 把历史数字（5w/200w/90%/15 天/80%）的处置统一为“owner 可配置示例值 / 非承诺”，不写入门禁常量、不写对外 SLA。
- 对“是否纳入 CI 三入口判据集合（L3）”给出推荐结论与准入条件：本轮不接入；如需接入须按 D-11 四入口一致流程另行立项并做注入必红反证。
- 同步更新原采购建议报告：新增落地章节、更新 `landing_status` 与未决项说明，指向新附件与对应提交。
- **非目标（不改）**：不改 D3-v2 §3 红线、§1.1 四维可见性矩阵、FULL_GATE_KEYS、A10.16 黑名单、`ci.yml`/`check.sh`/`check-procura-ci.sh` 三入口判据集合；不新增能力码/G 卡；不把任何草案标成 `Accepted`/`Landed`；不重做已落地的 10 个 change。

## Capabilities

### New Capabilities

- `procurement/owner-ruling-drafts`: 面向 procuraAI 文档族 D-19…D-24 开口项的 owner 裁决草案能力，规定五项裁决材料的统一字段、fail-closed 状态诚实、真源锚点与本地确定性复核要求。

### Modified Capabilities

- （无。现有 `procurement/owner-freeze-package` 保持 D-01…D-18 范围不变，本轮只新增 D-19…D-24 的裁决材料化能力。）

## Impact

- 只改 procuraAI 文档族与源材料目录中的一份分析报告；无运行时代码、无数据库、无 API 契约变更。
- 门禁实证：`python3 tools/check_procura_alignment.py` fresh 10/10 PASS、exit=0；不新增 `outputs/procuraAI-*.md`，不触发 A10.27 登记。
- 交付：worktree `comet/procuraai-owner-ruling-drafts` → 归档 → 本地提交 → push `origin/dev`；合并时保护并行会话提交，全程不 force。
