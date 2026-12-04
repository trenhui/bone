---
comet_change: iam-menu-workspace-layer-registry
role: technical-design
canonical_spec: openspec
---

# 菜单归属落库：五列契约、分类回填与前端去推断

## 1. 数据模型

### 1.1 五个物理列

```sql
ALTER TABLE iam_menu
  ADD COLUMN app_id        VARCHAR(64)  NULL COMMENT '归属域（iam/system/.../claim/procure/commerce/expense/ai/infra）' AFTER permission,
  ADD COLUMN layer         VARCHAR(4)   NULL COMMENT '归属层级 L0 平台内核 / L1 平台能力 / L2 业务应用 / L3 应用私有' AFTER app_id,
  ADD COLUMN workspace     VARCHAR(64)  NULL COMMENT '岗位工作区（SAP Fiori Space），一个 Space 可聚合多应用功能' AFTER layer,
  ADD COLUMN intent_object VARCHAR(64)  NULL COMMENT '语义导航对象（C2 Intent 契约解析键）' AFTER workspace,
  ADD COLUMN intent_action VARCHAR(32)  NULL COMMENT '语义导航动作' AFTER intent_object;
```

索引只加两个，且都带 `deleted`：

```sql
CREATE INDEX idx_iam_menu_ws   ON iam_menu (tenant_id, workspace, type, deleted);
CREATE INDEX idx_iam_menu_cls  ON iam_menu (tenant_id, layer, app_id, deleted);
```

`workspace` 建索引是因为它是侧栏分组的取数维度（每次登录都会按它分组）；`layer/app_id` 索引服务于分类台账聚合。**不建唯一索引**：同一 Space 下允许同名菜单（不同应用各有「工作台」），唯一性由 `path` 的既有门禁负责。

### 1.2 为什么是 5 列而不是 6 列

方案两处口径不一致：3.2 节写「补四列」但列了 5 个名字（含 `personalizable`），五之三节写「补五个字段」（含 `layer`、不含 `personalizable`）。

并集是 6 个概念。本次落 5 个物理列，`personalizable` 改为**由 `layer` 推导**：

```
personalizable = layer ∈ (L2, L3)
```

理由是同一语义不设两处配置源。本项目已经反复踩到「两处配置、只改一处、静默不生效」：错误码三处必齐、Workspace 与 app 归属表、`AppAntdProvider` 与 `BoneAppProvider` 并存。`personalizable` 若单独存列，它与 `layer` 必然出现「L0 却允许个性化」的矛盾组合，而没有任何机制能阻止它。改成推导后，这条不变量由类型系统外的单一规则保证，管理员改 `layer` 时行为同步变化。

如果将来真的出现「L0 但也允许用户收起」的例外，正确做法是给 `layer` 增加语义（如 `L0-optional`），而不是再加一列。

### 1.3 类型与空值规则

| 节点类型 | app_id | layer | workspace | intent_object/action |
|---|---|---|---|---|
| `0` 目录 | 必填 | 必填 | 必填 | 可空 |
| `1` 菜单 | 必填 | 必填 | 必填 | 可空（同空同填） |
| `2` 按钮 | 必填 | 必填 | **允许空** | 可空 |

按钮不要求 `workspace`：按钮是权限点，不进导航，给它编一个 Space 只会制造「看起来该显示却无处显示」的垃圾数据。

迁移不回填按钮的 `workspace`，但会回填 `app_id + layer`——因为按钮的归属（这个权限点属于哪个应用哪一层）是真实且有用的信息，且是「应用撤销授权后按钮级权限一并失效」这条链路的前提。

### 1.4 `app_id` 的语义：归属域，不是运行载体

`app_id` 表示**谁建设、谁发布、谁负责**，不是「页面由哪个微应用渲染」。两者会分叉，必须说清：

- 费用报销单的 path 是 `/metadata#/entities/<snowflake>/data`（元数据运行时渲染），但 `app_id=expense`；
- 采购订单的 path 是 `/metadata#/runtime?entity=purchase_order`，但 `app_id=procure`。

所以**前端不能用 `app_id` 推导路由**。路由目标仍由 `path` 决定（既有行为），`app_id` 只用于分组、台账与门禁。这条边界写进代码注释，避免后来者用 `app_id` 去 `switch` 微应用。

> 这也解释了为什么本次不实现「按 appId 动态装载微应用」：那需要 L1 `iam_app_ui_manifest` 提供 `routeBase`，本次不落该表，因此不做。

