## Why

`outputs/BONE平台外壳UI衔接交互Demo-20261204.html`（v9）已经把「一个中台应用该长什么样」跑通并逐条验证过：List Report + Object Page 骨架、URL 深链、写操作 prepare→confirm→commit、撤销与审计、草稿守卫、键盘可达与窄屏收纳。但这套形态只活在单文件 Demo 里。

真实前端 `bone-frontend` 是 11 个微应用、520 个 TS/TSX 文件、约 11.5 万行，交互形态各自生长：

- 列表与详情全是手写：149 个 `<Table>`、27 处 `<Drawer>`、150 处 `<Modal>`，控件命名、空态、批量、查询参数各写一套；
- 只有 `bone-claim-app` 具备 URL 深链（`?claimId=&tab=`、`?policyNo=`）、脏检查（`useConfirmDiscard`）与保存视图，其余 10 个应用全靠页面内 state，刷新即丢、链接不可分享；
- i18n 词条表存在（zh-CN / en-US），但 `useI18n` 在 apps 中 **0 处使用**，实际只有外壳 chrome 是双语的；
- 图标按钮无可访问名、`div` 绑 `onClick` 这类问题散落在 metadata / iam / system / claim 多个页面；
- 主题接入不齐：8 个应用各有一份 `AppAntdProvider`（其中 5 份逐字相同，claim 与 procurement 各自偏离），`extension` 与 `generator` 完全没接主题 —— 表现为不跟随暗色、校验提示仍为英文。

因此「整体升级」不是把 Demo 的 HTML 抄进 React，而是**把 Demo 已验证的交互契约沉淀成 `@bone/ui` 的骨架与 hooks，再按波次把 11 个应用迁移上去**。这份 change 先交付规划与设计（open → design），实现按波次推进，每波可独立验收、可回滚。

## What Changes

**共享层（`@bone/ui`，一次改动全站生效）**

- 新增骨架组件：`PageScaffold`（页头/主操作/返回）、`ListReport`（查询条 + 工具栏 + 批量 + 分页 + 三态）、`ObjectPage`（记录头 + 四页签 + 操作区）、`StatusPill`（状态词表渲染）。
- 新增行为 hooks：`useUrlState`（URL 唯一真源）、`useUnsavedGuard`（脏检查 + 路由拦截 + beforeunload）、`useBatchAction`（选中集 + 权限过滤 + 二次确认 + 结果汇总 + 撤销窗口）、`useAnnounce`（命令式播报）。
- 把 8 份 `AppAntdProvider` 副本替换为既有的 `BoneAppProvider`（并补齐它缺的表单校验文案），补语义 token `--bone-color-on-primary` 与统一 `:focus-visible`。
- 已落地的 `SkipLink` / `RouteAnnouncer` / `clickableProps` 纳入同一套规范并补齐单测。

**应用层（按波次）**

- 每个应用的页头、列表页、详情抽屉替换为上述骨架；保留原有 columns、services、权限判定，不重写业务。
- 列表/详情状态收敛到 URL：刷新可复现、链接可分享、后退可回退。
- 表单离开前统一脏检查；批量动作只允许写模型自身词表里的状态。

**门禁层**

- `scripts/e2e/ui/a11y-static-audit.mjs` 修正后入 CI（report-only 不算门禁，必须 `--check` 非零退出）。
- 新增原语单测 + 每应用一条 Playwright 冒烟（列表 → 对象页 → 刷新深链 → Esc → 窄屏汉堡）。
- 基线的 14 条既有失败（procurement 13 / extension 3）单独立项修复，不混入本次迁移。

## Capabilities

### New Capabilities

无。本次不新增业务能力，只改交互骨架与前端工程约束。

### Modified Capabilities

无。`.openspec.yaml` 设 `skip_specs: true`：不改 API 契约、菜单种子、权限模型与数据模型；URL 查询参数为**新增可选参数**，既有 `?claimId=`/`?policyNo=` 语义与拼写保持不变。

## Impact

- 代码：`packages/ui/design-system/src/{components,hooks,tokens}`、`apps/*/src/{pages,components}`、`scripts/e2e/ui/`、`.github/workflows/ci.yml`
- 行为：页面结构与键盘路径变化；qiankun 装载契约（`BoneMicroAppProps`）、路由表、接口调用顺序不变
- 风险：
  - 骨架抽象泄漏 —— 用「先在 claim 两页验证、再上提」的顺序规避，不预先设计通用框架；
  - HashRouter + qiankun 下 URL 状态迁移 —— 深链必须 `#/path?a=b`，禁止 `pushState` 改 path；
  - Provider 收敛触碰 10 条启动路径 —— 逐应用替换并保留回滚点；
  - 大列表性能 —— `ListReport` 默认分页，虚拟滚动为可选项而非默认。
