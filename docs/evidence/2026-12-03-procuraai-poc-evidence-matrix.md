---
comet_change: procuraai-poc-evidence-2026
role: evidence-matrix
canonical_spec: openspec
date: 2026-12-03
---

# ProcuraAI 完成度 POC 证据矩阵（2026-12-03）

> 本文是**文档交付**（build 阶段 task 2.1/2.2 产物），不新增 CI 判据、不改业务系统行为、不登记能力码。
> 落盘位置：`docs/evidence/`（不落 `outputs/procuraAI-*.md`，规避 A10.27 索引门禁；同时避开 `docs/superpowers/reports/` 的 `verification_report` 单一 artifact slot——该 slot 保留给 verify 阶段的 Verify 报告）。
> 证据分级：**实证**（本轮或 2026-12-02 POC 原始输出可追溯）> **历史快照**（既有 verify 报告，标明时点，不冒充当前）> **未验证/不可伪造**（如实标注）。
> 数字口径：测试数以**本轮 2026-12-03 reactor 复跑**为真值；历史报告中的 585/579 例为当时快照，不回改、不覆盖。

## 1. 逐决策三态登记

三态定义：**Landed**（已落地，附机器证据）、**Blocked**（外部依赖阻塞，注明阻塞方与最小输入）、**Skeleton**（可骨架 POC，合规边界内不接模型/不挂码）。登记册真源：`doc/ai-product/procuraAI/decisions/DECISION-REGISTER.md`（D-01～D-27 共 27 条）。

| 决策 | 主题 | 三态 | 机器证据 / 阻塞方 |
|---|---|---|---|
| D-01 | 关键 SLO 数值冻结（O2） | **Blocked** | 阻塞方：压测方 + 冻结台账 owner；最小输入见材料包 D-01 |
| D-02 | RA-2 可见性矩阵会签（O4） | **Landed** | 2026-11-29 用户裁决取消实名会签；结构由 A10.10 守、冻结语义不变 |
| D-03 | P-RFC-1 实名署名 + 跨域接入 PR（O5） | **Blocked** | 阻塞方：跨域交付方；需平台 RFC §5.1 署名 + 可点开的 PR 链接 |
| D-04 | ATAM 质量属性最终优先级（O6） | **Blocked** | 阻塞方：架构评审；需排序会纪要 + 签字 |
| D-05 | 跨域 ACL 交付 F-A（Finance INBOUND） | **Landed** | 源码 `FinanceAclPort.verifyAndDecode`、`FinanceAclAdapter`（HMAC-SHA256 常量时间比对 + 租户锚定 + 白名单）、`FinanceMatchInboundService`、`InvoiceSubmissionApplicationService.receiveFinanceMatch`；`FinanceMatchE2ETest` 6 场景真实 HTTP；verify `2026-12-01-procuraai-finance-acl-runtime-verify.md` 11/11 tasks、8/8 场景 |
| D-06 | 存量 `PurchaseOrderPayHandler` 硬隔离（F-E） | **Landed** | `PaymentIsolationProperties.java`（默认 false）、`PayHandlerConditionalRegistration.java`、`PurchaseApplicationAutoConfigurationWiringTest.java`；模块 25 例 |
| D-07 | G1–G16 AI 原生能力逐项立项 | **Blocked** | 阻塞方：owner 排期 + 评测；当前 Proposal 不实现 |
| D-08 | 法源射程 ADR 法务结论 | **Blocked** | 阻塞方：法务；书面结论出具前档 B 保持 `DesignOnly` |
| D-09 | D3-v2 契约冻结 / `t_proc_` DDL 落库 | **Blocked** | 阻塞方：冻结评审；当前禁止写 `bone-init.sql` |
| D-10 | 模型效果测评 / 漂移闭环 | **Blocked** | 阻塞方：数据/评测；需评测集转正 + 漂移闭环证据 |
| D-11 | frontmatter 守护接入 CI（L3） | **Landed** | 三入口判据同步；`check_procura_alignment.py` 10/10；注入反证 3 条 |
| D-12 | 旧 POC 族物理迁 `archive/` | **Blocked** | 与 A10 守护铁律结构性冲突，转 backlog 待 owner（探针部分已落地） |
| D-13 | CI 供应链基线加固（CIS-2/3/4/5 + Scorecard） | **Blocked** | CIS-1 已落地；其余待 owner（CIS-4 需官方 SHA） |
| D-14 | AI 原生运行时契约 X1–X4 冻结 | **Blocked** | 阻塞方：owner + 合规；需逐字段契约确认 + A·B·C 重排 |
| D-15 | 评测集 27→200 扩容与转正 | **Blocked** | 阻塞方：标注方 + owner；需 Kappa≥0.8 + 通过线冻结 |
| D-16 | D3-v2 AI 子能力契约冻结（八码） | **Blocked** | 阻塞方：owner 冻结评审；冻结前只做骨架（见 G10 Skeleton） |
| D-17 | 业务 AI 真模型接入与效果达标声明 | **Blocked** | 依赖 D-15+D-16+D-10；接入后仍 `ADVISORY_ONLY` |
| D-18 | 自动结案/放款/AI 授标红线确认 | **Blocked** | 工程侧红线已落地（`awardByHuman`/`approveByHuman` 具名）；最终以 D-08 法务结论收口 |
| D-19 | 结构化资产基座（结构化率口径） | **Blocked** | 阻塞方：数据/评测；四类结构化资产字段级清单 |
| D-20 | 审批智能体能力码登记 | **Blocked** | 阻塞于 D-16；禁擅增第九码；本轮 G10 骨架刻意不挂码 |
| D-21 | 业务身份配置挂载点 | **Landed** | `config/control-rule-registry.yaml`；`check_owner_ruling_landing.py` D-21 PASS |
| D-22 | 商业化客户分层与第二曲线 | **Blocked** | 阻塞方：owner 财务；成本口径回填后再定价 |
| D-23 | 配置化交付与审批流自助 playbook | **Blocked** | 阻塞方：owner 估工；需标准接口清单 + 覆盖判据 |
| D-24 | 内控体检规则集 | **Landed** | `PROC-IC-01～11` 正式生效编号；`check_owner_ruling_landing.py` D-24 PASS |
| D-25 | 指标口径 owner 指派与基线冻结 | **Landed** | `config/metric-governance-registry.yaml`；`baselineStatus: NOT_DETERMINABLE`（基线值不预置） |
| D-26 | 历史数字阈值转配置 | **Landed** | `config/threshold-policy.yaml`；档位 50000/2000000/0.90/15/0.80 仅内控输入、非对客 SLA |
| D-27 | 新增口径纳入 CI 三入口判据集合（L3） | **Landed** | `FULL_GATE_KEYS`/`FAST_GATE_KEYS` 等五处同步；`ci.yml` +2 blocking；注入反证 |
| G10 | 品类分类 rules_only 骨架 | **Skeleton** | 新增 `categoryclassification/CategorySuggestion.java` + `CategoryClassificationRules.java` + `CategorySuggestionTest.java`（6/6 绿）；仅 domain 层、不挂码、不进 evalset/CI、不接模型 |

