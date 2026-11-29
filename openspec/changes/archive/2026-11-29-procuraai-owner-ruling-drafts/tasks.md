# Tasks

## 1. 汇总裁决材料

- [x] 1.1 创建 `doc/ai-product/procuraai-owner-ruling-drafts/D19-D24-Owner裁决材料化汇总附件.md`（如目录不存在则放 procuraAI 根），写入 D-21/D-24/指标/阈值/CI 五项，每项含状态、owner、推荐裁决、未闭合风险、真源锚点、待裁决动作、会签栏七字段；验证：五项标题与七字段名齐全，状态均为 `Draft / 待 owner 批准`，owner 均为“未指派”，无具体人名、规范编号或冻结阈值 <!-- comet-task:227d8418-5435-4883-bc07-3581696ea3e3 -->
- [x] 1.2 在汇总附件逐项写推荐结论并附证据锚点：D-21 推荐方案①、D-24 五条候选入 M2 会签与编号待 owner、指标走真源+口径 owner+Shadow 双跑、历史数字全部阈值化、CI 本轮不接入且 L3 另立项做注入必红反证；验证：每项可回溯报告 §4.1/§8.3 与既有附件 `file:line`，历史数字均带“owner 可配置示例值 / 非承诺” <!-- comet-task:e79f2aef-3cbf-4a9c-be15-7a9875a8a227 -->

## 2. 既有草案加非签署指针

- [x] 2.1 在 `decisions/business-identity-mounting-adr-draft.md` §7 前新增“推荐裁决草案（未签署不生效）”指针段；验证：git diff 中原四个勾选栏与裁决理由空白逐字不变，`DECISION-REGISTER.md:66` 仍为 `Proposed` <!-- comet-task:aaea56af-b8ea-42a9-a32c-031708940404 -->
- [x] 2.2 在 `D24内控体检候选规则扩展附件-业财解耦与职责分离.md` §5/§6 之间加入汇总附件指针；验证：QH-FD-1～5 表与 QH-FD-N1～N5 探针正文未改，`DECISION-REGISTER.md:69` 仍为 `Proposed` <!-- comet-task:aa42dfa7-ba6a-423f-8a39-8185aa1b18e8 -->
- [x] 2.3 在 `指标字典治理规则附件-口径Owner与字典真源.md` §8 前加入汇总附件指针；验证：§4 口径 owner 与基线留空未改，§6 对 S4 韧性附件的真源互引未改 <!-- comet-task:cab99f86-19a6-42d7-8e4d-2831b7dccee3 -->

## 3. 原报告更新

- [x] 3.1 原地更新 `/Users/renhui.trh/梅山工作/采购产品方案提炼与procuraAI完善建议-2026-11-28.md`：frontmatter `landing_status`、新增落地章节、§7 未决项说明改为指向汇总附件与提交；验证：新章节可定位附件路径与 5 项裁决，§0～§8 历史章节与历史快照未被删改 <!-- comet-task:5fdd8978-ffb3-4e1a-acd2-300e71a16079 -->

## 4. 验证与红线核验

- [x] 4.1 fresh 复跑 `python3 tools/check_procura_alignment.py`，验证：10/10 PASS 且 exit=0，输出留存 <!-- comet-task:cbbc7129-2943-4693-ad75-d3877c611d6f -->
- [x] 4.2 执行本地确定性复核与注入反证：五项齐全、七字段齐全、无 A10.16 黑名单精确串、门禁常量与三入口未变；临时副本删任一裁决项或把推荐写成冻结值必须转红，验证：正常态通过、注入态转红 <!-- comet-task:6478db50-be39-44c0-820e-01738632c117 -->
- [x] 4.3 核对 git diff 文件清单与红线，验证：无 `ci.yml`/`check.sh`/`check-procura-ci.sh`/`FULL_GATE_KEYS`/A10.16 黑名单/能力码/G 卡/§9.1 矩阵变更，提交 SHA 与产物路径一致 <!-- comet-task:e8f82e74-3288-4dcd-be7f-66ab2741daaa -->

## Workflow follow-up

- 归档 change 后完成本地提交，fetch `origin/dev` 并以共同祖先判断真实交集，merge 收敛后 push；核对三方 SHA 与逐文件存在性。
