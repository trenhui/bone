# Tasks

> 本 change 只完成 open + design。下列 W0 起为实现阶段任务，按波次勾选。
> 每波开始前确认 `design.md` §10 的待拍板项已裁定。

## W0 基建（共享层与门禁）

- [x] 新增 `PageScaffold` / `ListReport` / `ObjectPage` / `StatusPill` 四个骨架组件，业务数据全部由 props 注入 <!-- comet-task:f62b6beb-e01b-4ee9-9724-65735ddda0b1 -->
- [x] 新增 `useUrlState` / `useUnsavedGuard` / `useBatchAction` / `useAnnounce` 四个 hooks，并各配单测 <!-- comet-task:d6c56193-59d3-492d-ace0-a0c6fc01e331 -->
- [x] 8 份 `AppAntdProvider` 收敛到 `BoneAppProvider`，补 `--bone-color-on-primary`/`--bone-color-on-danger` 与全局 `:focus-visible` <!-- comet-task:3a437898-d3d5-435c-a810-5640114427b9 -->
  - 10 个应用入口统一为 `BoneAppProvider`（删 8 份 AppAntdProvider + claim 私有 claimTheme）；`form.validateMessages` 收为唯一一份；补 `--bone-color-on-primary/on-danger`；新增 `BoneAppProvider.test.tsx` 5 例（含总线 theme 消费与脏值 fail-closed）
- [x] 修正 `scripts/e2e/ui/a11y-static-audit.mjs` 的汇总输出，加 `--check` 非零退出，并用缺陷夹具证明灵敏度 <!-- comet-task:769b9402-5792-4f5a-975f-61957ea0f51c -->
- [x] 记录 vitest 基线（含 14 条既有失败归属），CI 报告分列「既有 / 新增」 <!-- comet-task:15896088-a6cf-4403-aff6-356385a634fc -->

## W1 样板（bone-claim-app）

- [x] `PolicyManagementPage` 迁移到 `ListReport`，筛选/分页/行打开写入 URL <!-- comet-task:8d21ad6e-d5ca-404c-a400-7149fbd5d3a3 -->
  - `PageScaffold` + `ListReport`；查询/分页沿用 `useClaimQuery`（URL 真源）；`openDetail` 写 `?policyNo=`，行点击/刷新/分享/后退同一还原路径
- [x] `Case360Page` 迁移到 `ObjectPage`，页签顺序统一为 概览/关联/审批与审计/权限 <!-- comet-task:572f1c71-04c9-4e14-a368-59e3c6f68f37 -->
- [x] `ReviewWorkbenchPage` 接入 `useBatchAction`，批量状态只取词表允许值 <!-- comet-task:7e568e6a-1a78-4b33-b89f-21054df64727 -->
  - 批量收口到 `useBatchAction`（确认→执行→部分失败明细→播报）；白名单仍只放 `APPROVED`，失败项保留选中可重试（不再维护第二套重试弹窗）
- [x] 把 `useClaimIdParam`、`useConfirmDiscard`、`workbench/*DeepLinks` 的通用部分上提为 `useUrlState`、`useUnsavedGuard`、共享深链校验 <!-- comet-task:55425cae-07cc-4dbf-b39c-981d71cfca43 -->
  - `useClaimIdParam` → `useUrlState`；`useConfirmDiscard` → 共享 `askDiscardConfirm`；深链白名单上提为 `@bone/shared-utils` 的 `isSafePathToken/readSafeParam`
