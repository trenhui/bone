# Tasks

- [x] 固化分类真源：从 Demo 提取 112 项，与真实库逐条对齐（6 条 path 别名 + 3 条新增补登），产出 `scripts/menu/menu-classification.json` 与覆盖率校验脚本，断言库内 `type ∈ (0,1)` 100% 可映射 <!-- comet-task:9da53ff5-dddc-45ab-9d1d-c6e8a02f0b4d -->
- [x] 编写迁移 `0185`：备份到 `bak_iam_menu_0185`、加 5 列与 2 个索引、回填 10 个租户、自校验未归属为 0，并登记 `migration-manifest.json` <!-- comet-task:fa1b40fd-fb78-4d2a-a2fb-ec27c19e50a4 -->
- [x] 后端领域与写入：`Menu` 增 5 字段 + `Create/UpdateMenuCommand` + 归属必填与枚举校验（目录/菜单/按钮三类规则） <!-- comet-task:c7c7de4b-dbb0-4e23-b3f5-5691f6b472e0 -->
- [x] 后端查询与 API：`MenuNode`/`MenuDTO`/`MenuTreeDTO` 补字段与 `personalizable` 推导、`GET /menus/classification` 台账、`PUT /menus/{id}/classification` 归属维护 <!-- comet-task:94b16fd7-3803-46d2-9207-6c095204675f -->
- [x] 前端删除三处硬编码：`MICRO_APP_ROUTE_PREFIXES` / `isKnownMenuPath` 丢弃语义、`claimMenuGroups` 19 条映射、`AppLauncher` 磁贴常量 <!-- comet-task:738a7d52-8629-4b93-95b3-e85565f15c7a -->
- [x] 前端按归属渲染：侧栏按 `workspace` 分组 + `layer` 标识 + 未分组降级、启动器读后端分类台账、`/` 筛选与置顶保持 <!-- comet-task:395b58c9-1105-4e52-a511-7b4978ce2d70 -->
- [x] 单测：后端归属必填/枚举/个人化推导/台账聚合、前端 workspace 分组与未分组降级、分类覆盖率脚本自测 <!-- comet-task:9f54853a-a11d-42d2-9066-aea3242b00e4 -->
- [x] 真机验证：本地全栈跑菜单一致性探针（448 项不回归）+ 侧栏 workspace 分组断言 + 迁移前后菜单树逐项比对 + 截图 <!-- comet-task:a417c971-c812-474e-8656-ab3d39cbb90e -->
- [ ] 收口：删除失效兜底与注释、跑 `scripts/check.sh` 全量、记录记忆、提交推送 <!-- comet-task:a9be678e-9056-40e4-aca6-01109f04f3e9 -->
