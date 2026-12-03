# 智能理赔（synap-claim）全栈联调测试报告 · 2026-12-03

## 1. 目标与范围

用户要求：`http://localhost:3000/ 把智能理赔系统及依赖的前后端功能模块都启动并完成前后端功能的联调测试`。

范围：shell(3000) + 理赔微应用(3013) + 后端 8 服务（gateway 8888 → claim 8087 等）+ MySQL 仿真库；核心理赔流程 API E2E + 真实浏览器 UI 联调 + 前端门禁。

## 2. 启动状态（全部就绪）

| 层 | 服务 | 端口 | 状态 |
|---|---|---|---|
| 前端 | bone-shell | 3000 | UP，Vite 200 |
| 前端 | bone-claim-app（qiankun 子应用） | 3013 | UP，Vite 200 |
| 后端 | gateway | 8888 | UP，路由 `/api/v1/claims` → 401（需鉴权） |
| 后端 | synap-claim | 8087 | UP（本轮重建 jar + 重启） |
| 后端 | iam / blueprint / masterdata / generator / extension-studio / boot | 8081/8082/8084/8086/8088/9001 | UP |
| DB | MySQL bone 库 | 3306 | 可达，`t_claim_*` 39 表 |

> 联调期间所有变更均在本地仿真库 / 本地 node_modules / 重建 jar，**未改仓库源码、未碰生产库、工作区保持干净**。

## 3. 联调中发现并修复的 4 个 schema/部署缺口（按发现顺序）

全链 E2E 首跑 10/12 中止，逐层抓服务端堆栈定位（非猜测）：

| # | 现象 | 根因（堆栈实证） | 修复 |
|---|---|---|---|
| 1 | 报案 500 `BadSqlGrammarException` | 旧 jar（11-24 编译）SELECT `policy_type`，而 DB 无此列；且旧 jar 缺 12-02 新增类 | 用当前源码重建 `synap-claim-1.0.0.jar` 并重启 8087 |
| 2 | 报案 404 `t_claim_sign_batch doesn't exist` | 12-02 签收功能建表 migration 从未应用 | 应用 `0142/0144/0145/0146/0147/0148` 建三表并补列（幂等脚本） |
| 3 | 结算 500 `Unknown column payee_stakeholder_id / relation_to_insured` | 收款人快照、干系人扩展列缺失 | 应用 `0161_settle_order_payee_snapshot` / `0162_claim_stakeholder_profile` |
| 4 | 结算 404 `SC_CLAIM_QUOTA_NOT_FOUND` | 责任账维度漂移：案件责任 `LIAB-E2E-9001-0001` 无对应 `LIABILITY_CAP` 账户（账户仍挂旧 UUID `e2e-liab-9001`） | 本地仿真库补建账户（责任 UUID 对齐、初始额度 277574.08） |

> 修复后未再出现新的 schema 缺口；系统性对照代码 SQL 列与 DB schema 无遗漏（`m.<col>` 引用全匹配）。

## 4. 联调测试结果

### 4.1 API 全链 E2E（权威）

```
node scripts/e2e/claim-full-chain-e2e.mjs  →  E2E_RERUN4_EXIT=0
智能理赔全功能 E2E：通过 67 / 67
```

覆盖：报案→材料→理算→核赔→结算→支付→结案→额度，含 4 类负向探针（失效保单 422 / 被保人不匹配 403 / 未锁证据理算 / 同人复核）、多分支（小额直付 / 大额双人复核 / 拒赔申诉 / 挂起恢复 / 自动通过 / 抽检）、跨键检索投影、保单详情聚合、MySQL 第二证据源对账（案件状态 FINISHED、金额守恒、复核人落库、额度累计均通过）。

### 4.2 真实浏览器 UI 联调

```
claim-functional-probe.mjs（系统 Chrome）：登录 ✓ → 理赔申请页渲染 ✓ → 后续步骤探针过期（见 §5）
synap-claim-workbench-ui-smoke.mjs：原始口径 13/16 → 修正过期断言口径后 29/32 通过
```

通过的 29 项含：登录页渲染、真实登录（JWT 3 段）、工作台标题与正文渲染、工作台计数真实拉取后端、指标卡真实数字、跨键检索命中 `/api/v1/claims/search` 200 且 hits=10、检索结果按钮、点击结果跳转案件 360（URL 含 claimId）、案件 360 标题、18 位雪花 ID 逐字不截断、**AI 结论卡区域（展开折叠面板后可见）**、6 个作业 Tab 页内嵌（材料与 OCR / 理算归因 / 资金与结算 / 申诉复议 / 挂起恢复 / 后督质检）、Tab 切换写入 URL、浏览器前进后退恢复视图、深链 `tab=fund` 直达资金视图、无 5xx / 无 pageerror / 无网络失败。

