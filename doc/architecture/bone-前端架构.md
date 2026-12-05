# Bone 前端架构（与仓库一致）

本文档为 `bone-frontend` 的**唯一架构说明**，替代此前多份互相重复或与实现不符的前端方案文档。

## 1. 设计目标

- **微前端**：主应用加载多个独立开发与部署的子应用。
- **统一体验**：布局、导航、认证由主应用协调；子应用专注业务界面。
- **可维护**：TypeScript、workspace 分包、清晰的目录约定。
- **可扩展**：新增子应用时遵循统一入口注册与端口约定。

## 2. 技术选型（与当前代码一致）

| 类别 | 技术 | 说明 |
|------|------|------|
| 框架 | React 18+ | 子应用与主应用均为 React |
| 语言 | TypeScript 5+ | 全量 TS |
| 构建 | Vite 5.x | 各应用独立 Vite 工程；根 `bone-frontend/package.json` devDependencies 已为 **5.x**，主版本跃迁须 workspaces 一齐升级 |
| 微前端 | **Qiankun 2.x** + `vite-plugin-qiankun` | 子应用 UMD 导出；主应用运行时注册 |
| UI | Ant Design 5 + Pro Components | 管理类界面 |
| 路由 | React Router 6+ | 主应用与子应用各自路由 |
| 状态 | Redux Toolkit（按需） | 以各应用实际使用为准 |
| HTTP | Axios | 统一拦截器、错误处理 |
| Monorepo | npm workspaces | 根目录 `package.json` workspaces |

> **说明**：仓库当前使用 Qiankun，请勿再按「无界 / wujie」方案改造主链路；旧文档中相关表述已废弃。

## 3. 微前端结构

1. **主应用（Shell）**：`apps/bone-shell` — 布局、登录态、子应用注册与生命周期、全局路由与子路由衔接。
2. **微应用**：位于 `apps/bone-*-app`，通过 Qiankun 接入，独立端口开发、独立构建产物。

典型子应用包括：IAM、元数据、主数据、集成、系统管理、扩展引擎、生成器等（以 `apps/` 下实际目录为准）。

## 4. Monorepo 目录（实际结构）

```
bone-frontend/
├── apps/
│   ├── bone-shell/              # 主应用（基座）
│   ├── bone-iam-app/
│   ├── bone-metadata-app/
│   ├── bone-masterdata-app/
│   ├── bone-integration-app/
│   ├── bone-system-app/
│   ├── bone-extension-app/
│   └── bone-generator-app/      # 以仓库为准；若有增减以 apps/ 为准
├── packages/
│   ├── shared-components/       # @bone/shared-components
│   ├── shared-utils/
│   ├── shared-services/
│   ├── shared-types/
│   ├── ui/
│   │   ├── design-system/       # BONE 设计令牌、applyTheme（语义源，见 UI 规范 §1.2）
│   │   ├── components/          # 实验性 headless 组件，非业务页默认栈
│   │   └── styled-system/
│   └── core/
│       └── event-bus/           # @bone/core/event-bus，跨应用消息
├── package.json                 # workspaces 根配置（npm）；根目录可有 pnpm-workspace.yaml 作可选
├── setup.sh / restart-all-apps.sh 等脚本
└── 各应用 README 等
```

> **微前端主链路**：`bone-shell` + **Qiankun** + `vite-plugin-qiankun`（各 `bone-*-app`）。已移除 `main` / `sub-app-*` 演示应用及 `micro-fe-runtime` 实验运行时。

### 4.1 单应用 `src` 约定（推荐）

与现有应用保持一致即可，推荐形态：

```
apps/<app-name>/src/
├── components/       # 应用级通用组件
├── pages/            # 页面（按业务域分子目录）
├── services/         # API 封装
├── store/            # 状态（若使用 Redux）
├── routes/ 或 App 内路由
├── types/
├── utils/
├── App.tsx
└── main.tsx          # 微应用需导出 qiankun 生命周期
```

- 目录与文件命名：**目录 `kebab-case`**；组件 **`PascalCase.tsx`**；工具与 hook 多用 **`camelCase`**。
- 类型：优先 `interface` 描述对象；避免滥用 `any`，必要时用 `unknown` 再收窄。

### 4.2 共享包

- 跨应用复用的 UI、类型、请求封装放在 `packages/`，通过 workspace 包名引用（如 `@bone/shared-types`）。
- 避免子应用之间直接源码依赖；共享逻辑上升为 `packages`。
- **UI 分层**（与 [`frontend/frontend-ui-spec.md`](./frontend/frontend-ui-spec.md) §1.1 一致）：业务组件用 **Ant Design**；色彩/排版语义以 `packages/ui/design-system` 为准。

### 5.1 主题与跨应用样式（强制约定）

1. **Shell 职责**（`apps/bone-shell`）  
   - 用户切换「浅色 / 深色 / 跟随系统」时调用 `design-system` 的 `applyTheme`，持久化 `localStorage`（键名 `bone-theme`）。  
   - 禁止仅设置 `document.body.className` 而不同步 Ant Design 主题（须使用 §1.2 映射或等价 `ConfigProvider`）。

