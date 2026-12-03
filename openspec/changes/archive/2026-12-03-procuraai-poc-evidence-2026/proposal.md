# Proposal

## Why

用户要求「智能采购平台所有模块都完成了吗，把没有完成的功能全部完成，并进行 POC 验证」。盘点结论：27 项决策中约 12 项已落地，其余受外部依赖（owner/法务/财务/标注/压测/跨域 ACL）阻塞，无法在不伪造证据的前提下宣称完成。需要在**不越合规红线**的前提下，交付可实证的收尾成果：一份逐决策逐模块的三态证据矩阵、一份外部依赖最小输入材料包，以及一个 G10 品类分类的纯 domain 规则骨架 POC。

本 change 在 Comet CLI 0.5.2 的 `classic-open-revalidate` validator 死锁修复（升级至 0.5.8，见 2026-12-03 日志）之后重建，承载上述四项收尾工作，不挂靠任何在途 change。

## What Changes

1. **G10 品类分类纯规则骨架 POC**：在 `bone-procurement-ai-advisory` 的 domain 层新增品类建议值对象与纯规则判定（唯一命中给建议、多品类歧义回落、无命中/空白 fail-closed、双标识与证据引用、缺标识不出域）。**不挂能力码、不进 evalset、不进 CI 判据集合、不接真实模型、不声明效果达标**——严格遵守 D3-v2 §1.1 仅八码、D-20 禁增第九码、D-16 冻结前只做骨架的合规边界。
2. **POC 证据矩阵报告**：逐决策/逐模块记录三态（已落地/外部依赖阻塞/可骨架 POC）与机器可验证证据（测试数、门禁、HTTP+MySQL 双证据、fail-closed 负向探针）。
3. **fail-closed 验证**：复用既有 POC 证据（无凭证 401、只读 token 写 403、跨租户空数据、供应商缺失 PO fail-closed），不重复执行但登记为证据。
4. **外部依赖待裁决材料包**：18 项外部依赖的最小输入清单（谁、要什么、卡在哪、给定后的落地路径）。

## Capabilities

### New Capabilities
- `procurement/category-classification-skeleton`: G10 品类分类的纯 domain 规则骨架行为——唯一命中建议态、歧义回落、fail-closed、双标识与证据引用约束。
- `procurement/poc-evidence-matrix`: 采购平台完成度 POC 证据矩阵与外部依赖待裁决材料包的契约。

### Modified Capabilities
（无 spec 级行为变更；不修改现有 capability 的需求。）

## Impact

- 代码：`bone-apps/bone-procurement/bone-procurement-ai-advisory` 新增 domain 包与单测（仅 domain 层，不新增 REST 端点、不改 Spring 装配）。
- 文档：`docs/superpowers/reports/` 下新增证据矩阵与材料包报告（不受 `outputs/procuraAI-*.md` 的 A10.27 索引门禁约束）。
- 门禁：不新增 CI 判据、不改 `FULL_GATE_KEYS`、不改 evalset 下界、不挂能力码。
- 工具链：Comet 0.5.2→0.5.8 升级的 3 个文件改动（hook 路径修正、config 注释、guard instructions）随本 change 交付。
