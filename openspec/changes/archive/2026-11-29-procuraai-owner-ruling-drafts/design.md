---
comet_change: procuraai-owner-ruling-drafts
role: technical-design
canonical_spec: openspec
archived-with: 2026-11-29-procuraai-owner-ruling-drafts
status: final
---

# Design

## Context

当前 procuraAI 文档族已有 D-19…D-24 的证据与提案态附件：D-21 ADR 草案给出三选一方案与空白裁决栏，D-24 内控候选附件给出五条 QH-FD 候选，指标字典治理附件给出口径 owner / 真源 / 变更流程三要素，S4 韧性附件与阈值纪律已分散记录。问题不是缺证据，而是五项待裁决没有可逐项签核的推荐材料。动机见 `proposal.md`，行为要求见新能力规格 `specs/procurement/owner-ruling-drafts/spec.md`。

约束：工作区为独立 worktree；产物语言 zh-CN；执行配置 direct + tdd direct + review off；`FULL_GATE_KEYS` 与 A10.16 黑名单属于受保护判据集合；原报告位于仓库外的源材料目录，更新在原地完成，不纳入 git 提交。

## Goals / Non-Goals

**Goals:**

- 产出一份可会签的 D-19…D-24 裁决汇总附件，逐项给出证据、推荐裁决、风险、真源锚点、待裁决动作与会签栏。
- 在既有草案中增加“推荐裁决草案（未签署不生效）”指针，并把原报告更新到可追溯状态。
- 以 fresh 门禁和本地确定性复核证明：决策状态、勾选栏、门禁常量、三入口判据均未被改写。

**Non-Goals:**

- 不代 owner 勾选、不写 owner 姓名、不分配规范编号、不冻结阈值或基线。
- 不改 `DECISION-REGISTER.md` 的 `Proposed` 状态、不改 LLD 真源、不改 D3-v2 红线与四维可见性矩阵。
- 不新增 `outputs/procuraAI-*.md`，不接 CI 三入口判据集合，不新增能力码或 G 卡。

## Decisions

### 1. 新增汇总附件，而非改写既有裁决栏

**选择**：在 `doc/ai-product/procuraAI/` 新增一份 owner 裁决汇总附件，把五项推荐集中表达；既有 D-21 ADR、D-24 附件、指标治理附件只追加指针段，原勾选栏与状态保持原样。

**理由**：现有附件的空白勾选栏是“未签署”的诚实证据。直接勾选或把推荐写成结论会伪造 owner 行为，且 `DECISION-REGISTER.md` 是导航投影，不应承载推荐正文。**替代方案**：直接改 `DECISION-REGISTER.md` 状态为 `Accepted`——拒绝，违反 fail-closed 与四态状态机。

### 2. 统一字段模板，与 `owner-freeze-package` 同构但不合并

**选择**：每项裁决使用状态、owner、推荐裁决、未闭合风险、真源锚点、待裁决动作、会签栏七字段；状态固定 `Draft / 待 owner 批准`，未指派 owner 写“未指派”。

**理由**：与既有 `procurement/owner-freeze-package` 能力（D-01…D-18）的签核字段同构，便于 owner 一致阅读；但本轮范围是 D-19…D-24，新建独立能力规格，不修改既有规格的 D-01…D-18 覆盖语义。**替代方案**：复用 `owner-freeze-package` 并扩展其范围到 D-24——拒绝，会改变既有验收场景“每个编号出现且仅出现一次”，属于不必要的需求变更。

### 3. 五项推荐内容严格限于报告已给出的证据

**选择**：D-21 推荐方案①（外键引用 HR 组织节点 ID）；D-24 推荐把五条候选作为 M2 候选提交会签、编号由 owner 分配、阈值待冻结；指标推荐“字典真源 + 口径 owner + Shadow 双跑回填”流程；历史数字推荐全部阈值化；CI 推荐本轮不接入、另按 D-11 四入口一致流程立项并做注入必红反证。

**理由**：这些推荐都能从报告 §4.1、§8.3 和既有附件逐字追溯，不引入新业务判断。**替代方案**：由 Agent 直接裁决编号、阈值或接入 CI——拒绝，超出授权且触碰 L3 与红线。

### 4. 门禁与文本边界保持原样

**选择**：不修改 `FULL_GATE_KEYS`、A10.16 黑名单、三入口判据常量；新增文本统一说“不在 CI 三入口判据集合内”，避开 A10.16 精确黑名单串。

**理由**：A10.17 锁死三入口判据集合，任何夹带都会转红或造成假绿；黑名单串扫描 README / 资产登记 / 旧族，新增文案必须避开。**替代方案**：新增本地判据并顺手接 CI——拒绝，属于 L3 独立立项。

### 5. 报告原地更新，git 只提交仓库内产物

**选择**：直接更新源材料目录中的原报告（frontmatter `landing_status`、新增落地章节、未决项说明），仓库内提交只包含 procuraAI 附件、指针段、OpenSpec/design/plan 产物。

**理由**：报告按 M3「存在即登记」纪律落在源材料目录且文件名刻意不以 `procuraAI-` 开头，避免触发 A10.27；它本来就不在 git 跟踪内。**替代方案**：把报告复制进仓库并登记——拒绝，会触发 A10.27 与 README 锚点风险。

## Risks / Trade-offs

- **[owner 不认可推荐]** → 汇总附件保持 Draft，owner 可直接填写裁决栏；推荐文本可整段驳回，不影响既有证据附件。
- **[报告不在 git 内]** → 报告更新只存在源材料目录；提交 SHA 证据与附件路径在报告中写明，便于跨机对照。
- **[并行会话推送]** → push 前 fetch，以共同祖先判断真实交集，用 merge 收敛、不 force，保护先前 change 的 SHA 引用。
- **[A10.16 黑名单误命中]** → 新增文本使用“不在 CI 三入口判据集合内”，不写“未接 CI / 本轮未改 CI”等精确串；因此不需要同步 README 锚点。
- **[本地复核假绿]** → 用临时内存副本做注入反证（删一项或把推荐改成冻结值必须红），不新增工具脚本、不改门禁。

## Migration Plan

1. 创建汇总附件，写入五项裁决材料。
2. 在 D-21 ADR、D-24 附件、指标治理附件追加非签署指针段；原勾选栏与状态逐字不变。
3. 原地更新原报告：frontmatter、落地章节、未决项说明。
4. fresh 复跑 `python3 tools/check_procura_alignment.py`，要求 10/10 PASS、exit=0；再做本地确定性复核与注入反证。
5. 归档 change，本地提交，fetch 后 merge 收敛并 push `origin/dev`；核对三方 SHA 与逐文件存在性。

## Open Questions

（无。owner 裁决内容本身属于本 change 的产物而非待解技术问题；未在材料中出现的编号与阈值保持留白。）
