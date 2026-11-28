# Proposal：D-21 ADR 补 M/S/B/D 属性分类

## Why

《采购产品方案提炼与procuraAI完善建议-2026-11-28.md》§3 第 2 项提炼出历史实践「M/S/B/D 四类属性 + 隔离 ID，把『配置差异』与『数据可见性』解耦」，处置栏明确写「**吸收为 ADR 的属性分类，不新增隔离维度**」。但已落地的 D-21 ADR 草案（`business-identity-mounting-adr-draft.md`，提交 `cf8a6e35b`）只写了三选一方案、隔离/共享两态、继承式/精确控制，**完全没有 M/S/B/D 分类**——这是 15 条优点中唯一未落地项。

权威出处 `产品大学培训-企业智能-采购中台-蔡晟20190117.txt:104` 明确定义：管控属性 M / 共享属性 S / 业务属性 B / 差异化承载属性 D，采购组织（业务隔离单元）作为隔离 ID，且「角色、权限控制逻辑基于通用的功能权限及数据范围权限（部门维度）」。这正好是 D-21「只承配置不授权、不改变任何数据可见性」验收判据的历史佐证。补这一节即可闭合 §3 十五条优点的落地，无需新增文件或维度。

## What Changes

- 在 `doc/ai-product/procuraAI/decisions/business-identity-mounting-adr-draft.md` 的 §4「约束」内新增 **4.1 属性分类：M/S/B/D 只承配置不授权**（不新增顶层节号、不改后续节号）：
  - 四类属性定义（M 管控 / S 共享 / B 业务 / D 差异化承载）与隔离 ID 语义，引用 `产品大学培训…txt:104`；
  - 与 D-21「只承配置不授权」对齐：角色/权限走通用功能权限 + 部门维度数据范围权限，**不由隔离 ID 授予数据可见性**；
  - 显式声明「不新增隔离维度、不改 `采购总体架构方案.md §9.1` 冻结矩阵、不落库、不新增能力码/G 卡、不接门禁」；
  - 标明该材料为 2019 年 PPT 导出文本，只作实践证据，非现行产品文档。
- **不改** owner 裁决栏（三选一勾选、理由、会签栏保持空白），不改 D-21 在 `DECISION-REGISTER.md:66` 的 `Proposed` 状态。

**非目标（明确不做）**：不新增隔离维度/可见性维度；不改 §9.1 矩阵一个字符；不落 `business_identity_id` 字段/DDL；不写解析代码或单测；不新增能力码/G 卡；不接 CI 门禁；不替 owner 拍板；不改 D3-v2 §3 红线；不新增文档（避免 A1/资产登记锚点改动）。

## Capabilities

### New Capabilities
- 无（本 change 为纯文档草案扩写，不改变任何运行时行为）

### Modified Capabilities
- 无

> 依据 OpenSpec 规则：纯文档/决策产物无 spec 级行为变更，已在 `.openspec.yaml` 设置 `skip_specs: true`。

## Impact

- **文档族**：仅扩写 `decisions/business-identity-mounting-adr-draft.md` 一节；不新增文件，故 README 文档索引与资产登记清单无需改动。
- **真源契约**：不修改。D-21 状态保持 `Proposed`，owner 裁决栏保持空白。
- **代码/DDL/门禁**：零改动。fresh 跑 `python3 tools/check_procura_alignment.py` 预期 10/10 PASS exit=0。