- [x] claim 冒烟 6 条 + 深链刷新/后退验证 <!-- comet-task:f8fd850e-75dc-49a8-83ac-31e88b94db87 -->
  - 起全栈实测：shell:3000 + gateway:8888 + claim:8087 + MinIO:9000 + MySQL。`scripts/e2e/ui/claim-functional-probe.mjs` **37/37 通过**：真实提交理赔、claimNo→claimId 入库、附件上传与证据集锁定、核赔/进度/理算/资金/申诉/挂起/后督 9 页巡检；深链 `/sclaim/claim/case-query?q=<claimNo>` 的「直达 / 刷新 / 后退」各 3 条断言全绿（URL 未被弹回、`q` 回灌查询框、结果命中新报案）。
  - 联调期间修复三处环境/夹具真因：种子保单已改真实证件号（旧假名 hash 会 403）、启动脚本被保人绑定同步改为真实证件号、MinIO 未启动导致 `POST /api/v1/file/files` 500（补建 `platform-files` 桶后 200）。截图在 `logs/claim_functional_probe*.png`。

## W2 大应用（metadata + system）

- [x] metadata 列表/详情骨架替换，命令面板改 combobox/listbox 语义 <!-- comet-task:4e63f371-3c9d-41ea-8c3a-ddc4ec9ed402 -->
  - `EntityManagement` 页头改 `PageScaffold`（面包屑 onClick + meta 元信息）；`CommandPalette` 已是 combobox/listbox（`aria-activedescendant` + `aria-selected`），仅复核未改动
- [x] system 工作流画布节点键盘可达，列表页迁移骨架 <!-- comet-task:5c43061d-8b27-40bf-9036-76d809bff239 -->
  - `FlowListItem` 改用 `clickableProps`（原先 `outline:none` 导致焦点不可见）；字典类型行补 `tabIndex` + Enter/Space；`ModulePage` 之外未改 `WorkflowDesigner` 画布结构

## W3 中应用（masterdata + iam + procurement）

- [x] 三应用列表骨架与抽屉语义统一；图标按钮补可访问名 <!-- comet-task:0fb5606e-46a7-4a35-b7f0-c0850e09aa2b -->
  - masterdata 页头/iam `ModulePage`/账号列表接通骨架；procurement `PurchaseConsole` 页头改 `PageScaffold`；图标按钮可访问名由静态审计守住（当前 0 命中）
- [x] 修复 procurement 13 条既有失败，与本次迁移分开提交 <!-- comet-task:28925287-71fa-433f-9053-a20524ae1bfc -->
  - 11 条全部修复：补全 API 替身（listRequisitions/审批队列/Form/Table/Input/App）、404 文案改「能力未启用或数据不存在」、迁移事件补 CANCEL、开票付款已接入故改为断言真实入口；采购 173/173 通过

## W4 小应用（commerce + extension + generator + integration）

- [x] 四应用一次性收口（页头、列表、弹层、深链） <!-- comet-task:b0d2e9c4-7f31-4a52-9c1e-1d0f2b3a4c5d -->
  - commerce 订单页、extension 插件页、generator 模板页、integration 连接器页全部 PageScaffold + ListReport；四个应用 typecheck 0 error

## W5 收口

- [x] 8 份 `AppAntdProvider` 替换为 `BoneAppProvider`，并为 extension / generator 补齐主题接入 <!-- comet-task:c1e3f8a2-5b64-4d17-8e29-2a3b4c5d6e7f -->
  - 见 W0 首项：8+2 个应用统一 `BoneAppProvider`，extension/generator 已补主题接入
- [x] CI 接入静态审计与每应用冒烟；全量 typecheck + vitest 全绿 <!-- comet-task:d2f4a9b3-6c75-4e28-9f3a-3b4c5d6e7f80 -->
  - CI `frontend-quality` 增 `A11y Static Audit`（带 `--check`）；本地 `npm run audit:a11y`；实测 typecheck 0 error、vitest 1214/1214、lint 0 problem、build:apps 成功
- [x] 前端约定文档回写（骨架、URL 契约、状态词表、a11y 基线） <!-- comet-task:e3a5b0c4-7d86-4f39-a04b-4c5d6e7f8091 -->
  - 新增 `doc/design/modules/前端交互骨架与可访问性基线.md` 并登记到 modules/README 横切表