2. **下发子应用**  
   - `registerMicroApps` 的 `props` 中传入 `themeMode: 'light' | 'dark' | 'system'`（及可选 `antdTheme` 对象）。  
   - 子应用在 Qiankun `mount(props)` 内用 `ConfigProvider` + [`frontend-ui-spec.md` §1.2](./frontend/frontend-ui-spec.md) 映射表渲染根节点。

3. **样式隔离**  
   - Shell 实际启用 `experimentalStyleIsolation`，`strictStyleIsolation: false`（Shadow DOM 会切断 AntD 弹层与全局 CSS 变量）；子应用仍须使用 CSS Modules / scoped 方案，避免污染全局。  
   - 跨应用一致的 `--primary` 等变量由 Shell `applyTheme` 写在 `document.documentElement`，子应用优先消费 CSS 变量而非硬编码色值。

4. **实现状态**  
   - 映射表与流程以 UI 规范为准；代码逐步对齐，新增/改版页面须符合本节，旧页可在迭代中迁移。

## 5. 开发与端口（常见约定）

主应用与子应用开发端口以各 `vite.config.ts` / 启动脚本为准；批量启动可参考 `bone-frontend/restart-all-apps.sh` 与 `SCRIPT_USAGE.md`。

新增子应用时：

1. 在 `apps/` 下复制现有子应用模板，修改 `package.json` 名称与端口。
2. 配置 `vite-plugin-qiankun`（子应用侧）与主应用注册表（入口 URL、activeRule）。
3. 在 Shell 菜单与路由中挂载路径。

## 6. 工程化与质量

- **Lint / Format**：根目录 ESLint、Prettier；提交前保持与仓库配置一致。
- **测试**：以各应用已配置的 Vitest / Testing Library 为准；关键业务逻辑优先单测。
- **环境变量**：按应用区分 `.env.development` 等，禁止将密钥写入仓库。

### 6.1 API 错误处理标准

- 所有微应用通过 `@bone/shared-services` 的统一 Axios 实例发起请求。
- 拦截器统一处理 `ApiResponse`：`success=true` 返回 data，`success=false` 根据错误码展示消息。
- 401 → 跳转 Shell 登录页；403 → 提示无权限；429 → 限流提示；500 → 通用错误提示。
- 网络错误自动重试 1 次（仅 GET 请求）。

### 6.1.1 响应解包契约（`createApiClient` 使用方必读）

> 本节是 `scripts/check-frontend-response-contract.py`（`check.sh` [8/8] 门禁）的规范依据。

`packages/shared-services/src/apiClient.ts` 的**响应拦截器**是：

```ts
instance.interceptors.response.use((response) => response.data, (error) => { /* ... */ });
```

因此业务代码 `await` 到的**已经是 `ApiResponse` 本体**，而不是 `AxiosResponse`：

```ts
const res = await api.get<unknown, ApiResponse<Foo>>('/foo');
// res 的类型 = ApiResponse<Foo> = { code?, success, message?, data: Foo, meta? }
res.success;   // ✅ 信封字段
res.data;      // ✅ payload 就在这里
```

**三条硬约束**：

| # | 规则 | 说明 |
|---|------|------|
| 1 | **不得读响应的 `.status`** | HTTP status 在拦截器那层就被丢掉了，`res.status` 恒 `undefined`。判 HTTP 状态请在拦截器 **error 分支**读 `error.response.status`（那是 `AxiosError`，未被解包）。 |
| 2 | **不得在 `.data` 之上再取信封字段** | `res.data.success` / `res.data.message` / `res.data.code` 是多重解包，恒 `undefined`。`res.data`（取 payload）本身是**正确**的。 |
| 3 | **必须用双泛型标注** | axios 的 `get<T>()` 声明返回 `AxiosResponse<T>`，与实际解包结果不符。单泛型 `get<ApiResponse<T>>()` 会让 typecheck 报 TS2345 或掩盖类型谎言；应写 `get<unknown, ApiResponse<T>>()`（`<never, T>` 等价）。 |

**真实缺陷示例**（2026-10-03 实测并修复，`apps/bone-extension-app`）：

```ts
// ❌ 错误：删除失败被静默吞成成功（res.status 恒 undefined，res.data?.success 也恒 undefined）
const res = await client.delete<StudioApiResponse<void>>(`/points/${id}`);
if (res.status === 204) return;
if (res.data?.success === false) throw toStudioError(res.data.message || '删除失败', res.data);

// ✅ 正确：交给 assertSuccess 统一判定信封
const res = await client.delete<unknown, StudioApiResponse<void>>(`/points/${id}`);
assertSuccess(res);

// ❌ 错误：Blob 双重解包 → URL.createObjectURL(undefined) 抛 TypeError，下载功能不可用
const res = await client.get<Blob>(`/plugins/${id}/versions/${v}:download`, { responseType: 'blob' });
const blob = res.data;

// ✅ 正确
const blob = await client.get<unknown, Blob>(`/plugins/${id}/versions/${v}:download`, { responseType: 'blob' });
```