### 1.5 `workspace` 取值域

初值由 `app_id` 推导（迁移内映射表），与设计文档 APP_META 的 `space` 一致：

| app_id | workspace | layer |
|---|---|---|
| iam / system / infra | 平台治理 | L0 |
| metadata / masterdata | 数据治理 | L1 |
| integration / extension | 平台能力 | L1 |
| generator | 研发工具 | L1 |
| ai | AI 中台 | L1 |
| claim | 理赔运营 | L2 |
| procure | 采购运营 | L2 |
| commerce | 商务交易 | L2 |
| expense | 财务共享 | L2 |

`workspace` 独立成列的价值在**可以覆盖**：某天要按岗位（而非按应用）重组工作区，管理员改一列即可，不需要改代码。迁移里不做这类例外，保持「可推导、可覆盖」。

## 2. 分类真源与回填

### 2.1 真源固化

112 项分类目前只存在于 Demo 的 JS 常量（`outputs/*.html`，已 gitignore，不可作为迁移输入）。落到 `scripts/menu/menu-classification.json`：

```json
{
  "version": 1,
  "source": "BONE平台外壳与SaaS应用UI衔接设计 · 五之三 菜单功能分类",
  "workspaces": { "iam": "平台治理", "claim": "理赔运营" },
  "items": [
    { "name": "首页仪表盘", "path": "/", "permission": "sys:console:read",
      "layer": "L0", "appId": "iam", "workspace": "平台治理",
      "intentObject": "Console", "intentAction": "display", "hasMenu": true }
  ],
  "pathAliases": [
    { "classificationPath": "/commerce#/listings",
      "menuPath": "/commerce#/channel-products",
      "reason": "清单按语义命名，库内按渠道商品资源命名" }
  ]
}
```

`hasMenu=false` 用于两类：L3 隐藏路由（不进全局菜单）、仅后端能力（`/api/v1/file/files`、`/api/ai/v1/rag` 等 20 项）。它们保留在台账里（分类完整性需要解释「112 项里为什么只有 94 条菜单」），但不参与回填。

### 2.2 三层匹配

```
1) path 精确匹配                     → 85 条
2) pathAliases 显式别名              → 6 条（4 commerce + 2 expense）
3) 库内新增菜单（清单之后新增）       → 3 条，补登归属
   /procurement#/guide      流程指引   → procure / L2 / 采购运营
   /procurement#/catalog    目录自助采购 → procure / L2 / 采购运营
   /metadata#/runtime?entity=purchase_order 采购订单 → procure / L2 / 采购运营
```

匹配键用 `path` 而不是 `name`：名称会随文案调整漂移（「后督抽检」曾用名「抽检」），path 是与路由契约绑定的稳定键。目录节点（`path` 为空）用 `name + parent` 匹配，因为目录名就是分组语义本身。

**为什么用显式别名表而不是模糊匹配**：6 条错配是「清单写语义、库写资源」的命名差异，模糊匹配（前缀包含、编辑距离）会在将来把两条真实不同的菜单误配成一条，且错误无声。别名表是一次性人工确认的映射，带 `reason` 字段，错配可审计。

### 2.3 回填算法（迁移内）

```sql
-- 1) 别名先应用（把清单 path 换成真实 path）
UPDATE tmp_menu_cls c JOIN tmp_menu_alias a ON c.path = a.classification_path
   SET c.path = a.menu_path;

-- 2) 菜单/目录按 path 回填（同租户内 path 唯一，实测重复 0）
UPDATE iam_menu m JOIN tmp_menu_cls c ON c.path = m.path AND c.has_menu = 1
   SET m.app_id = c.app_id, m.layer = c.layer, m.workspace = c.workspace,
       m.intent_object = c.intent_object, m.intent_action = c.intent_action
 WHERE m.deleted = 0 AND m.tenant_id = @t AND m.type = 1 AND m.path IS NOT NULL;

-- 3) 目录按 name 回填（13 个目录 + 测试租户的 2 个目录）
UPDATE iam_menu m JOIN tmp_menu_dir d ON d.name = m.name
   SET m.app_id = d.app_id, m.layer = d.layer, m.workspace = d.workspace
 WHERE m.deleted = 0 AND m.tenant_id = @t AND m.type = 0;

-- 4) 按钮继承父菜单归属
UPDATE iam_menu b JOIN iam_menu p ON b.parent_id = p.id
   SET b.app_id = p.app_id, b.layer = p.layer
 WHERE b.deleted = 0 AND b.tenant_id = @t AND b.type = 2 AND b.app_id IS NULL;

-- 5) 顶层叶子（首页仪表盘，parent 为空）由 path 匹配已覆盖
```

