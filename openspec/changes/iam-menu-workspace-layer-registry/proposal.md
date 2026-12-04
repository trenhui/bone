## Why

`iam_menu` 只有 `id / name / parent_id / path / icon / order_no / permission / type` 八个业务字段，**没有任何归属维度**。于是「这条菜单属于哪个应用、属于 L0 内核还是 L2 业务、属于哪个岗位工作区」只能靠 `path` 前缀 + 权限码在代码里推断，同一个事实被推断了三遍：

- 后端 `MenuApplicationService` 只做租户 + 权限码过滤，不表达归属；
- 外壳 `App.tsx` 维护 `MICRO_APP_ROUTE_PREFIXES` 白名单，**前缀漏登记就整组静默丢弃**（注释里已记录踩过）；
- 外壳 `claimMenuGroups.ts` 硬编码 19 条 `hash → 四空间` 映射；
- 外壳 `AppLauncher.tsx` 硬编码 13 个磁贴。

设计文档《BONE 平台外壳与 SaaS 应用 UI 衔接设计》已把 112 项菜单分成 L0/L1/L2/L3 四层（21/37/42/12）、归到 13 个归属域，并明确「建议给菜单节点补 app_id / layer / intent_object / intent_action / workspace 五个字段」。但这条建议一直停在「待拍板 #7」，**分类只写在文档里，不落库就永远无法门禁化**。

后果是可验证的：新增一个应用或一条菜单，需要同时改菜单种子、前端前缀白名单、九宫格常量、可能还有理赔分组表；漏改任何一处，表现为「接口有数据、侧边栏没有」这种无声故障，而不是报错。

本次把归属变成**数据事实**，并删掉三处各自维护的推断代码。

## What Changes

### 1. `iam_menu` 补五个归属列（唯一口径）

| 列 | 类型 | 语义 | 空值规则 |
|---|---|---|---|
| `app_id` | varchar(64) | 归属域（谁建设 / 谁发布），取值与 `REAL_APPS` 的 13 个 id 对齐 | 目录与菜单必填 |
| `layer` | varchar(4) | L0 平台内核 / L1 平台能力 / L2 业务应用 / L3 应用私有 | 全部节点必填 |
| `workspace` | varchar(64) | 岗位工作区（SAP Fiori 的 Space），一个 Space 可聚合多个应用的功能 | 目录与菜单必填，按钮可空 |
| `intent_object` | varchar(64) | 语义对象（Claim / Order / Supplier / User …），C2 Intent 契约的解析键 | 可空，空则退回 path 导航 |
| `intent_action` | varchar(32) | 语义动作（display / list / create / approve …） | 与 object 同空同填 |

**方案两处口径冲突的处理**：3.2 节写「补四列」却列了 `app_id / intent_object / intent_action / workspace / personalizable` 五个名字，五之三节写「补 app_id / layer / intent_object / intent_action / workspace 五个字段」。本设计取并集后**收敛为 5 个物理列**，`personalizable` 不入库——它由 `layer` 推导（L0/L1 是管理员基线，不可隐藏不可删；L2/L3 可个性化）。同一语义不设两处配置源，避免「改了 A 处、B 处不生效」这类已多次出现的故障。

### 2. 分类真源固化并回填

把 112 项分类从 Demo 的 JS 常量提取为仓库内数据文件 `scripts/menu/menu-classification.json`，与真实库对齐后由迁移回填。对齐过程发现的**真实错配**（必须修正，否则这些菜单拿不到归属）：

- 4 条 commerce：清单写语义 path（`/commerce#/listings`），库里是 `/commerce#/channel-products`（同类：`inventory→inventories`、`buyer-mappings→channel-buyers`、`broadcasts→broadcast-tasks`）；
- 2 条费用报销：清单写实体编码（`expense_reimbursement`），库里是元数据运行时 path（`/metadata#/entities/<snowflake>/data`）；
- 3 条清单之后新增的菜单（采购流程指引 / 目录自助采购 / 采购订单）需补登归属。

回填覆盖全部 10 个租户（租户 0 与 1001 各 171 条同构，8 个业务租户各 15–16 条），并保证**库内 `type ∈ (0,1)` 的每一条都有 `app_id + layer + workspace`**，未归属条数为 0 才允许迁移结束。

### 3. 管理员基线 API

- `GET /api/v1/iam/menus/classification`：分类台账（按 layer / workspace / app 汇总 + 未分类缺口清单），需 `iam:menus:read`；
- `PUT /api/v1/iam/menus/{id}/classification`：管理员维护单条归属（五个字段），需 `iam:menus:write`；
- `GET /api/v1/iam/menus/current`：响应补 `appId / layer / workspace / intentObject / intentAction / personalizable`，**只加字段不改结构**，旧前端不受影响。

不做用户偏好表：用户置顶 / 最近仍是前端本地能力（已上线），本次只让后端下发 `personalizable` 决定是否允许个性化。

### 4. 前端改由后端驱动，删三处硬编码

- 删 `MICRO_APP_ROUTE_PREFIXES` 与 `isKnownMenuPath` 的**丢弃语义**：可见性已由后端按权限过滤，前端再按白名单丢一次是「漏登记就静默消失」的根因；
- 删 `claimMenuGroups.ts` 的 19 条 hash 映射，侧栏分组改读 `workspace`；
- `AppLauncher` 的应用清单与层级标识改读后端分类台账，只保留「Agent 协作台」这一条平台内置项。

### 5. 清理

- 迁移中断言并打印：孤儿节点、同租户重复 path、未归属节点（存量实测孤儿 0、重复 0，作为回归基线而非清理对象）；
- 删除因归属落库而失效的注释与兜底分支（`isKnownMenuPath` 的三处调用点、`claimMenuGroups` 的 `UNGROUPED` 兜底仅保留 workspace 缺失时的降级）。

## Capabilities

### New Capabilities

- `iam/menu-classification`：菜单归属契约（五列语义、必填规则、完整性与降级规则、管理员台账 API）。

### Modified Capabilities

无。`GET /menus/current` 只新增响应字段，既有字段、过滤顺序与权限码不变。

## Impact

- **数据库**：`iam_menu` 加 5 列 + 2 个索引；新增迁移 `0185`（含回填与自校验），同步 `migration-manifest.json`。
- **后端**：`Menu` 聚合 + `CreateMenuCommand` / `UpdateMenuCommand` + `MenuApplicationService` + `MenuController` + `MenuNode` / `MenuDTO` / `MenuTreeDTO` + `MenuWebConverter` + 新增 `MenuClassificationDTO`、批量分类查询。
- **前端**：`bone-shell` 的 `App.tsx`（菜单构建与过滤）、`utils/claimMenuGroups.ts`（删除）、`utils/menuItems.tsx`、`components/SideNav.tsx`、`components/AppLauncher.tsx`。
- **数据**：10 个租户、465 条菜单回填；`type=2` 按钮补 `app_id + layer`（不要求 workspace）。
- **风险**：迁移不可逆（加列可回滚，回填值不可自动还原，故迁移内先备份 `bak_iam_menu_0185`）；`workspace` 取值目前由 `app_id` 推导，若某 Space 需跨应用聚合，由管理员经 API 覆盖，不在迁移里硬编码例外。
- **不在本次范围**：`iam_app_ui_manifest`（L1 应用注册表）、`intent` 路由解析运行时、用户偏好落库、Agent 工具注册表。它们依赖本次的归属数据，但不阻塞本次交付。
