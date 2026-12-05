# 平台外壳应用接入 CoE 清单（P3）

> 本文是「一个外壳、两级注册、三类契约、四层治理」落地后的**接入手册与现状声明**。
> 目标是让「新增一个 SaaS 应用」变成填清单 + 灌菜单种子，而不是手改 Shell 常量。
> 所有能力以 2026-12-05 工作树实测为准，未实现的明确标注，不用演示态冒充生产态。

## 1. 现状声明（先说没有的）

| 契约 | 状态 | 真源 |
|---|---|---|
| L1 应用 UI 注册清单 | **已落地** | `iam_app_ui_manifest` 表 + `GET /api/v1/apps/ui-manifest`（迁移 0187） |
| Shell 动态装载 | **已落地** | `App.tsx` 从清单生成 qiankun microApps；`appManifestApi.ts` 含 fail-safe 兜底 |
| L2 导航工作区注册 | **已落地** | `iam_menu` 五列（0185）+ 四段目录（0186）+ 管理 API |
| C1 装载契约 | **已落地** | 全平台唯一 `main.tsx` + `renderWithQiankun` 入口；`themeMode` 贯通 props / 事件总线 / Shell Services |
| C2 导航契约 Intent | **已落地（前端）** | `bone.navigate` → `intentResolver.ts`（fail-closed）；命令面板支持意图字段搜索 |
| C3 Shell Services | **已落地（前端）** | `shellServices.ts`：navigation/notify/identity/telemetry/preferences；事件命名空间 `bone:<appId>:*` |
| AI 工具调用 / MCP / A2A | **仓库零实现** | 全仓 Java 无 tool_calls / McpServer / AgentCard；`LlmRequest` 无 tools 字段。Agent 协作台是**交互原型**（演示数据），不是能力证明 |
| AG-UI 事件流 | **仅前端原型** | `pages/agent-studio/useAgentRun.ts` 本地状态机，未接后端事件源 |

结论：P3 的「首例 AI 经 HITL 完成跨应用动作且可回放」**当前不成立**，需先补后端工具调用能力（见 §4）。本清单不宣称已达成。

## 2. 新增一个应用的接入步骤（Shell 零改动）

1. **灌清单种子**（唯一装载真源）：在 `iam_app_ui_manifest` 插入一行，`app_id` 取归属域枚举，`entry`/`route_base`/`router` 与微应用实际构建一致；`intents_json` 声明 C2 意图与参数正则白名单。
   - 参考：迁移 `0187_app_ui_manifest.sql`，种子 id 用对应变更号段。
2. **灌菜单种子**：`iam_menu` 补节点，`app_id`/`layer`/`workspace`/`intent_object`/`intent_action` 必填（L2/L3），`path` 以 `/` 开头。可见性由 `permission` 权限码决定。
3. **建 bone_application 记录**（可选，仅业务应用需要）：`code` 与清单 `code` 对齐。
4. **新应用强制 BrowserRouter + basename**（P0 拍板，详见 §2.1）；存量 hash 应用过渡期保留 `router=hash`，禁止新增 hash 应用。
5. **接 BoneAppProvider**：入口不得自建 `AppAntdProvider`、不得硬编码 `zhCN`——CI `Provider & Token Gate` 会拦截。
6. **不手写 Shell 常量**：`App.tsx` 的 `microApps` / 路由前缀均已从清单派生，新增应用无需改 Shell。

### 2.1 新应用路由策略决策（2026-12-05）

| 决策项 | 结论 | 理由 |
|---|---|---|
| 路由模式 | 新增应用一律 `BrowserRouter + basename`；`basename` 必须等于清单 `route_base` | URL 可读、可分享、深链可审计；hash 路由会让 Shell 的 `activeRule` 与浏览器地址出现两套解析口径 |
| 存量应用 | `router=hash` 仅作为过渡态保留；改造时先补清单 intent，再切 BrowserRouter | 避免一次性迁移 9 个应用造成不可回归的大爆炸 |
| 唯一性 | `route_base` 全平台唯一；深链只能落在其子树，独立页需在清单/外壳显式登记 | 防止 qiankun `activeRule` 重叠导致「两个应用都命中」或「谁都不命中」 |
| 失败方式 | 路由不匹配时由微应用有声占位兜住，禁止前端按前缀白名单静默丢弃菜单 | 新增应用漏登记曾导致「接口有数据、侧栏没菜单、不报错」 |


## 3. 可见性双链（必须分清）

- **入口可见性**：清单的 `visible_tenants_json` / `visible_roles_json` + 菜单 `permission`（IAM 下发时过滤）。「看不到入口」≠「没有权限」。
- **执行权**：各业务接口的 `@PreAuthorize`。撤销授权后已打开页面再次请求必须 403，不能靠隐藏菜单代替撤销。
- 用户在 `/admin` 只看到平台域（4 个 workspace）；业务岗侧栏不出现平台入口。

## 4. AI 工具链接入契约（待实现的清单，非现状）

要让「首例 AI 经 HITL 跨应用动作可回放」成立，需按以下顺序补齐（依赖从前到后）：

1. **Tool Calling**：LLM 请求模型加 `tools` 字段（当前 `LlmRequest` 仅 8 字段），网关透传工具描述与调用结果。
2. **工具注册表**：后端真源，七要素 = 名称 / 描述 / JSON Schema / 权限级别 L1–L3 / HITL 策略 / 审计绑定 / 幂等键。Agent 协作台的工具表目前是前端常量，须替换为后端接口。
3. **写操作闸门**：prepare（预览状态 diff + 幂等键）→ approval.requested（HITL 暂停）→ commit。三模式 HITL/HOTL/Delegation 只改变「何时打断」，不改变「是否可打断」。
4. **AG-UI 事件流**：用 `@ag-ui/core` SDK 接后端事件源，事件带 runId / correlationId / source / summary；`useAgentRun.ts` 的状态机改为消费真实事件。
5. **trace 贯通**：以网关 `X-Trace-Id` 为唯一 correlationId，深链 / 通知 / Shell Services / AI 工具调用共享一条链。
6. **MCP Server / A2A**：暂缓；前者待工具注册表稳定，后者无跨 Agent 场景。

上述任一步未完成前，Agent 协作台的各种「审批通过 / 任务完成」只能作为交互演示，不得作为能力证据。

## 5. 验收判据（可复跑）

- 新增应用：只执行 §2 的 1–4 步，Shell `git diff` 为 0，应用出现在启动器并能装载。
- 无 `iam:apps:read` 的普通用户：能看到自己被授权的应用卡片；隐藏入口后直达 URL 仍由后端 403。
- 意图跳转：`bone.navigate` 的目标必须是菜单树中真实存在且已授权的叶子，非法参数 fail-closed。
- Provider 门禁：`node scripts/e2e/ui/provider-gate.mjs --check` 通过（已用失败夹具验证灵敏度）。
- 工作台：卡片随角色变化，仅含业务工作区，入口路径来自 IAM 菜单。
