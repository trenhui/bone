---
change: procuraai-owner-ruling-drafts
design-doc: openspec/changes/procuraai-owner-ruling-drafts/design.md
base-ref: 04e644acca78b36bcfbd85ec8816bc417fccfdbd
archived-with: 2026-11-29-procuraai-owner-ruling-drafts
---

<!-- comet-task-authority: openspec/changes/procuraai-owner-ruling-drafts/tasks.md -->

# procuraai-owner-ruling-drafts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Progress is tracked only in `openspec/changes/procuraai-owner-ruling-drafts/tasks.md`; this plan uses plain bullets and must not add a second checkbox ledger.

**Goal:** 把采购建议报告遗留的 5 项 owner 裁决做成可会签、不可冒充已签署的推荐草案，落地 procuraAI 文档族并同步更新原报告。

**Architecture:** 新增一份汇总附件承载五项裁决的七字段；既有三份附件只加非签署指针，不动原勾选栏与 `Proposed` 状态；原报告在仓库外原地更新；门禁与三入口判据集合保持不变。

**Tech Stack:** Markdown 文档族、Comet Classic SDK、OpenSpec、Python 门禁脚本。

**Spec:** `openspec/changes/procuraai-owner-ruling-drafts/specs/procurement/owner-ruling-drafts/spec.md`；设计见 `openspec/changes/procuraai-owner-ruling-drafts/design.md`。

## Global Constraints

- 产物语言 zh-CN；所有裁决项状态 `Draft / 待 owner 批准`，owner 未指派写“未指派”。
- 不改 `DECISION-REGISTER.md` 的 D-19…D-24 `Proposed` 状态；不勾选原裁决栏；不写 owner 签名、规范编号或冻结阈值。
- 历史数字统一写“owner 可配置示例值 / 非承诺”，不进门禁常量与对外 SLA。
- 不改 `FULL_GATE_KEYS`、A10.16 黑名单、`.github/workflows/ci.yml`、`scripts/check.sh`、`check-procura-ci.sh`；新增文案避开“未接 CI”“本轮未改 CI”等精确串。
- 不新增 `outputs/procuraAI-*.md`，不新增能力码/G 卡，不改 D3-v2 §3 红线与 §9.1 四维可见性矩阵。

## Review Focus

- 原勾选栏是否被误勾选或裁决状态是否被改为 `Accepted` → 任务 2.1/2.2/2.3 的 git diff 逐字核验。
- 历史数字是否被写成承诺 → 任务 1.2 的示例值标记核验与任务 4.2 的注入反证。
- A10.16 精确黑名单串是否误命中 → 任务 4.2 全文扫描。
- 并行会话是否引入真实文件交集 → 任务 4.3 与 Archive 阶段用共同祖先判断。
- 原报告历史章节是否被改写 → 任务 3.1 的 §0～§8 保留核验。

---

### Task 1: 汇总裁决材料

**Files:**
- Create: `doc/ai-product/procuraAI/D19-D24-Owner裁决材料化汇总附件.md`

**Interfaces:**
- Consumes: 报告 §4.1、§7、§8.3；`decisions/business-identity-mounting-adr-draft.md:108-121`；`D24内控体检候选规则扩展附件-业财解耦与职责分离.md:20-61`；`指标字典治理规则附件-口径Owner与字典真源.md:19-78`。
- Produces: 五项裁决的七字段汇总表，供 Task 2 与 Task 3 指针引用。

<!-- comet-task-ref:227d8418-5435-4883-bc07-3581696ea3e3 -->

- **Step 1: 创建汇总附件骨架**
  写入 frontmatter（title/status/change/date）与边界声明：只做可会签草案，不改真源、不代签署、不接门禁。
  验证：文件存在且非空，`status: Draft`。

<!-- comet-task-ref:e79f2aef-3cbf-4a9c-be15-7a9875a8a227 -->

