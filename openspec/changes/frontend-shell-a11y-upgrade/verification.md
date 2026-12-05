# 验证记录 — 外壳可访问性与窄屏导航升级

日期：2026-12-04 ｜ 分支：dev ｜ 范围：`packages/ui` + `apps/bone-shell`

## 一、改动清单

| 文件 | 变更 |
|---|---|
| `packages/ui/design-system/src/a11y/SkipLink.tsx` | 新增跳转锚点组件（点击聚焦目标、补 `tabindex=-1`、目标缺失时不拦截） |
| `packages/ui/design-system/src/a11y/RouteAnnouncer.tsx` | 新增路由播报器（`role=status` + `aria-live=polite`，消息变化时聚焦主区，首次挂载不抢焦点） |
| `packages/ui/design-system/src/a11y/a11y.css` | `.bone-sr-only`、`.bone-skip-link`（含 reduced-motion） |
| `packages/ui/design-system/src/a11y/index.ts`、`design-system/src/index.ts` | 导出新原语 |
| `packages/ui/design-system/src/a11y/*.test.tsx` | 6 条单测 |
| `apps/bone-shell/src/App.tsx` | 接入 SkipLink / RouteAnnouncer；`Content` 加 `id=shell-main` + `tabIndex=-1`；`Sider` 加 `aria-label`、断点收起、`collapsedWidth=0`、`trigger=null`；汉堡按钮（`aria-expanded`/`aria-controls`）；窄屏遮罩；收起态 `inert`；Esc 关闭并回焦 |
| `apps/bone-shell/src/App.css` | `.shell-nav-toggle`、`.shell-nav-mask`、`@media(max-width:991px)` 内容区让位与侧栏浮层、零宽去边框 |

## 二、自动化结果

| 检查 | 命令 | 结果 |
|---|---|---|
| 类型 | `npx tsc -p apps/bone-shell/tsconfig.json --noEmit` | 通过（0 error） |
| 构建 | `npm run build --workspace=bone-shell` | 通过（3696 modules，dist 1.36 MB / css 22.39 kB） |
| 新增单测 | `npx vitest run packages/ui/design-system/src/a11y` | 6/6 通过 |
| 前端全量单测 | `npx vitest run` | 1164 通过 / 14 失败 / 1178 总计 |
| 外壳交互验收 | Playwright（`vite preview` + `/api/**` 桩化） | 23/23 断言通过 |

### 全量单测既有失败（与本轮无关）

失败集中在 `bone-procurement-app`（13 条：ProcurementGuide / SourcingConsole / PurchaseConsole / purchaseView）与 `bone-extension-app`（3 条：extensionApi traceId / delete* 返回 success=false）。

判定依据：`git status` 显示本轮仅修改 `bone-shell` 与 `packages/ui` 四个文件（新增 a11y 目录），两个失败应用本轮零改动；失败断言均为业务逻辑（如 `allowedPoEvents('DRAFT')` 期望 `['SUBMIT']` 实际含 `CANCEL`、ProblemDetail traceId 透出），与本次新增的 a11y 原语无引用关系。

## 三、外壳交互验收（23 条）

桌面 1440×900：主内容锚点存在；跳过链接渲染；**首次 Tab 命中跳过导航**；回车后焦点进入 `#shell-main`；汉堡隐藏；侧栏 200px 常驻；路由播报区 `role=status`；无 pageerror。

窄屏 390×844：汉堡可见；收起态侧栏宽度 ≈0 且 `inert`；`aria-expanded=false`；点击后 `aria-expanded=true`、侧栏 200px 进入视口、遮罩出现、`inert` 移除；**遮罩覆盖顶栏**（`elementFromPoint(350,30)` 命中 `.shell-nav-mask`）；点击遮罩收起；Esc 收起且焦点回到汉堡；无横向溢出（390/390）；无 pageerror。

## 四、Comet 状态

- `comet state init frontend-shell-a11y-upgrade tweak --isolation current --runtime sdk` 创建成功（revision 1）。
- Open 产物已写入本目录（proposal.md / design.md / tasks.md / .openspec.yaml），`comet guard ... open` 通过并按 approval-hash 推进到 build。
- build 阶段 `comet check run ... build` 返回「Current Classic SDK Run has no pending check Action」，`comet state next` 仍指向 `tweak.build.check / classic-check` 的 reconcile。与该仓库既往 Classic SDK run 卡在 check Action 的现象一致。
- 处理方式：不伪造收据、不改写状态。构建与验收证据以本文件 + 实际命令输出为准；SDK check 收据待状态机恢复后补录。
