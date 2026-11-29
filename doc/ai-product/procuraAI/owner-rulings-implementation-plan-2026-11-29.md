---
status: Restricted
layer: governance
truth-for: procuraAI 五项 owner 裁决正式落地执行计划
updated-on: 2026-11-29
---

# procuraAI 五项 owner 裁决正式落地 Implementation Plan

> **For agentic workers:** 按本文件逐任务实现；步骤用 checkbox (`- [ ]`) 跟踪。

**Goal:** 把 D-21、D-24、指标 owner/基线、历史阈值、CI 判据五项从推荐草案转为可版本化、可复核、可机器验证的正式裁决落地。

**Architecture:** 三份 YAML 作为配置真源，一份纯 Python 本地守护脚本以 monitor 模式校验 Markdown 台账与 YAML 的一致性并自带注入反证；不接 CI 三入口，不写运行时代码。

**Tech Stack:** Markdown、YAML、Python 3 标准库（无第三方依赖）。

**Spec:** `docs/superpowers/specs/2026-11-29-procuraai-owner-rulings-final-design.md`

> 路径说明：项目当前有多个 Comet change 占用 `docs/superpowers/` 的登记路径；按用户已批准的实现范围，本计划落在 procuraAI 文档族治理层，不触碰其他 change 的登记路径。

## Global Constraints

- 不改 `tools/check_procura_alignment.py` 的 `FULL_GATE_KEYS`、A10.16 黑名单、`.github/workflows/ci.yml`、`scripts/check.sh`、`doc/ai-product/procuraAI/scripts/check-procura-ci.sh`。
- 不新增能力码 / G 卡；不改契约、DDL、`D3-v2 §3` 红线、`采购总体架构方案.md §9.1` 四维可见性矩阵。
- 新文案避开 A10.16 精确串；统一写“不在 CI 三入口判据集合内”。
- 不伪造实名会签、企业 ER 库最终编号或指标基线数值；owner 用角色 + “用户 2026-11-29 授权裁决”。
- 本轮改动到的 Markdown frontmatter 必须含 `status: Restricted`、`layer`、`truth-for`、`updated-on: 2026-11-29`。
- 原报告位于仓库外，只原地更新，不纳入 git。

## Review Focus

- D-21 不得把配置挂载变成数据授权：测试必须校验 `visibilityGrant: none` 与 `dataVisibilityMatrixChange: false`。
- 指标基线不得被历史数字回填：测试必须校验四类目 `baselineStatus == NOT_DETERMINABLE`。
- 阈值示例不得冒充承诺：测试必须校验所有历史数字条目 `exampleOnly: true` 且指向 `threshold-policy.yaml`。
- D-24 编号不得冒充企业 ER 库编号：测试必须校验 `PROC-IC-07`～`11` 标注 `namespace: project-local`。
- CI 三入口不得被夹带修改：最终 `git diff --name-only` 必须零命中三入口源码与主门禁常量。

---

### Task 1: 配置真源与本地守护脚本

**Files:**
- Create: `doc/ai-product/procuraAI/config/control-rule-registry.yaml`
- Create: `doc/ai-product/procuraAI/config/metric-governance-registry.yaml`
- Create: `doc/ai-product/procuraAI/config/threshold-policy.yaml`
- Create: `doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py`

**Interfaces:**
- Produces: 守护脚本命令 `python3 doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py`，`--self-test` 注入反证后返回 0 表示所有反证均被正确拦截。

- [ ] **Step 1: 先写失败守护**

