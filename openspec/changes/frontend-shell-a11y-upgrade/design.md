# 外壳可访问性与窄屏导航升级

## 方案

1. **共享原语放 `@bone/ui`**：`SkipLink` 渲染指向主区的锚点，`:focus` 时显现；`RouteAnnouncer` 渲染 `role="status" aria-live="polite"` 的视觉隐藏区域，接收 `message` 与 `focusTargetId`，在消息变化且非首次挂载时把焦点移到主区（`preventScroll`）。样式随组件以 `a11y.css` 引入，避免每个应用重复写。
2. **外壳接入**：`App.tsx` 顶部渲染 `SkipLink targetId="shell-main"`；`Content` 加 `id="shell-main"`、`tabIndex={-1}`；`Sider` 加 `aria-label="应用导航"`；`RouteAnnouncer` 的 `message` 由当前页面标题派生，`focusTargetId="shell-main"`。
3. **窄屏导航**：`Sider` 增加 `breakpoint="lg"`、`collapsedWidth={0}`、`trigger={null}`，受控 `collapsed` 由断点回调同步；头部新增仅窄屏可见的汉堡按钮（`MenuOutlined`），带 `aria-expanded` 与 `aria-controls="shell-nav"`。窄屏展开时渲染遮罩，点击遮罩或按 `Esc` 收起并把焦点还给汉堡；`App.css` 用 `@media (max-width:991px)` 把 `Sider` 改为 `position:fixed` + `translateX(-100%)`，展开时回位，内容区不再被压缩。
4. **焦点可见**：全局 `:focus-visible` 统一 2px 主色 outline + 2px offset，覆盖自定义按钮与菜单项。

## 取舍

- **不做焦点陷阱**：窄屏导航是「披露式导航」而非模态对话框，不设 `aria-modal`，因此不强制 Tab 循环；保留 `Esc` 关闭与焦点回归即可满足 WCAG 2.1.1 / 2.4.3。真正的模态（antd Modal/Drawer）由 antd 自身的焦点管理负责。
- **不做全量 i18n**：本次锚点与播报文案跟随现有 `pageTitle` 与 i18n 词条，不新增语言键，避免与 `shared-utils` 词条体系并行两套。
- **不动各微应用内部页面**：List Report / Object Page 的迁移需要逐应用改，属下一阶段；本轮只保证外壳层对所有应用一致生效。

## 验证

- 单测：`@bone/ui` 的 `SkipLink`、`RouteAnnouncer` 行为断言（锚点 target、焦点转移、非首次挂载才抢焦点）。
- 类型与构建：`npm run typecheck`、`npm run build --workspace=bone-shell`。
- 回归：`npm test`（vitest 全量）。
- 手工/自动化：Playwright 在 390 宽下断言汉堡可见、点击后侧栏位移、`Esc` 关闭且焦点回汉堡、无横向溢出；1440 宽下侧栏常驻、跳过链接首次 Tab 可见。
