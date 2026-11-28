---
status: draft
archived-with: 2026-11-28-procuraai-resilience-metrics
---
# S4 韧性指标补充 Implementation Plan

<!-- comet-task-authority: openspec/changes/procuraai-resilience-metrics/tasks.md -->

> 执行方式：direct（用户已确认 direct_override=true / tdd direct / review off）。纯文档产物，逐项按任务验证。

**Goal:** S4 指标字典补断供 / 交付及时率 / 平均交付周期三项韧性指标，口径、公式、数据来源完整；口径 owner 与基线留空待 owner 冻结 / 实测；不写阈值、不进门禁。

**Design:** `openspec/changes/procuraai-resilience-metrics/design.md`

## Global Constraints

- 不填基线数值、不写死阈值、不引用 Sheet4 目标值列；不进 openapi.yaml / 门禁常量 / 对外 SLA。
- 不改真源蓝图 S4 行 / 契约 / DDL / openapi.yaml、不新增能力码 / G 卡、不接门禁。
- 新增根目录独立附件，不改硬编码真源集合，规避 A1/A7 锚点风险。
- 文案避开 A10.16 黑名单精确串，fresh 门禁须 10/10 PASS exit=0。

---

<!-- comet-task-ref:e4e360ae-3452-4fc7-90d3-45999c585d8f -->
### Task 1.1 新增指标附件骨架
- 新建 `doc/ai-product/procuraAI/S4韧性指标补充-断供交付及时率平均交付周期.md`，头部声明"指标口径补充 / 不改契约 / 不接门禁 / 基线留空待实测 / 不写死阈值"，引用蓝图 S4 `:127` 与 `大IT成本&交付指标.txt`。
- 验证：文件存在、声明齐全。

<!-- comet-task-ref:a4cda42e-92cf-41bf-a2bd-6a1f951e1503 -->
### Task 1.2 0 断供（断供次数）
- 写指标定义、计算口径（团队事件计数）、数据来源（Sheet1 / Sheet2），断供判定边界标"待 owner 冻结"。
- 验证：口径完整、无臆造判定。

<!-- comet-task-ref:9b6bec2f-e00f-41c9-9c14-3b027139a135 -->
### Task 1.3 交付及时率
- 如期交付单数 / 交付总单数（Sheet2「二、交付」表，来源 tboss），按团队与地域细分。
- 验证：公式与来源一致。

<!-- comet-task-ref:d77f04f9-185a-4874-8987-8f35398ee78d -->
### Task 1.4 平均交付周期
- PR 完成到接收的工作日数 / 项目 kickoff ~ 首次交付日期（含节假日口径待 owner 冻结），按团队与地域细分。
- 验证：公式与口径歧义标注完整。

<!-- comet-task-ref:3f116b97-9786-40f2-91de-4a0474d94ee1 -->
### Task 2.1 owner 字段与基线留空
- 每项指标设"口径 owner（留空）"与"基线（留空待实测 / 当前不可判定）"，不填数值、不写"已达到"。
- 验证：owner 字段明确、基线留空。

<!-- comet-task-ref:ad1a88d5-d929-4375-a779-813916300c06 -->
### Task 2.2 S4 现有指标字典关系
- 写明为韧性维度补充，不删改 STP / TAT / FN / FP / 申诉率 / override 率 / spend under management / 单位采购成本 / HITL 三项。
- 验证：现有条目未被改动。

<!-- comet-task-ref:b97a2e49-7ba1-4879-b4e3-3cf1d32d4c22 -->
### Task 2.3 阈值处理
- 不引用 Sheet4 目标值列数字、不写死阈值、不进 openapi.yaml / 门禁常量 / 对外 SLA。
- 验证：无承诺值。

<!-- comet-task-ref:d0082d84-c946-411d-bcb6-ef536182076d -->
### Task 2.4 黑名单规避
- 文案避开 A10.16 黑名单精确串，用"不在 CI 三入口判据集合内"表述。
- 验证：新增文件扫描零命中。

<!-- comet-task-ref:00cb2db8-4d35-4111-8789-da10c2d3152c -->
### Task 2.5 门禁复验
- fresh 运行 `python3 tools/check_procura_alignment.py`，验证 10/10 PASS exit=0。
- 验证：记录实际输出、门禁不转红。
