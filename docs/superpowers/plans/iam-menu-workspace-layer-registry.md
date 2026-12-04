---
change: iam-menu-workspace-layer-registry
design-doc: openspec/changes/iam-menu-workspace-layer-registry/design.md
base-ref: c4396b259c0708906768717bf7e9231a5a816e92
---

<!-- comet-task-authority: openspec/changes/iam-menu-workspace-layer-registry/tasks.md -->

# Plan — 菜单归属落库：五列契约、分类回填与前端去推断

## 范围与约束

- 目标：`iam_menu` 获得 `app_id / layer / workspace / intent_object / intent_action` 五个归属列；112 项分类从文档变成数据；管理员有台账与单条维护入口；前端删掉三处各自维护的推断。
- 设计真源：`openspec/changes/iam-menu-workspace-layer-registry/design.md`（§1–§6）。
- 行为真源：`specs/iam/menu-classification/spec.md` 6 Requirement / 12 Scenario；tasks.md 9 个 tracked task。
- 红线：不改菜单名称 / 父子 / path / 排序 / 权限码；不改 `current` 的过滤顺序；不落 `iam_app_ui_manifest`；不做用户偏好表；生产库不执行。
- 工作区：`dev`，isolation=current，`build_mode=direct`、`tdd_mode=direct`、`review_mode=off`、`direct_override=true`。

## 任务映射

| 分组 | task id |
|---|---|
| T1 | `9da53ff5-dddc-45ab-9d1d-c6e8a02f0b4d` |
| T2 | `fa1b40fd-fb78-4d2a-a2fb-ec27c19e50a4` |
| T3 | `c7c7de4b-dbb0-4e23-b3f5-5691f6b472e0` |
| T4 | `94b16fd7-3803-46d2-9207-6c095204675f` |
| T5 | `738a7d52-8629-4b93-95b3-e85565f15c7a` |
| T6 | `395b58c9-1105-4e52-a511-7b4978ce2d70` |
| T7 | `9f54853a-a11d-42d2-9066-aea3242b00e4` |
| T8 | `a417c971-c812-474e-8656-ab3d39cbb90e` |
| T9 | `a9be678e-9056-40e4-aca6-01109f04f3e9` |

## 依赖顺序

```
T1 分类真源 + 覆盖率校验 ──┬─→ T2 迁移 0185（回填/自校验）
                          │        │
                          │        ├─→ T3 后端领域与写入
                          │        └─→ T4 后端查询与 API
                          │                     │
                          └─────────────────────┴─→ T5 前端删硬编码 ─→ T6 前端按归属渲染
                                                                          │
T7 单测（依赖 T3/T4/T6）───────────────────────────────────────────────────┤
T8 真机验证（依赖 T2 已执行 + T6）──────────────────────────────────────────┤
T9 收口（check.sh / 记忆 / 提交）───────────────────────────────────────────┘
```

- T1 必须先行：没有可复现的真源，迁移就是一次性手写 SQL，不可回归。
- T2 在 T3/T4 之前执行：后端改完但库里没有归属数据时，`current` 会下发空字段，前端无法区分「没配」与「配置失败」。
- T5/T6 可并行设计但必须串行落地：T5 删掉白名单后，T6 的分组必须先能接管，否则侧栏会空一屏。

## T1 分类真源与覆盖率校验

<!-- comet-task-ref:9da53ff5-dddc-45ab-9d1d-c6e8a02f0b4d -->

1. 新增 `scripts/menu/menu-classification.json`：112 项（layer / appId / workspace / path / permission / intent / hasMenu）+ 6 条 pathAliases + 3 条库内新增补登。
2. 新增 `scripts/menu/check-menu-classification.py`：连库（或读导出的菜单清单）断言
   - 库内 `deleted=0 AND type IN (0,1)` 每条都能映射到分类项；
   - 112 项中 `hasMenu=false` 的条目都有理由字段；
   - alias 的目标 path 真实存在。
3. 验证：脚本对当前库跑出「覆盖率 94/94」，并对 3 条未补登的菜单先红后绿（证明断言有效）。

## T2 迁移 0185

<!-- comet-task-ref:fa1b40fd-fb78-4d2a-a2fb-ec27c19e50a4 -->

1. `scripts/migration/0185_menu_classification_backfill.sql`：
   - `CREATE TABLE bak_iam_menu_0185 AS SELECT * FROM iam_menu;`
   - `ALTER TABLE` 加 5 列 + 2 索引（幂等：先判 `information_schema` 有无该列）
   - 临时表 `tmp_menu_cls_0185` / `tmp_menu_dir_0185` / `tmp_menu_alias_0185` 内联分类数据
   - 存储过程按 `SELECT DISTINCT tenant_id` 循环：别名 → 菜单按 path → 目录按 name → 按钮继承父级
   - 自校验：`type IN (0,1)` 未归属数 > 0 时 `SIGNAL SQLSTATE '45000'`，消息带样例
   - 尾部打印各层计数，便于人工核对