创建 `check_owner_ruling_landing.py`，实现：
- `load_text(path)` 与 `load_yaml(path)`（YAML 只用标准库做最小键值/列表解析，不引入 PyYAML）。
- `check()` 依次断言：
  1. `control-rule-registry.yaml` 存在，含 `businessIdentity.semantics == hrOrgForeignKey`、`configOnly == true`、`visibilityGrant == none`、`twoState` 含 `isolated`/`shared`、`missPolicy == TenantDefault`、`dataVisibilityMatrixChange == false`。
  2. 同一 YAML 含 `rules` 中 `PROC-IC-01`～`11` 共 11 条；`PROC-IC-07`～`11` 的 `namespace == project-local`、`m2Candidate == true`、`terminalStateEffect == none`、`aiInference == forbidden`。
  3. `metric-governance-registry.yaml` 含四类目 `efficiencyQuality`/`valueCost`/`hitlExperience`/`resilience`，每个 `ownerRole` 非空、`ownerRole != 未指派`、`baselineStatus == NOT_DETERMINABLE`、不得把 `50000`/`2000000`/`0.9`/`15`/`0.8` 写作 baseline。
  4. `threshold-policy.yaml` 中 `historicalExamples` 五条均 `exampleOnly == true`、`commitment == false`、`truthSourceRef == threshold-policy.yaml`；含 `antiSplitting.rollingWindowDays == 30`、`authorityCeiling == highestRiskFactor`、`exceptionPolicy.postReview == true`。
  5. `D19-D24-Owner裁决材料化汇总附件.md` 五项状态均含 `Accepted` 或 `Landed`，且不再出现“owner 未指派 / 待 owner 批准”。
  6. 源码中不得出现 A10.16 黑名单精确串，`FULL_GATE_KEYS` 文本不变。
- `--self-test` 用内存字符串替换制造五类反证，必须全部被 `check()` 拒绝；正常态无 `--self-test` 返回 0。

- [ ] **Step 2: 运行失败守护**

Run: `python3 doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py`
Expected: 非零退出，提示三份 YAML 缺失。

- [ ] **Step 3: 写三份配置真源**

按 Step 1 的字段契约创建三份 YAML。`control-rule-registry.yaml` 必须把既有 IC-1～IC-6 映射为 `PROC-IC-01`～`06`，新增五条映射为 `PROC-IC-07`～`11`，每条保留 `anchor`/`condition`/`humanClue`/`terminalStateEffect: none`。`metric-governance-registry.yaml` 的 owner 角色为采购域 TL / 财务域负责人 / 算法 owner / 供应链韧性负责人。`threshold-policy.yaml` 的五条历史示例值分别标注 50000、2000000、0.90、15、0.8，全部 `exampleOnly: true`。

- [ ] **Step 4: 运行正常态与反证**

Run: `python3 doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py && python3 doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py --self-test`
Expected: 两条命令均 exit=0；正常态输出 PASS，self-test 输出 5/5 反证命中。

- [ ] **Step 5: Commit**

```bash
git add doc/ai-product/procuraAI/config doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py
git commit -m "docs(procuraAI): 落地五项 owner 裁决配置真源与本地守护"
```

### Task 2: 正式裁决台账与附件更新

**Files:**
- Modify: `doc/ai-product/procuraAI/decisions/DECISION-REGISTER.md:66,69` 并追加 D-25～D-27
- Modify: `doc/ai-product/procuraAI/D19-D24-Owner裁决材料化汇总附件.md`
- Modify: `doc/ai-product/procuraAI/decisions/business-identity-mounting-adr-draft.md:1-12,108-123`
- Modify: `doc/ai-product/procuraAI/D24内控体检候选规则扩展附件-业财解耦与职责分离.md:1-10,49-63`
- Modify: `doc/ai-product/procuraAI/指标字典治理规则附件-口径Owner与字典真源.md:1-10,38-60,74-80`

**Interfaces:**
- Consumes: Task 1 三份 YAML 的字段值。
- Produces: 守护脚本 Step 1 第 5 条检查通过的 Markdown 状态。

- [ ] **Step 1: 更新汇总附件**

把 §1～§5 的状态从 `Draft / 待 owner 批准` 改为 `Accepted + 外部依赖` 或 `Landed`；owner 改为对应角色 + “本轮用户授权”；推荐裁决改为正式裁决；会签栏写“实名待补签”；每项新增“落地证据”指向对应 YAML 字段。§6 改为“本附件已正式裁决，但外部依赖仍闭合中”。

