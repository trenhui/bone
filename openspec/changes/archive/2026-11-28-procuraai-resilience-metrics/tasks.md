# Tasks

## 1. S4 三项韧性指标口径附件
- [x] 1.1 在 `doc/ai-product/procuraAI/` 新增 `S4韧性指标补充-断供交付及时率平均交付周期.md`，头部声明"指标口径补充 / 不改契约 / 不接门禁 / 基线留空待实测 / 不写死阈值"，引用蓝图 S4 `:127` 与 `大IT成本&交付指标.txt`；验证文件存在且声明齐全。 <!-- comet-task:e4e360ae-3452-4fc7-90d3-45999c585d8f -->
- [x] 1.2 写 0 断供（断供次数）指标：定义、计算口径（团队事件计数）、数据来源（Sheet1/Sheet2）、断供判定边界标"待 owner 冻结"；验证口径完整且无臆造判定。 <!-- comet-task:a4cda42e-92cf-41bf-a2bd-6a1f951e1503 -->
- [x] 1.3 写交付及时率指标：如期交付单数 / 交付总单数（Sheet2「二、交付」表，来源 tboss）、细分维度；验证公式与来源一致。 <!-- comet-task:9b6bec2f-e00f-41c9-9c14-3b027139a135 -->
- [x] 1.4 写平均交付周期指标：PR 完成到接收工作日数 / 项目 kickoff ~ 首次交付日期（含节假日口径待 owner 冻结）、团队与地域细分；验证公式与口径歧义标注完整。 <!-- comet-task:d77f04f9-185a-4874-8987-8f35398ee78d -->

## 2. owner 字段、基线与门禁复验
- [x] 2.1 每项指标设"口径 owner（留空）"与"基线（留空待实测 / 当前不可判定）"，不填数值、不写"已达到"；验证 owner 字段明确且基线留空。 <!-- comet-task:3f116b97-9786-40f2-91de-4a0474d94ee1 -->
- [x] 2.2 写明与 S4 现有指标字典的关系（韧性维度补充，不删改 STP/TAT/FN/FP/申诉率/override 率/spend under management/单位采购成本/HITL 三项）；验证现有条目未被改动。 <!-- comet-task:ad1a88d5-d929-4375-a779-813916300c06 -->
- [x] 2.3 不写死阈值、不引用 Sheet4"目标值"列数字、不进 openapi.yaml / 门禁常量 / 对外 SLA；验证无承诺值。 <!-- comet-task:b97a2e49-7ba1-4879-b4e3-3cf1d32d4c22 -->
- [x] 2.4 文案避开 A10.16 黑名单精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"）；验证全族扫描零命中（新增文件零命中）。 <!-- comet-task:d0082d84-c946-411d-bcb6-ef536182076d -->
- [x] 2.5 fresh 运行 `python3 tools/check_procura_alignment.py`，验证 10/10 PASS exit=0、门禁不转红；记录实际输出。 <!-- comet-task:00cb2db8-4d35-4111-8789-da10c2d3152c -->

## Workflow follow-up

- 交 owner 冻结三项指标的口径 owner、断供判定边界、平均交付周期节假日口径；基线由 Shadow 双跑实测后回填。
- 是否纳入 Gx 卡片验收 KPI 由 owner 裁决；本 change 不接门禁。