2. `migration-manifest.json` 追加 `order=185`（末尾），`executableCount` 185。
3. 执行：`mysql -S /tmp/mysql.sock -uroot -pmysql123 bone < 0185...`，断言 journal 写入、未归属=0、`bak` 行数=迁移前。
4. 变更前后菜单树导出 `diff`（id/parent/name/path/order/permission/type），必须为空。

## T3 后端领域与写入

<!-- comet-task-ref:c7c7de4b-dbb0-4e23-b3f5-5691f6b472e0 -->

1. `Menu.java`：加 5 字段；`create` / `update` 扩参；新增 `requireClassification(...)` 与 `LAYERS` 常量；`intent` 同空同填校验。
2. `CreateMenuCommand` / `UpdateMenuCommand` / `CreateMenuReq` / `UpdateMenuReq` / `MenuWebConverter` 同步扩字段。
3. `MenuApplicationService.create/update` 透传新字段。
4. 验证：`MenuTest` 补 4 条（缺 appId、非法 layer、intent 单边、按钮可空 workspace）。

## T4 后端查询与 API

<!-- comet-task-ref:94b16fd7-3803-46d2-9207-6c095204675f -->

1. `MenuNode` / `MenuDTO` / `MenuTreeDTO` 各加 6 字段（含 `personalizable`）。
2. `toNode` / `toTreeDto` 装配新字段，`personalizable` 由 `layer` 推导。
3. 新增 `MenuClassificationDTO`（total / byLayer / byWorkspace / byApp / unclassified）。
4. `MenuController` 加两个端点：`GET /menus/classification`（`iam:menus:read`）、`PUT /menus/{id}/classification`（`iam:menus:write`）。
5. `MenuApplicationService` 加 `classification(...)` 与 `updateClassification(...)`；后者复用 `resolveTenantId`。
6. 验证：新增 `MenuClassificationServiceTest`（聚合正确、未归属能列出、跨租户被拒）。

## T5 前端删除硬编码

<!-- comet-task-ref:738a7d52-8629-4b93-95b3-e85565f15c7a -->

1. `App.tsx`：删 `MICRO_APP_ROUTE_PREFIXES` 与 `isKnownMenuPath`，移除 3 处调用；`buildMenuFromNodes` 不再丢弃未登记 path。
2. 删 `utils/claimMenuGroups.ts` 与其测试（若有），调用方改读 `workspace`。
3. `AppLauncher.tsx`：删 `LAUNCHER_APPS` 常量，改由 props 传入后端分类台账；保留「Agent 协作台」内置项。
4. `ShellMenuItem` 加 `appId / layer / workspace / intentObject / intentAction / personalizable`。
5. 验证：`typecheck` + `lint`；grep 确认三处常量零残留。

## T6 前端按归属渲染

<!-- comet-task-ref:395b58c9-1105-4e52-a511-7b4978ce2d70 -->

1. `menuItems.tsx`：按 `workspace` 生成 group，保留目录 SubMenu；单目录 workspace 省略目录层。
2. `SideNav.tsx`：分组标题渲染、`layer` 徽标、未分组降级、`personalizable=false` 不渲染图钉。
3. `App.tsx` 菜单加载：把后端字段透传到 `ShellMenuItem`；启动器数据由 `classification` 接口提供。
4. 验证：单测（分组、降级、单目录省略、图钉抑制）+ 真机截图。

## T7 单测

<!-- comet-task-ref:9f54853a-a11d-42d2-9066-aea3242b00e4 -->

- 后端：`MenuTest`（4 条）+ `MenuClassificationServiceTest`（3 条）。
- 前端：`menuItems.test.tsx` 补 workspace 分组 4 条；`SideNav` 降级 2 条。
- 脚本：`check-menu-classification.py` 自测（用夹具证明断言会红）。

## T8 真机验证

<!-- comet-task-ref:a417c971-c812-474e-8656-ab3d39cbb90e -->

1. 重建 `bone-iam` 并重启（`mvn -o -pl bone-platform/bone-iam -am clean install -DskipTests`）。
2. 菜单一致性探针：`page-scaffold-consistency-probe.mjs all` 期望 448/448。
3. 侧栏 workspace 断言：新增探针段落，断言分组标题出现、「未分组」为空、层级徽标存在。
4. 截图：侧栏展开（含分组）、启动器、菜单管理页归属列。

## T9 收口

<!-- comet-task-ref:a9be678e-9056-40e4-aca6-01109f04f3e9 -->

- `scripts/check.sh` 全量（59 步）。
- 更新 `.workbuddy/memory/2026-12-04.md`。
- 提交（只提交本 change 路径），推送双远程。

## 风险与停止点

- **迁移执行前**：确认 3306 上无其他会话正在写 `iam_menu`（`lsof` + journal 检查）；已有 `bak` 表则说明迁移已执行，不得重复跑。
- **回填覆盖率不足**：若某租户出现未归属，停止并打印节点，人工归类补进 JSON 后重跑，禁止放宽校验。
- **前端白名单删除后**：若出现菜单点不开，先查 path 是否缺前导 `/`（既有门禁），不得恢复静默丢弃。