- [ ] **Step 2: 更新 DECISION-REGISTER**

D-21/D-24 状态改 `Accepted + 外部依赖`；追加 D-25/D-26/D-27 三行，状态分别 `Accepted + 外部依赖`、`Landed`、`Accepted + 外部依赖`；owner 一律角色 + 本轮授权；验收判据引用 YAML 路径与脚本名。不回写 CHANGELOG 历史轮次。

- [ ] **Step 3: 更新三份专题附件**

ADR §7 勾选方案①，填理由与“用户 2026-11-29 授权裁决”，实名会签栏保留待补签；D-24 附件加 `PROC-IC-07`～`11` 映射表；指标附件 §4 owner 填角色、baseline 统一 `NOT_DETERMINABLE`，§5 加 4 周 Shadow 规则。所有新增/修改文件的 frontmatter 按 Global Constraints 补合法值。

- [ ] **Step 4: 运行守护**

Run: `python3 doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py`
Expected: exit=0，全部检查 PASS。

- [ ] **Step 5: Commit**

```bash
git add doc/ai-product/procuraAI/decisions doc/ai-product/procuraAI/D19-D24-Owner裁决材料化汇总附件.md doc/ai-product/procuraAI/D24内控体检候选规则扩展附件-业财解耦与职责分离.md doc/ai-product/procuraAI/指标字典治理规则附件-口径Owner与字典真源.md
git commit -m "docs(procuraAI): 五项 owner 裁决正式签署并同步台账"
```

### Task 3: 原报告原地更新

**Files:**
- Modify: `/Users/renhui.trh/梅山工作/采购产品方案提炼与procuraAI完善建议-2026-11-28.md`（仓库外）

**Interfaces:**
- Consumes: Task 1/2 产物。
- Produces: 报告 frontmatter 与 §7/§9 反映“已裁决并落地，实名/实测外部依赖待闭合”。

- [ ] **Step 1: 更新 frontmatter 与 §7/§9**

把 `landing_status` 改为“五项 owner 裁决已正式落地（角色 owner + 用户授权；实名会签/基线实测/ER 库对齐仍为外部依赖）”。§7 删除“留给 owner”中的空白表述，改为“已裁决，外部依赖见 §9”。§9 表格每行追加落地证据 YAML 路径，并把“仍待 owner”改为“仍待外部依赖闭合”。

- [ ] **Step 2: 人工核验原报告**

Run: `grep -n 'landing_status\|仍待 owner\|外部依赖' /Users/renhui.trh/梅山工作/采购产品方案提炼与procuraAI完善建议-2026-11-28.md`
Expected: 无“仍待 owner”旧表述，五项外部依赖均可定位。

### Task 4: 全量验证与交付

**Files:**
- No source changes; verification and delivery only.

**Interfaces:**
- Consumes: Task 1–3 产物。

- [ ] **Step 1: 三套验证**

```bash
python3 doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py
python3 doc/ai-product/procuraAI/scripts/check_owner_ruling_landing.py --self-test
python3 tools/check_procura_alignment.py
```

Expected: 前两条 exit=0；第三条 `=== 全部通过 (10/10) ===`、exit=0。

- [ ] **Step 2: 红线 diff 核验**

```bash
git diff --name-only HEAD -- tools/check_procura_alignment.py .github/workflows/ci.yml scripts/check.sh doc/ai-product/procuraAI/scripts/check-procura-ci.sh
```

Expected: 空输出。

- [ ] **Step 3: 提交、合并、推送**

按用户已授权的直接方式提交当前 dev 工作区改动，fetch 后确认无冲突再 push `origin/dev`；逐文件 `git cat-file -e origin/dev:<path>` 核对新增 YAML/脚本与修改台账。

- [ ] **Step 4: 写工作日志**

在 `.workbuddy/memory/2026-11-29.md` 追加本轮裁决落地摘要、SHA、验证结果与真实外部依赖。