- **Step 2: 写入五项裁决七字段**
  每项含状态、owner、推荐裁决、未闭合风险、真源锚点、待裁决动作、会签栏；推荐分别为 D-21 方案①、D-24 五条候选入 M2 会签、指标治理流程、历史数字阈值化、CI 本轮不接入且 L3 另立项。
  验证：五项标题与七字段名齐全；状态为 `Draft / 待 owner 批准`；owner 为“未指派”；无具体人名/规范编号/冻结阈值；历史数字均带“owner 可配置示例值 / 非承诺”。

### Task 2: 既有草案加非签署指针

**Files:**
- Modify: `doc/ai-product/procuraAI/decisions/business-identity-mounting-adr-draft.md`
- Modify: `doc/ai-product/procuraAI/D24内控体检候选规则扩展附件-业财解耦与职责分离.md`
- Modify: `doc/ai-product/procuraAI/指标字典治理规则附件-口径Owner与字典真源.md`

**Interfaces:**
- Consumes: Task 1 汇总附件路径。
- Produces: 从既有草案到汇总附件的单向指针；既有正文不变。

<!-- comet-task-ref:aaea56af-b8ea-42a9-a32c-031708940404 -->

- **Step 1: D-21 ADR 加指针**
  在 §7 前插入“推荐裁决草案（未签署不生效）”段，指向汇总附件 D-21 项。
  验证：`git diff` 中 §7 四个勾选栏与理由空白逐字不变；`DECISION-REGISTER.md:66` 仍 `Proposed`。

<!-- comet-task-ref:aa42dfa7-ba6a-423f-8a39-8185aa1b18e8 -->

- **Step 2: D-24 附件加指针**
  在 §5/§6 之间插入同一风格的指针段。
  验证：QH-FD-1～5 表与 QH-FD-N1～N5 探针正文未改；`DECISION-REGISTER.md:69` 仍 `Proposed`。

<!-- comet-task-ref:cab99f86-19a6-42d7-8e4d-2831b7dccee3 -->

- **Step 3: 指标治理附件加指针**
  在 §8 前插入指针段。
  验证：§4 口径 owner 与基线留空未改；§6 对 S4 韧性附件的真源互引未改。

### Task 3: 原报告更新

**Files:**
- Modify: `/Users/renhui.trh/梅山工作/采购产品方案提炼与procuraAI完善建议-2026-11-28.md`（仓库外，原地更新，不纳入 git 提交）

<!-- comet-task-ref:5fdd8978-ffb3-4e1a-acd2-300e71a16079 -->

- **Step 1: 原地更新报告**
  更新 frontmatter `landing_status`；新增落地章节记录本 change 与五项推荐；§7 未决项改为指向汇总附件与会签栏。
  验证：§0～§8 历史章节与历史快照未被删改；新章节可定位附件路径与五项裁决。

### Task 4: 验证与红线核验

<!-- comet-task-ref:cbbc7129-2943-4693-ad75-d3877c611d6f -->

- **Step 1: fresh 门禁**
  Run: `python3 tools/check_procura_alignment.py`
  Expected: `=== 全部通过 (10/10) ===`，exit=0。

<!-- comet-task-ref:6478db50-be39-44c0-820e-01738632c117 -->

- **Step 2: 本地确定性复核与注入反证**
  用 Python 读取汇总附件，断言五项、七字段、状态/owner 值、无黑名单精确串、门禁常量未变；在临时副本中删除一项或把推荐改为冻结值，断言复核转红。
  Expected: 正常态 PASS；注入态红。

<!-- comet-task-ref:e8f82e74-3288-4dcd-be7f-66ab2741daaa -->

- **Step 3: git diff 红线核验**
  Run: `git -c core.quotePath=false diff --name-only HEAD`
  Expected: 清单只含本 change 的文档/OpenSpec 产物；不含 `ci.yml`/`check.sh`/`check-procura-ci.sh`/`FULL_GATE_KEYS`/A10.16 黑名单/能力码/G 卡/§9.1 矩阵。