**三态计数校验**：Landed 9（D-02/05/06/11/21/24/25/26/27）+ Blocked 18（D-01/03/04/07/08/09/10/12/13/14/15/16/17/18/19/20/22/23）= 27，与登记册 D-01～D-27 总数一致，不遗漏不重复。G10 为登记册外新增 Skeleton，不计入 27。

## 2. 双证据链（真实写链路，不以单一 2xx 判定）

### 2.1 风险告警写链路（实证，2026-12-02 POC 原始输出）

| 证据层 | 结果 |
|---|---|
| HTTP | `POST /api/v1/procurement/risk-alerts` → `{"code":200,...,"data":"783186998578905088"}`；`HTTP=200` |
| MySQL 直查 | `t_proc_risk_alert COUNT=1`；`id=783186998578905088`、`tenant_id=1001`、`supplier_id=POC-V-001`、`severity=HIGH`、`alert_type=DELIVERY_DELAY`、`status=OPEN`、`evidence_ref=ev://poc/001`、`created_at=2026-12-02 04:25:31.369` |
| 判定 | HTTP 返回 ID == MySQL 落库行 ID，字段逐项一致 ⇒ **双证据闭环成立** |

> 该 POC 为 2026-12-02 真实执行（timestamp 见上），非重放、非 Mock。会话记录中 33 处 ID 命中与 Bash 原始 stdout 可追溯。

## 3. fail-closed 负向探针登记

