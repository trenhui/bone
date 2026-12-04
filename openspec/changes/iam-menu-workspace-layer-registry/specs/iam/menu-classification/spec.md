# iam/menu-classification Specification

## Purpose

把「一条菜单属于哪个应用、哪一层、哪个岗位工作区」从代码推断变成 `iam_menu` 上的数据事实，使平台能对归属做门禁、让前端只渲染不再各自维护映射，同时保证既有可见性、顺序与权限边界完全不变。

## Requirements

### Requirement: 归属五列语义唯一且必填

`iam_menu` SHALL 提供 `app_id`、`layer`、`workspace`、`intent_object`、`intent_action` 五个归属列。`app_id` 取值 SHALL 与平台归属域对齐（iam / system / metadata / masterdata / integration / extension / generator / ai / claim / procure / commerce / expense / infra）；`layer` SHALL 取自 `L0`、`L1`、`L2`、`L3` 四值；`workspace` 为岗位工作区名称。

节点类型与必填规则：

- `type=0`（目录）与 `type=1`（菜单）：`app_id`、`layer`、`workspace` MUST NOT 为空；
- `type=2`（按钮）：`app_id`、`layer` MUST NOT 为空，`workspace` 允许为空（按钮不是导航项）；
- `intent_object` 与 `intent_action` MUST 同为空或同非空；非空时 `intent_object` 为语义对象名，`intent_action` 为动作名。

#### Scenario: 新建菜单时漏填归属
- **WHEN** 管理员通过 `POST /api/v1/iam/menus` 创建 `type=1` 的菜单但未提供 `app_id`、`layer` 或 `workspace`
- **THEN** 请求被拒绝并返回字段级校验错误，不得落库为未归属节点

#### Scenario: 目录节点允许不填 intent
- **WHEN** 创建 `type=0` 的目录并只提供 `app_id`、`layer`、`workspace`
- **THEN** 创建成功，`intent_object` 与 `intent_action` 均为空

### Requirement: 分类完整性可门禁

系统 SHALL 保证在迁移完成后，库内 `deleted=0` 且 `type ∈ (0,1)` 的每一条菜单都具备 `app_id`、`layer`、`workspace`；未归属条数 MUST 为 0。迁移 SHALL 先备份受影响行到 `bak_iam_menu_0185`，并在回填后执行自校验：未归属条数不为 0 时以明确错误中止，不得静默通过。

#### Scenario: 回填后仍有未归属节点
- **WHEN** 迁移回填执行完毕且自校验发现 `type ∈ (0,1)` 中存在 `app_id IS NULL OR layer IS NULL OR workspace IS NULL`
- **THEN** 迁移以错误中止并打印这些节点的 id / path / name，供人工归类后重跑，不得把未归属数据留在库中

#### Scenario: 分类台账查询
- **WHEN** 管理员请求 `GET /api/v1/iam/menus/classification`
- **THEN** 返回按 `layer`、`workspace`、`appId` 的汇总计数，以及未归属节点清单（正常状态下为空）

### Requirement: 个人化能力由 layer 推导，不设第二配置源

系统 SHALL 由 `layer` 推导菜单的 `personalizable`：`L0` 与 `L1` 属管理员基线，用户不可隐藏或删除，只可置顶；`L2` 与 `L3` 允许用户个性化。系统 MUST NOT 为「是否可个性化」再增加独立存储列或独立配置表。

#### Scenario: 内核菜单不允许隐藏
- **WHEN** 前端读取一条 `layer=L0` 的菜单
- **THEN** `current` 响应中该节点的 `personalizable` 为 `false`，侧栏不提供隐藏入口

#### Scenario: 业务菜单允许个性化
- **WHEN** 前端读取一条 `layer=L2` 的菜单
- **THEN** `personalizable` 为 `true`，用户可置顶或隐藏，且该偏好不影响其他用户

### Requirement: 既有可见性、顺序与权限边界不变

归属回填 SHALL NOT 改变任何菜单的名称、`parent_id`、`path`、`icon`、`order_no`、`permission` 与 `deleted`；`GET /api/v1/iam/menus/current` 的过滤顺序（租户 → 权限码 → 建树 → 逐层排序）MUST 保持不变，只新增响应字段。

#### Scenario: 回填前后菜单树逐项相同
- **WHEN** 对比迁移前后同一租户同一用户的 `current` 响应
- **THEN** 节点集合、父子关系、同级顺序与名称逐项一致，差异仅为新增的归属字段

#### Scenario: 无权限的用户仍看不到对应菜单
- **WHEN** 一个缺少 `claim:claims:read` 的用户登录
- **THEN** 理赔菜单仍不下发，归属字段的存在不构成越权面

### Requirement: 前端按归属渲染，未知归属降级而不丢项

外壳 SHALL 按 `workspace` 分组渲染侧栏，按 `layer` 显示层级标识，按 `appId` 组织应用启动器，并 MUST NOT 再用硬编码的路径前缀白名单丢弃菜单节点。`workspace` 为空的节点 SHALL 归入显式的「未分组」区并保持可点击，不得消失。

#### Scenario: 后端下发一条前端未登记过的新应用菜单
- **WHEN** 菜单的 `appId` 是前端代码里从未出现过的值
- **THEN** 该菜单仍出现在对应 `workspace` 分组下且可点击，不因前端未登记而消失

#### Scenario: 归属字段缺失的降级
- **WHEN** 某条菜单的 `workspace` 为空（历史数据或迁移窗口内）
- **THEN** 该菜单出现在「未分组」区，名称与跳转目标不变

### Requirement: 管理员可维护单条归属且受权限约束

系统 SHALL 提供 `PUT /api/v1/iam/menus/{id}/classification`，仅 `iam:menus:write` 可调用，用于更新五个归属字段；更新 SHALL 复用既有菜单聚合的租户归属解析，非平台租户管理员不得修改其他租户的菜单。

#### Scenario: 非管理员修改归属
- **WHEN** 缺少 `iam:menus:write` 的用户调用归属更新接口
- **THEN** 返回 403，菜单归属不变

#### Scenario: 归属校验拒绝非法层级
- **WHEN** 管理员提交 `layer=LX`
- **THEN** 返回字段级校验错误，数据库既有值不变
