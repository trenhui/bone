# Tasks

## 1. ADR 草案正文

- [x] 1.1 在 `doc/ai-product/procuraAI/decisions/` 新增 `business-identity-mounting-adr-draft.md`，含 D-21 背景、`DECISION-REGISTER.md:66` 与 `采购总体架构方案.md:418` 引用；验证文件存在且两处行号引用准确。 <!-- comet-task:79aaac1b-7f0f-48ef-9477-2917b5fe1a22 -->
- [x] 1.2 逐条论证 `business_identity_id` 三选一语义（①外键引用 HR 组织节点 ID / ②独立实体 / ③标签字段），每条附 UC_007 历史证据与取舍；验证三方案齐全且推荐①有明确理由。 <!-- comet-task:8c28aea1-92df-40f6-a79d-c3e0aaac33da -->
- [x] 1.3 写入"只承配置不授权"边界：引用 `采购总体架构方案.md:405-412` 冻结矩阵，声明不得放宽可见性；验证文本含 fail-closed 与"未裁决前不得实现"标注。 <!-- comet-task:38eafd2b-c25e-4e0c-bf72-f1b3d0ccfdc8 -->
- [x] 1.4 给出按工号/角色解析的 API 草图（仅签名与语义，不含实现代码）；验证草图不返回数据可见性范围。 <!-- comet-task:151c25d7-00b9-4b06-a90e-2a70955efb42 -->
- [x] 1.5 提供 owner 裁决栏（三选一勾选 + 其他 + 理由 + RA-2 四角色会签占位），保持空白；验证裁决栏未被预填。 <!-- comet-task:6d8a2fa7-c069-4313-abc0-1b453040d515 -->

## 2. 文档族登记与门禁复验

- [x] 2.1 在 `README.md` 文档索引与 `文档资产登记与真源裁决.md` 补登记新 ADR 草案 1 行；验证不破坏 README 版本行/六卷登记/旧族状态表/`gateEvidenceManifest` 单行等锚点。 <!-- comet-task:c9446715-9c37-458b-a8b9-9b530b2cf2db -->
- [x] 2.2 文案避开 A10.16 黑名单精确串（"未接 CI""本轮未改 CI""三条 ProcuraAI* blocking"）；验证全族扫描无黑名单命中。 <!-- comet-task:ffa2180d-ebd2-4c68-bbd6-3ae164b345ef -->
- [x] 2.3 运行 `python3 tools/check_procura_alignment.py`，验证门禁不转红（与 HEAD 基线一致）；记录实际输出与退出码。 <!-- comet-task:13f53939-0661-4a93-b32e-f0af98a0ec8e -->

## Workflow follow-up

- 交 owner 裁决 D-21 三选一；裁决前 D-21 状态保持 `Proposed`，不实现任何解析代码。
- 裁决通过后另立 change 推进矩阵版本 bump 与 RA-2 会签。