> **正向验证（本轮补证）**：对 3 条历史失败断言以临时副本修正过期口径后重跑——跳转案件、AI 卡渲染、6 Tab 内嵌、深链分享**全部转绿**（13/16 → 29/32）；剩余 3 条经逐条实证确认为探针仍指向废弃契约（见 §5），非 UI bug。未改共享探针脚本（他人资产），仓库零改动。

### 4.3 前端门禁

| 项 | 结果 |
|---|---|
| `npm run typecheck --workspace=bone-claim-app` | 通过（exit 0） |
| `npm run test --workspace=bone-claim-app` | **423/423 通过**（56 文件全绿，exit 0） |

> 前端单测首跑 408/423（15 例 `resolveGradient is not a function`），经最小复现确认为 **jsdom 29 与顶层 `@asamuzakjp/css-color@3.2.0` 的依赖提升错配**（lockfile 要求顶层 5.1.11、3.2.0 应在 cssstyle 嵌套）；按 lockfile 意图定点还原后全绿。此修复仅动本地 node_modules，未改 lockfile（避免碰他人 in-flight 的 bone-procurement-app workspace）。

## 5. 诚实标注：UI 探针剩余 3 条失败为探针口径过期（非 UI bug）

**已转绿（本轮正向验证，修正过期口径后）**：

| 原失败断言 | 过期口径 | 修正后结果 |
|---|---|---|
| 点击结果跳转案件 360（URL 含 claimId） | 写死旧 hash 路由正则 `/claim#/case?claimId=`；规范为 `/sclaim/claim/*`（无 hash，不保留别名） | 改规范正则 → **✓**，URL `http://localhost:3000/sclaim/claim/case?claimId=783514818760933377&tab=overview` 含 claimId |
| 案件 360 渲染 AI 结论卡区域 | `AiSuggestionCard` 位于「AI 参与披露与口径说明」折叠面板内且 `defaultCollapsed`（合规设计），探针期望立即可见 | 先展开面板 → **✓** 卡片可见 |
| 6 Tab 页内作业 / 深链 `tab=fund` | `stillCase` 与 `page.goto` 仍用旧 hash 路由 | 改规范路由 → **✓** 6 Tab 内嵌 + 深链直达全绿 |

**仍失败（3 条，探针指向已废弃契约，UI 行为正确）**：

| 失败断言 | 实证结论 |
|---|---|
| AI 卡 fail-closed 明确呈现 | 抓卡内真实文本：`AI 能力未可用（规则降级）…这不代表风险已排除，也不等于「AI 未参与」`。这是**符合合规基线的 fail-closed 文案**（明确"不等于 AI 未参与"），比探针硬编码的旧文案 `当前不提供采纳/暂无可判定` 更准确；探针文案过期，非 UI bug。 |
| 旧作业路由 `/claim#/evidence` 带 claimId 直达不 404 | `bone-shell/src/App.tsx:63` 明确"规范：`/sclaim/{module}/{page}`；**不保留任何历史别名**"。探针测的是已废弃路由兼容，404 是**预期行为**。 |
| 从旧作业页回到 material 视图 | 依赖上一条（旧路由已 404），级联失败。 |

另：`claim-functional-probe.mjs` 期望被保人字段 placeholder `hash-abc`，但 `ClaimSubmitPage.test.tsx:83,151` 明确断言该 placeholder 为 null（去假名化改造已移除）——同为探针过期。以上均未改共享探针脚本（他人资产），以临时副本验证，仓库零改动。

## 6. 结论

- **智能理赔前后端联调测试已完成**：后端 8 服务 + 前端 2 进程全部启动；API 全链 67/67、真实浏览器工作台 29/32（剩余 3 条逐条实证为探针指向废弃契约，UI 行为符合规范）、前端 typecheck + 423/423 单测全绿。
- 联调暴露的 4 个 schema/部署缺口已逐一实证并修复，证据为原始 Java 堆栈 + MySQL 直查，非猜测。
- 本轮补证：对历史 3 条"探针口径过期"断言以临时副本修正口径后正向复验，跳转/AI 卡/6 Tab/深链全部转绿（13/16 → 29/32）；剩余 3 条逐条抓真实 DOM 文本与规范源码确认为废弃契约，非 UI bug。
- 未验证/边界：AI 真模型链路（开关未开）、生产库（未触碰）；未改共享探针脚本（他人资产）。
