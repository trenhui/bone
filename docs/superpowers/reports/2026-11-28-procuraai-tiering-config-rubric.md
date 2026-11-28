# Verification Report — procuraai-tiering-config-rubric

## 验证命令与结果

- 门禁命令：`python3 tools/check_procura_alignment.py`
- fresh 执行结果：**EXIT=0，10/10 PASS**（A1–A10 全绿）。实际输出（Build.check 前 fresh 执行，逐行摘录）：
  ```
  [PASS] A1 版本与真源互引
  [PASS] A2 § 引用可解析 / 编号不重复
  [PASS] A3 链接与 SVG 资产
  [PASS] A4 废弃误判表述
  [PASS] A5 平台实证锚点
  [PASS] A6 空集合 fail-closed
  [PASS] A7 LLD 族 12 节模板与模块覆盖
  [PASS] A8 契约工件一致性 / 码字唯一性 / topic 白名单 / InvoiceMatched 字段集合
  [PASS] A9 逐卷可执行规格 §13 八子节 / 专属锚点 / 七类要素 / v0.3 探针
  [PASS] A10 资产裁决 / AI 合规 / 外部锚点 / 版本戳 / 一期边界 / 新资产索引 / 全族字段收敛 / 分期真源 / 合规清单 / 能力账本 / 切片事件状态 / 语义判据 A10.19–A10.28 / CI 供应链基线 / 证据索引 / 当前态证据清单 SSOT
  === 全部通过 (10/10) ===
  ```
- Build.check：`comet check run procuraai-tiering-config-rubric build --local -- python3 tools/check_procura_alignment.py` → exit=0，日志 `.comet/runtime/classic-sdk-checks/…/0dbb7e6f….log`，phase 转 verify。
- Verify：使用 `comet check run`，按 Runtime 输入面判定复用 / 重跑；fresh 门禁结果如上（附实际输出），不声称"Verify 不复用 Build 结果"。

## 验收项逐条核验

| 验收项（来自 proposal/tasks） | 证据 | 结论 |
|---|---|---|
| 附件存在且边界声明齐全 | `doc/ai-product/procuraAI/客户分层与配置层级判据-D22-D23附件.md:1-10`，头部声明书面判据 / 不改契约 / 不接门禁 / 阈值示例值非承诺 / 不引用旧商业化族失效定价 | PASS |
| D-22 纵轴成熟度阶梯 | §2.1 `:18-27`，0.x 记账 → 1.0 流程 → 2.0 平台 → 3.0 中台（`产品大学培训…txt:50`）并列交易型 → 战略型 → 平台型（`:26`），四阶三形态与证据行号齐全 | PASS |
| D-22 横轴规模阈值化 | §2.2 `:29-36`，只给示例档 A/B/C、具体数字留空；显式不复用 D-22 登记行旧三档规模与版本映射（失效定价） | PASS |
| 二维分层书面判据 | §2.3 `:38-51`，4×3 矩阵逐格给服务档位 + 配置模式 + 接入方式，每格附材料证据；接入周期不写承诺值 | PASS |
| 配置分级完整 | §3.1 `:55-62`，全局级 / 组织级 × 领域（寻源 / 履约 / 商城 / 申请），按 `采购中台构想v3.0.txt:38` | PASS |
| 配置方式与管理员模型完整 | §3.2 `:64-69`（独立式 / 继承式 + 冲突裁决）、§3.3 `:71-78`（超级管理员管全局 / 组织管理员管组织级 + 与配置方式耦合），继承裁决标"待 owner 冻结"、未写 DDL | PASS |
| 服务三档打包维度 | §4 `:80-88`，核心 / 可选 / 拓展（`采购中台构想v3.0.txt:47`），不写价格与百分比 | PASS |
| 三条覆盖率曲线 owner 示例值 | §5 `:90-97`，服务化 / 产品化 / 集成力只写 owner 示例值，不写死 30% / 40% / 80% 等历史数字为承诺，不进 openapi.yaml / 门禁常量 / SLA | PASS |
| 不改真源 / D-22 D-23 仍 Proposed | 未改 `DECISION-REGISTER.md` / 契约 / DDL / openapi.yaml / 门禁常量；附件不替 owner 裁决 | PASS |
| 黑名单零命中 | 新增附件对"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking""contract_no 主键"扫描零命中；全族命中的 3 处均为**历史既有文件**，非本次引入；用"不在 CI 三入口判据集合内"表述 | PASS |
| fresh 门禁 10/10 PASS | 见上"验证命令与结果"，exit=0 | PASS |

## 独立审查

review_mode=off（用户明确配置），跳过独立代码审查；纯文档产物无代码 diff。

## 可接受偏差

- Open guard apply 首次 BLOCKED（Classic SDK has a running Action）：`state check open --recover` 显示 `record.status=missing`、`receiptRef=null`，据实 mark-unknown → retry（resolution=not-executed，evidence.summary 写明核对来源）→ 重跑 apply 成功进入 design。未伪造。
- complete-build 首次报 "claimed Action with an unknown outcome"：`state check build --recover` 同样显示 `record.status=missing`、`receiptRef=null`，据实 mark-unknown → retry 后 complete-build 成功。未伪造。
- 任务 ID 在 Open 阶段即完成 `--assign-ids`，计划内 `<!-- comet-task-ref:... -->` 全部使用真实 UUID，未触发设计批准后需求变更。
- propose-build 以 `--confirmed` 提交即自动通过配置（无 pending 决策），无需额外 decide-build；一次多余的 decide-build 调用返回"does not match pending proposal"，未改变任何状态。
- 历史材料中的规模档位、覆盖率百分比、接入周期均按 owner 可配置示例值处理；D-22 登记行的旧定价映射未引用。

## 结论

全部验收项通过，无 CRITICAL / IMPORTANT 问题。可进入 Archive。
