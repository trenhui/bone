---
status: draft
archived-with: 2026-11-28-procuraai-tiering-config-rubric
---
# D-22 二维分层判据 + D-23 配置层级与管理员模型 Implementation Plan

<!-- comet-task-authority: openspec/changes/procuraai-tiering-config-rubric/tasks.md -->

> 执行方式：direct（用户已确认 direct_override=true / tdd direct / review off）。纯文档产物，逐项按任务验证。

**Goal:** 为 D-22 补「成熟度阶梯 × 客户规模」二维分层书面判据；为 D-23 补配置中心全局/组织 × 领域分级、独立/继承、双管理员模型；服务三档作为打包维度；不引用旧商业化族失效定价、阈值 owner 示例值。

**Design:** `openspec/changes/procuraai-tiering-config-rubric/design.md`

## Global Constraints

- 不引用旧商业化族失效定价；规模档位 / 覆盖率百分比写 owner 可配置示例值（非承诺），不进 openapi.yaml / 门禁常量 / 对外 SLA。
- 不改 DECISION-REGISTER 的 `Proposed` 状态、不改契约 / DDL / openapi.yaml、不新增能力码 / G 卡。
- 新增根目录独立附件，不改硬编码真源集合，规避 A1/A7 锚点风险。
- 文案避开 A10.16 黑名单精确串，fresh 门禁须 10/10 PASS exit=0。

---

<!-- comet-task-ref:858c290c-7488-4ce0-b324-7fd932ead093 -->
### Task 1.1 新增附件骨架
- 新建 `doc/ai-product/procuraAI/客户分层与配置层级判据-D22-D23附件.md`，头部声明"书面判据 / 不改契约 / 不接门禁 / 阈值示例值非承诺 / 不引用旧商业化族失效定价"，引用 D-22（DECISION-REGISTER.md:67）与 D-23（:68）。
- 验证：文件存在、声明齐全。

<!-- comet-task-ref:3217123d-070d-4de3-b1c7-7b47a3e54310 -->
### Task 1.2 D-22 纵轴成熟度阶梯
- 写 0.x 记账 → 1.0 流程 → 2.0 平台 → 3.0 中台（`产品大学培训…txt:50`），并列交易型 → 战略型 → 平台型（`:26`）。
- 验证：四阶与三形态齐全、证据行号可回溯。

<!-- comet-task-ref:35ed81c8-ee6e-4a10-a2dc-1b00d7edd444 -->
### Task 1.3 D-22 横轴客户规模
- 只给 owner 可配置示例档（留空具体数字），不写千亿/百亿/4 亿级具体数字、不写基础/标准/高级版定价映射。
- 验证：无失效定价引用、规模数字阈值化。

<!-- comet-task-ref:2072ce0a-91f4-449c-a965-7fc95f634207 -->
### Task 1.4 二维分层矩阵
- 逐格给"服务档位可选组合 + 配置模式 + 接入方式"书面判据，每格附材料证据出处。
- 验证：矩阵逐格可复核、无承诺值。

<!-- comet-task-ref:6605a90e-b0cb-4653-be2f-24781193dffd -->
### Task 2.1 配置分级
- 写全局级（对所有组织生效）/ 组织级（选定组织身份范围内生效），证据 `采购中台构想v3.0.txt:38`。
- 验证：两级定义齐全、证据可回溯。

<!-- comet-task-ref:468afca0-668c-4c0a-8f3f-0a4e9e0d656b -->
### Task 2.2 领域维度与配置方式
- 写领域维度（寻源 / 履约 / 商城 / 申请）与配置方式（独立式不继承 / 继承式默认继承可单独配置），证据 `采购中台构想v3.0.txt:38`。
- 验证：四领域与两方式齐全。

<!-- comet-task-ref:f3b5c1c5-017c-4478-a296-dcb204366ee9 -->
### Task 2.3 双管理员模型与继承冲突裁决
- 写超级管理员管全局类、组织管理员管组织级；继承冲突裁决（组织级显式覆盖继承值 / 全局变更对未覆盖组织生效）标"待 owner 冻结"。
- 验证：管理员边界与裁决完整、未写 DDL。

<!-- comet-task-ref:81c4d391-a289-4aae-b218-860d2b0a398b -->
### Task 3.1 服务三档打包维度
- 写核心服务 / 可选服务 / 拓展（`采购中台构想v3.0.txt:47`）作为二维分层每格打包维度。
- 验证：三档齐全。

<!-- comet-task-ref:51c5c3e6-6b09-4a92-9d96-d396852dd6ae -->
### Task 3.2 三条覆盖率曲线
- 写服务化 / 产品化 / 集成力（`采购中台构想v3.0.txt:17`）为 owner 可配置示例值 / 非承诺。
- 验证：未写死百分比、未进 openapi.yaml / 门禁常量 / 对外 SLA。

<!-- comet-task-ref:ceb7fd89-b2a2-4860-b4cd-c8678bf5a2fd -->
### Task 3.3 黑名单规避
- 文案避开 A10.16 黑名单精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"），用"不在 CI 三入口判据集合内"表述。
- 验证：全族扫描零命中。

<!-- comet-task-ref:433d200a-de2c-4261-95aa-99e1b6214492 -->
### Task 3.4 门禁复验
- fresh 运行 `python3 tools/check_procura_alignment.py`，验证 10/10 PASS exit=0。
- 验证：记录实际输出、门禁不转红。