**豁免场景**：直接使用裸 `axios`（未经 `createApiClient`）的调用没有解包拦截器，
`{ data }` 解构与 `.status` 均合法——`apps/bone-shell/src/services/consoleApi.ts` 即属此类。

**为什么 typecheck 抓不住**：规则 1、2 都是**语义**问题，类型系统无法判断
「这个 `.status` 指的是 HTTP 状态还是业务状态」。故必须由门禁按上文三条规则机械校验。

### 6.2 状态管理规范

- 服务端状态：推荐使用 TanStack Query（React Query），替代手写 loading/error state。
- 客户端状态：轻量场景用 Zustand，复杂场景用 Redux Toolkit。
- 跨应用共享状态（用户信息、主题、租户）：通过 Shell `props` 下发，子应用不独立请求。

> **迁移现状（2026-08，非规范）**：状态管理统一方案（`@bone/shared-services` 的 `createApiClient` / `createQueryClient` + React Query + Zustand，见 [STATE_MANAGEMENT_MIGRATION.md](../../bone-frontend/STATE_MANAGEMENT_MIGRATION.md)）正在分应用迁移：
>
> | 应用 | 状态 | 说明 |
> |------|------|------|
> | `bone-iam-app` | ✅ 已迁移 | React Query |
> | `bone-masterdata` / `bone-integration` / `bone-system-app` | ✅ 已走 shared-services | 无独立状态库 |
> | `bone-generator-app` | ⚠️ 三套并存 | React Query + Redux + Zustand，待收敛为 React Query + Zustand |
> | `bone-shell` / `bone-metadata-app` / `bone-extension-app` | 🕐 待迁移 | 仍 Redux |
>
> 迁移完成前，§6.2 为**目标态**；新代码优先按 §6.2 实现（React Query + Zustand），存量 Redux 代码随页面迭代迁移。

### 6.3 微前端通信规范

- `@bone/core/event-bus` 提供类型安全的 `emit<T>()` / `on<T>()` API。
- 标准事件：`theme-changed`、`user-updated`、`tenant-switched`、`token-expired`。
- 子应用 mount 时校验 token 有效性，过期时 emit `token-expired` 通知 Shell。
- 禁止子应用直接修改全局 Store，只能通过事件通知 Shell。

### 6.4 性能标准（目标值）

- 首屏加载（Shell）：LCP < 3s（4G 网络）。
- 微应用加载：从触发到可交互 < 2s（已预加载）。
- Bundle 大小限制：单应用 gzip 后 < 500KB。
- Qiankun `prefetch: false`，微应用按需加载；新增应用不得依赖预取才能正常渲染。

## 7. 相关文档

- [`BONE-总体架构设计方案.md`](./BONE-总体架构设计方案.md) — 平台总体架构、NFR、安全与数据一致性策略。
- [`frontend/frontend-ui-spec.md`](./frontend/frontend-ui-spec.md) — 设计令牌、**§1.1 实现策略**、Ant Design 映射、布局与无障碍。
- 根目录 [`AGENTS.md`](../../AGENTS.md) — 薄引用入口（路径→上下文路由）；全栈模块索引与端口表在 [`doc/agents/01`](../../doc/agents/01-项目概览与模块结构.md) 与 [`doc/agents/02`](../../doc/agents/02-构建运行与部署.md)。
- [`bone-frontend/README.md`](../../bone-frontend/README.md) — 本地启动步骤。
- [`bone-frontend/SCRIPT_USAGE.md`](../../bone-frontend/SCRIPT_USAGE.md) — 多应用脚本说明。

## 8. 工具链扩展（与仓库一致为准）

此前独立维护的「前端工程规范」长文与本文在 Monorepo、Qiankun、目录结构上重复，且部分条目（如全仓 pnpm、与 `apps/` 不一致的包树）与当前仓库不符，已废止；**以本文 §2～§6 为准**。下表仅作能力扩展参考：

| 能力 | 仓库现状 / 建议 |
|------|----------------|
| 包管理 | **本地：npm workspaces**（`bone-frontend/package.json` 脚本均为 `npm run --workspace=...`）；**CI：pnpm**（[`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) `frontend-quality` 使用 pnpm + `pnpm-lock.yaml`）。开发者可任选其一，**以同一 lockfile 为准**——不要同时提交 `package-lock.json` 与 `pnpm-lock.yaml`；如需切换主栈，须先在 CI 与本地文档同步迁移。 |
| 单元测试 | **Vitest** + Testing Library（以各应用 `package.json` 与配置为准）。 |
| 状态与数据 | **Redux Toolkit** 以各应用为准；Zustand、TanStack Query 可按业务点状引入，非强制全仓统一。 |
| E2E | **Playwright**（关键路径，与 [Bone-测试策略.md](./Bone-测试策略.md) 一致）；Cypress 不作为平台门禁。 |

Git 钩子、Commit 规范模板等团队外围流程以内部 playbook 为准；与目录、微前端、端口约定冲突时一律以本文为准。