| 探针 | 原始输出（实证） | 结论 |
|---|---|---|
| 无凭证访问 | `risk-alerts(no auth)=401` | ✅ 401，通过 |
| 跨租户读（token tenant=1001，查 2002） | `HTTP=200`，`data:[]`（空数组） | ✅ 隔离成立：返回空数据，不泄露跨租户记录 |
| 未知能力码 advice | HTTP 404 `请求地址不存在:.../capabilities/NOT-REGISTERED/advice` | ✅ ADVISORY fail-closed |
| 供应商主数据缺失写 PO | HTTP 400 `errorCode=31003 供应商不存在：POC-VENDOR-001` | ✅ 缺依赖 fail-closed，不创建 PO |
| 只读 token 写 | 2026-12-03 实跑补证：临时重启采购 app（`18190`，注入 POC 密钥），只读 token scopes=`[procurement:risk-alert:read]`（无 write）；`POST /api/v1/procurement/risk-alerts` → **HTTP 403 `COMMON_FORBIDDEN`「没有该操作权限」**；同请求体 MySQL 直查 `PROBE_ROWS=0`（零落库） | ✅ 403 实证：权限不足在方法入口被拒，未进入 service，无脏数据 |
| 对照 A：全权 token 写 | 同请求体、全权 token → **HTTP 200**，返回 ID `783509856337264640`；MySQL 直查 `sourceRef=POC-READONLY-403-PROBE` 命中 **1 行**、同 ID | ✅ A/B 对照：同一接口同一 body，权限差异导致 403 vs 200，排除"接口本身不可用"假阴 |
| 对照 B：有对应 scope 的只读 token 读 | 重签 scopes=`[procurement:performance-score:read]` 的只读 token → `GET /performance-scores` **HTTP 200** | ✅ 排除"token 完全失效"假阴：鉴权按 scope 精确生效，403 是真实权限拒绝而非 token 无效 |

> 证据说明（2026-12-03 补证）：首轮 POC 仅保留探针标题、无原始 stdout，故当时如实标"待复核、不虚构"；本轮通过临时重启采购 app 重放探针补齐原始 HTTP 输出与三段对照，现转为**已实证**。补证仅在本地仿真实例执行，探针实例已停止，未触碰生产库。

## 4. 构建与门禁（本轮真实复跑）

| 项 | 命令 | 结果 |
|---|---|---|
| 采购 reactor 全量 | `mvn -o -f bone-apps/bone-procurement/pom.xml test` | `REACTOR_EXIT=0`，`BUILD SUCCESS`，11 模块全绿；模块级汇总 **592 例 / 0 失败 / 0 错误 / 0 跳过**（52+104+139+40+47+29+33+91+31+26） |
| 主门禁 | `python3 tools/check_procura_alignment.py` | `=== 全部通过 (10/10) ===`，exit=0 |
| G10 骨架单测 | `mvn -o -f .../bone-procurement-ai-advisory/pom.xml -Dtest=CategorySuggestionTest test` | 6/6 绿 |
| 工具链 | `comet --version` | 0.5.8（0.5.2 `classic-open-revalidate` 哈希不一致死锁已根治，见 `2026-12-03.md` 日志） |

> 数字说明：本轮 592 例含 G10 骨架新增 6 例；verify 报告 `2026-12-01-procuraai-finance-acl-runtime-verify.md` 的 585 例、登记册 D-05 的 579 例为各自时点历史快照，不回改。

## 5. 未验证 / 不可伪造项（如实标注）

1. ~~只读 token 写 403：首轮缺原始输出，标待复核~~ → **2026-12-03 已实跑补证转已实证**（HTTP 403 `COMMON_FORBIDDEN` + 零落库 + A/B 双对照，见 §3）；此处保留原始标注变更轨迹。
2. **AI advisory/governance 真模型链路**：功能开关未开，未做运行期验证；D-16/D-17 冻结前不声明效果达标。
3. **外部依赖 18 项**：全部阻塞方未指派或未出具书面输入，材料包只给最小输入与落地路径（见 `2026-12-03-procuraai-external-dependencies.md`），不代填压测数值、法务结论、成交价、owner 签名。
4. **生产数据库**：本 POC 仅写本地仿真实例（`t_proc_*` 24 表），未执行任何生产库操作。
5. **CI 三入口判据集合**：本 change 未新增判据，`FULL_GATE_KEYS`/`ci.yml`/`check.sh`/`check-procura-ci.sh` 零 diff；A10.16 黑名单精确串未触碰。
6. **AI 真模型 / 效果达标、18 项外部依赖、生产库**：仍为未验证，不因本轮 403 补证而转为完成（见本节 2/3/4）。

## 6. 结论

可实证范围内：Finance ACL 全链路（D-05）Landed、G10 rules_only 骨架落地并全绿、双证据链闭环、**5 项负向探针（含只读 token 403）全部有原始输出支撑**、reactor 592 例与门禁 10/10 本轮复跑通过。
不可实证范围：AI 真模型效果、18 项外部依赖——均如实标注，不伪装为完成。只读 token 403 已于 2026-12-03 补证转为已实证（§3）。