租户循环用存储过程：`SELECT DISTINCT tenant_id FROM iam_menu WHERE deleted=0`，逐个执行 2–4 步。不用 `WHERE tenant_id IN (...)` 一次更新，是因为日志要能定位「哪个租户没回填完整」。

**自校验（必须放在迁移末尾）**：

```sql
SELECT COUNT(*) INTO @missing FROM iam_menu
 WHERE deleted = 0 AND type IN (0,1)
   AND (app_id IS NULL OR layer IS NULL OR workspace IS NULL);
-- @missing > 0 ⇒ SIGNAL SQLSTATE '45000'，消息里带 3 条样例 id/path
```

用存储过程 + `SIGNAL` 而不是 `PREPARE`（本项目已确认：`PREPARE` 不能执行 `SIGNAL`，报 1295 而非 1644）。`DECLARE` 必须放在 `BEGIN` 最前，`MESSAGE_TEXT ≤ 128` 字符。

### 2.4 备份与回滚

迁移开头 `CREATE TABLE bak_iam_menu_0185 AS SELECT * FROM iam_menu`。回滚脚本不随迁移提供（加列可 DROP，回填值可从备份还原），在迁移注释里写清回滚语句，交由发布流程执行。

## 3. 后端设计

### 3.1 聚合与写入

`Menu` 增加 5 个字段，`create` / `update` 签名扩展。校验放在**域内**（与既有 `requireReachablePath` 同层），理由一致：应用层可能有多入口（未来批量导入），域内是唯一收敛点。

```java
private static final Set<String> LAYERS = Set.of("L0", "L1", "L2", "L3");

private static void requireClassification(String appId, String layer, String workspace, Integer type) {
  if (isBlank(appId) || isBlank(layer)) {
    throw new DomainException("菜单必须归属应用与层级，当前 appId=" + appId + ", layer=" + layer);
  }
  if (!LAYERS.contains(layer)) {
    throw new DomainException("菜单层级只能是 L0/L1/L2/L3，当前值: " + layer);
  }
  // 按钮不要求 workspace：它不是导航项
  if (type != null && type != 2 && isBlank(workspace)) {
    throw new DomainException("目录与菜单必须归属工作区，当前 type=" + type);
  }
  if (isBlank(intentObject) != isBlank(intentAction)) {
    throw new DomainException("intent_object 与 intent_action 必须同为空或同非空");
  }
}
```

`personalizable` 不落库，在查询装配时推导：

```java
private static boolean personalizable(String layer) {
  return "L2".equals(layer) || "L3".equals(layer);
}
```

### 3.2 查询与 API

`MenuNode` 与 `MenuTreeDTO` 各加 6 个字段（5 列 + `personalizable`）。`current()` 的过滤与排序逻辑**一行不改**，只在 `toNode()` 装配时补字段。

新增两个端点：

| 端点 | 权限 | 语义 |
|---|---|---|
| `GET /api/v1/iam/menus/classification` | `iam:menus:read` | 分类台账：按 layer/workspace/app 汇总 + 未归属清单 |
| `PUT /api/v1/iam/menus/{id}/classification` | `iam:menus:write` | 维护单条归属五字段 |

台账响应：

```json
{
  "total": 171,
  "byLayer":   [{ "layer": "L0", "count": 42 }, { "layer": "L2", "count": 61 }],
  "byWorkspace":[{ "workspace": "理赔运营", "count": 35 }],
  "byApp":     [{ "appId": "claim", "count": 35 }],
  "unclassified": []
}
```

`unclassified` 恒为空是本次交付的验收点之一——它同时是运行期的门禁：任何时刻非空都说明有人绕过 API 写了脏数据。

### 3.3 错误码

复用既有 `IamErrorCodes` 的校验类错误（`COMMON_VALIDATION_FAILED` 语义），不新增错误码。理由：这是字段校验，走统一校验错误即可；新增错误码要三处齐（码表 / HTTP 映射 / 前端双语包），在「不新增对外语义」的前提下是净负担。

若确认需要独立码（便于前端高亮归属字段），再按台账三处补齐——本次不做。

## 4. 前端设计

### 4.1 删除清单（本设计最主要的"清理"）

