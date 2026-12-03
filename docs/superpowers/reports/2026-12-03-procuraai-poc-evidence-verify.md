---
comet_change: procuraai-poc-evidence-2026
role: verification-report
canonical_spec: openspec
---

# Verification Report: procuraai-poc-evidence-2026

## Summary

| 维度 | 结果 |
|---|---|
| Completeness | 10/10 任务完成；2 条 ADDED 需求（poc-evidence-matrix / category-classification-skeleton）覆盖 |
| Correctness | 证据矩阵三态计数 9+18=27 与登记册一致；G10 骨架 6/6 绿；双证据链与负向探针如实登记 |
| Coherence | 落盘位置、能力码边界、CI 判据集合均符合 design 与合规边界 |
| 构建/门禁 | 采购 reactor 592 例 0 失败；主门禁 10/10；OpenSpec validate 本 change valid |

## 检查结果

<!-- comet-check-results -->

| 检查 | 结果 | 说明 |
| --- | --- | --- |
| 采购 reactor 全量测试（Verify 复核） | passed | mvn -o -f bone-apps/bone-procurement/pom.xml test; REACTOR_EXIT=0, BUILD SUCCESS, 11 模块, 592 例 0 失败/0 错误/0 跳过 |
| procuraAI 主门禁对齐（Verify 复核） | passed | python3 tools/check_procura_alignment.py; === 全部通过 (10/10) ===, exit=0 |
| OpenSpec validate 本 change 与 main spec | passed | openspec validate procuraai-poc-evidence-2026 → valid; openspec validate --specs 全量通过 |
| 双证据链与 fail-closed 负向探针复核 | passed | risk-alert HTTP 200 ID=783186998578905088 == MySQL 同 ID 逐字段一致; 401/跨租户空数据/未知码404/供应商缺失400 有原始输出; 只读 token 403 缺原始输出已如实标待复核 |

<!-- /comet-check-results -->

## 验证证据

- **G10 骨架 TDD**：RED（类不存在编译失败）→ GREEN（6/6）；`CategorySuggestion`（三态）、`CategoryClassificationRules`（纯规则）落 domain 层。边界核验：源码无 `CapabilityCode`/`evalset`/CI 判据引用（仅一处描述性注释提及 G10）；不挂能力码、不进 evalset/CI、不接模型。
- **POC 证据矩阵**：落 `docs/evidence/2026-12-03-procuraai-poc-evidence-matrix.md`；逐决策三态 Landed 9 / Blocked 18 / Skeleton 1（G10 不计入 27），与 `DECISION-REGISTER.md` D-01～D-27 总数一致。
- **双证据链**：risk-alert HTTP 200 返回 ID `783186998578905088` == MySQL 直查同 ID，字段逐项一致（tenant/supplier/severity/alertType/status/evidenceRef），非单一 2xx。
- **fail-closed 负向探针**：无凭证 401、跨租户读 HTTP 200 + `data:[]`、未知能力码 404、供应商缺失写 PO 400/`31003`，均有原始输出；**只读 token 写 403 缺原始 HTTP 输出，如实标待复核、不虚构**。
- **外部依赖材料包**：落 `docs/evidence/2026-12-03-procuraai-external-dependencies.md`；18 项逐项列责任方/最小输入/卡点/落地路径，与矩阵 18 项 Blocked 一一对应，不代填压测数值、法务结论、成交价、owner 签名。
- **工具链升级**：`comet --version` 0.5.8；3 文件改动就位（hook 路径 `/wps/bone`→`/code/bone` 真 bug 修正、config 仅注释、guard instructions 官方更新）；0.5.2 `classic-open-revalidate` 哈希不一致死锁已根治（正负探针验证见 `2026-12-03.md` 日志）。
- **落盘位置偏差说明**：design.md/plan.md 原写报告落 `docs/superpowers/reports/`，但该目录是 Comet `verification_report` 单一 artifact slot（仅 verify 阶段可写一份）。build 阶段产出的证据矩阵与材料包改落 `docs/evidence/`（同时规避 A10.27），verify 报告保留 reports/ slot；spec delta `poc-evidence-matrix` 的落盘位置要求已同步为 `docs/evidence/`。核心约束「不落 outputs/procuraAI-*.md」始终满足。

## 需求实现映射

- ADDED「procurement/poc-evidence-matrix」：逐决策三态登记（Landed/Blocked/Skeleton）+ 机器证据、双证据链、fail-closed 负向证据（含未验证标注）、外部依赖最小输入材料包、报告落盘合规 —— 5 个 Requirement 均有对应产物与文档证据。
- ADDED「procurement/category-classification-skeleton」：唯一命中建议态、多品类歧义回落、无命中/空白 fail-closed、双标识与缺标识不出域、骨架边界约束 —— 5 个 Requirement 由 `CategorySuggestionTest` 6 例与源码边界核验覆盖。

## 可接受的边界与偏差

- **只读 token 403**：本轮无原始 HTTP 输出，标待复核；按循证铁律不用期望值冒充实测结果。
- **18 项外部依赖**：owner 未指派、书面输入未出具，保持 Blocked；本 change 不越权转 Landed。
- **AI 真模型 / 效果达标**：D-16/D-17 冻结前不声明，功能开关未开、未做运行期验证。
- **CI 三入口判据集合**：本 change 零 diff，未新增判据；A10.16 黑名单精确串未触碰。
- **delta spec 前言 warning**：`openspec validate` 2 条 warning 提示 delta 前言文本不会被 archive 带入 main spec，属提示非错误；关键约束已写入 Requirement 正文。

## Issues by Priority

### CRITICAL

无。

### WARNING

- 只读 token 403 负向探针缺原始输出（已在矩阵 §3/§5 与本文如实标注，列待复核；不阻塞本 change 的文档交付性质）。

### SUGGESTION

- 后续在采购应用运行期重放只读 token 写探针，捕获原始 HTTP 403 响应并回填证据矩阵；另立 change 处理。
- 18 项外部依赖的 owner 书面输入到位后，逐项另立 change 走状态变更与工程验收。

## 最终结论

无 CRITICAL。全部 10 项任务完成、2 条需求覆盖、机器证据链完整（592 例 / 10/10 / 双证据 / 负向探针 / G10 6/6），未验证项如实标注。符合交付条件，可进入 Archive。
