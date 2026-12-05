## Why

`bone-shell` 是 11 个微应用的唯一外壳，但它当前没有跳转锚点、没有路由变更播报、`Content` 不可被程序聚焦，窄屏（<992px）时 `Sider` 固定占宽把内容压到不可用。这些缺陷每一条都作用在全部微应用上，修复一次的收益覆盖全站；而各应用内部页面无法自行补救外壳层的问题。

## What Changes

- 在 `@bone/ui` 新增两个可复用 a11y 原语：`SkipLink`（跳转锚点）与 `RouteAnnouncer`（`aria-live` 路由播报 + 主区聚焦），并随包导出，供后续微应用复用。
- 外壳接入：跳过导航链接、`main` 可聚焦锚点、导航/主区 landmark 命名、路由变化播报与焦点落到主区。
- 窄屏导航：`Sider` 在 <992px 断点收起为覆盖式抽屉，头部提供汉堡按钮（`aria-expanded`/`aria-controls`）、遮罩点击与 `Esc` 关闭、关闭后焦点回到汉堡；不再挤压内容区。
- 焦点可见样式统一到 token（`:focus-visible`），避免自定义控件失去可见焦点。

## Capabilities

### New Capabilities

无（不新增业务能力）

### Modified Capabilities

无（`.openspec.yaml` 设置 `skip_specs: true`；本次只改外壳与设计系统原语，不改 API 契约、菜单种子或权限模型）

## Impact

- 代码：`packages/ui/design-system/src/a11y/*`、`packages/ui/design-system/src/index.ts`、`apps/bone-shell/src/App.tsx`、`apps/bone-shell/src/App.css`
- 行为：外壳键盘可达性与窄屏布局；微应用挂载容器、qiankun 生命周期、路由表均不变
- 风险：`Sider` 断点收起依赖 antd 受控 `collapsed`，桌面宽度下行为不变；不涉及后端与数据