| 位置 | 现状 | 处理 |
|---|---|---|
| `App.tsx: MICRO_APP_ROUTE_PREFIXES` | ~15 个前缀白名单 | 删除常量 |
| `App.tsx: isKnownMenuPath()` | 前缀未登记即 `return false` → 菜单被静默丢弃 | 删除函数与 3 处调用；可见性只认后端 |
| `utils/claimMenuGroups.ts`（123 行） | 19 条 `hash → 四空间` 硬编码 + 未分组兜底 | 删除文件；分组改读 `workspace` |
| `AppLauncher.tsx: LAUNCHER_APPS` | 13 个磁贴手写 | 改读后端 `classification` 的应用汇总；只保留「Agent 协作台」一条内置项 |

删除 `isKnownMenuPath` 的**取舍**：它原本是一道防线，防止后端下发前端渲染不了的路由。但它失败方式是「静默丢弃」——接口有数据、侧栏没有、不报错。这次改为「信任后端 + 未知路由落到 iframe/占位提示」，把无声变有声。真正的防线应该是菜单种子与前端路由的一致性门禁（已存在 `check-menu-route-consistency`），而不是运行期丢弃。

### 4.2 分组渲染

侧栏结构从「应用上下文 → 筛选 → 置顶 → 最近 → 菜单树」改为：

```
当前工作区（workspace 下拉或直接显示）
  ├─ 已置顶（用户本地偏好，不变）
  ├─ 最近访问（不变）
  └─ Menu：一级 = workspace 分组标题，二级 = 原目录，三级 = 菜单
```

这里有一个必须解决的冲突：**Ant Design Menu 只有两级（SubMenu + Item）**，而 `workspace → 目录 → 菜单` 是三级。

方案：`workspace` 用**分组标题（group）**而非 SubMenu，与设计文档「NN/g 隐藏导航实验：隐藏后使用率 48–50% → 27%」的结论一致——分组标题常驻可见，不用折叠。于是实际渲染仍是两级：`group(workspace) + SubMenu(目录) + Item(菜单)`，其中 group 不是可折叠层。

如果同一 `workspace` 下只有一个目录，省略目录层直接平铺（减少无意义嵌套）。

### 4.3 降级

- `workspace` 为空 → 归入「未分组」，保留可点；
- `layer` 为空（迁移窗口内）→ 按 L2 处理（可个性化），不阻断渲染；
- `appId` 未在前端出现过 → 不丢弃，正常渲染（这正是删除白名单的目的）。

### 4.4 个性化

`personalizable=false` 的节点不渲染图钉按钮，且即使本地偏好里存在也忽略。这条要在渲染与「应用偏好」两处都判，否则会出现「点了置顶但刷新后消失」的幽灵项。

## 5. 取舍汇总

| 决策 | 选择 | 放弃的方案 | 理由 |
|---|---|---|---|
| 列数 | 5 列 | 6 列（含 personalizable） | 同一语义两处配置必然漂移 |
| 归属语义 | 归属域 | 运行载体 | 费用报销由元数据渲染但归属 expense；运行载体由 path 决定 |
| 回填匹配 | path + 显式别名 | 名称匹配 / 模糊匹配 | 名称会漂，模糊会误配且无声 |
| 用户偏好 | 留在前端本地 | 新建 prefer 表 | 方案待拍板 #3 建议首期不做；已有本地实现可用 |
| 前端路由 | 仍按 path | 按 appId switch 微应用 | appId 是归属域，缺 routeBase 会错路由 |
| 未登记路由 | 渲染 + 占位提示 | 静默丢弃 | 无声故障比报错更难查 |

## 6. 验证

1. **迁移自校验**：未归属 `type ∈ (0,1)` 条数 = 0；备份表行数 = 迁移前 `iam_menu` 行数。
2. **树不变性**：迁移前后对同一租户导出 `(id, parent_id, name, path, order_no, permission, type)` 并 `diff`，必须为空。
3. **覆盖率**：`scripts/menu/` 校验脚本断言库内 94 条菜单 100% 映射；`112 - 94 = 18` 项逐条有 `hasMenu=false` 的理由。
4. **后端单测**：归属必填、layer 枚举、intent 同空同填、按钮 workspace 可空、`personalizable` 推导、台账聚合。
5. **前端单测**：workspace 分组、未分组降级、单目录省略、personalizable=false 不渲染图钉。
6. **真机**：菜单一致性探针 448 项不回归；侧栏按 workspace 分组断言；`/` 筛选与置顶不回归；窄屏抽屉不回归。
