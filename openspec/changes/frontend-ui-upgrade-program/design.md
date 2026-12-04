# 全前端交互升级：规划与设计

> 参考实现：`outputs/BONE平台外壳UI衔接交互Demo-20261204.html`（v9）
> 落点：`bone-frontend`（11 个微应用 + 9 个共享包）
> 本文件是**设计与计划**，不含实现。实现按 §7 波次推进，每波独立验收。

---

## 1. 现状盘点（实测，非估计）

| 应用 | 文件 | 行数 | 页面 | `<Table>` | `<Drawer>` | `<Modal>` | URL 状态 |
|---|---:|---:|---:|---:|---:|---:|---:|
| bone-claim-app | 180 | 40133 | 39 | 49 | 11 | 38 | 11 |
| bone-metadata-app | 98 | 29365 | 7 | 21 | 2 | 29 | 4 |
| bone-procurement-app | 81 | 10440 | 41 | 22 | 0 | 15 | 3 |
| bone-system-app | 23 | 7795 | 7 | 11 | 4 | 15 | 0 |
| bone-masterdata-app | 24 | 6375 | 13 | 18 | 0 | 23 | 0 |
| bone-iam-app | 29 | 5311 | 11 | 6 | 7 | 3 | 0 |
| bone-commerce-app | 19 | 4095 | 10 | 10 | 2 | 8 | 1 |
| bone-extension-app | 15 | 3749 | 9 | 5 | 1 | 7 | 0 |
| bone-shell | 20 | 3424 | 2 | 0 | 0 | 1 | 0 |
| bone-generator-app | 20 | 2846 | 5 | 4 | 0 | 7 | 0 |
| bone-integration-app | 11 | 1659 | 3 | 3 | 0 | 4 | 0 |
| **合计** | **520** | **115192** | **147** | **149** | **27** | **150** | **19** |

其它关键事实：

1. **路由**：10 个微应用用 `HashRouter`，外壳用 `BrowserRouter`。深链真实形态是 `origin + 应用前缀 + #/path?key=value`；跨应用跳转由外壳拼装，微应用内**不能**用 `pushState` 改 path。
2. **主题接入不齐**：只有 `bone-shell` 用 `BoneAppProvider`；8 个应用各有一份 `AppAntdProvider`，其中 5 份 MD5 完全一致，`claim`（73 行，接 `claimTheme`）与 `procurement`（42 行）各自偏离；`extension`、`generator` 没有任何 Provider —— 不跟随暗色主题，antd 校验提示保持英文。
3. **数据获取两套范式并存**：claim / metadata 用自研 hooks（`useClaimQuery`、`useSavedViews`）；iam / generator 用 `@tanstack/react-query`（`shared-services` 已提供 `createQueryClient`）。升级不统一换栈，只在骨架层定义「数据从外部传入」。
4. **i18n 实际未启用**：`shared-utils` 有 zh-CN / en-US 词条表，但 `useI18n` 在 apps 中 **0 处引用**。
5. **claim 已部分实现 Demo 规范**（这是最有价值的存量资产）：
   - `useClaimIdParam`：URL 契约 `?claimId=&tab=`；
   - `workbench/caseDeepLinks.ts`、`policyDeepLinks.ts`：白名单校验 + fail-closed；
   - `useConfirmDiscard`：离开编辑态的脏检查（Promise 语义）；
   - `useConfirmAction`、`useSavedViews`、`useCommandPalette`；
   - `PageHeader`、`ClaimQueryBar`（查询条 + 保存视图 + 固定视图）；
   - `pages/a11yWiring.test.ts`：已有可访问性接线断言。
6. **测试基线**：vitest（jsdom + RTL）约 1178 条用例，其中 14 条为既有失败（procurement 13 / extension 3），与交互升级无关，需单独立项。

**结论**：升级不是「从零建设」，而是「把 claim 里已经跑通的做法提成公共层，再铺到其余 10 个应用」。

---

## 2. Demo v9 规范 → 真实前端差距矩阵

| # | 规范项 | Demo 中的形态 | 真实前端现状 | 缺口 | 落地层 |
|---|---|---|---|---|---|
| 1 | 外壳骨架 | 顶栏 + 侧栏 + 内容区 + 环境徽标 | 已具备（shell） | 无 | — |
| 2 | 跳过导航 | `SkipLink` 首个 Tab 可见 | 已落地（本轮之前） | 需补微应用内复用 | 共享 |
| 3 | 路由播报 | `aria-live` + 焦点进主区 | 已落地（shell） | 微应用切页无播报 | 共享 + 应用 |
| 4 | 窄屏导航 | <768 off-canvas + 遮罩 + Esc | shell 已做（<992） | 应用内二级导航无收纳 | 应用 |
| 5 | List Report | 查询条 + 保存视图 + 批量 + 分页 + 三态 | claim 有雏形，其余手写 | 无统一骨架，空态/错误态各异 | 共享 |
| 6 | Object Page | 记录头 + 概览/关联/审批审计/权限 | claim 详情抽屉 5 Tab，其余自建 | 页签语义与顺序不统一 | 共享 |
| 7 | 深链 | `?obj=<spec>:<id>` 可刷新 | 19 个文件用 URL 状态，仅 claim 成体系 | 其余应用刷新即丢 | 共享 + 应用 |
| 8 | 写操作 | prepare → confirm → commit | 直接调接口 + `message.success` | 无统一确认/结果汇总/撤销 | 共享 |
| 9 | 状态词表 | 按模型词表取 approve/reject/disable | 多处硬编码中文状态 | 会写出模型不存在的状态 | 共享 |
| 10 | 草稿守卫 | hashchange 拦截 + 确认块 | claim 有 `useConfirmDiscard`（仅关弹窗） | 浏览器后退/路由跳转不拦 | 共享 |
| 11 | 错误码 | 码 + HTTP + 双语 + 台账四处对齐 | `ERROR_CODES` + `resolveErrorMessage` | 展示口径不统一 | 应用 |
| 12 | 命令面板 | combobox/listbox + 方向键 | metadata 3 处手写，无 ARIA | 读屏不可用 | 共享 |
| 13 | 焦点与对比度 | `--on-primary` + `:focus-visible` | 无全局 `:focus-visible`；`integration` 用 `outline:none` + box-shadow 单点替代；暗色下主按钮对比度未测 | 无门禁，风险未量化 | 共享 |
| 14 | 三态 | 空/加载/错误 + 重试 | 各页 `Empty`/`Spin` 各写 | 无统一组件 | 共享 |

---

## 3. 分层设计

### 3.1 规范层（tokens，一处定义）

- **语义色**：新增 `--bone-color-on-primary` / `--bone-color-on-danger`，替代硬编码 `#fff`；深色皮肤下主按钮文字对比度必须 ≥ 4.5:1（Demo 实测 2.10 → 8.99 的同类问题）。
- **状态色**：`success | warning | danger | info | neutral` 五档，与 `StatusPill` 绑定，业务侧只传语义不传颜色。
- **焦点环**：全局 `:focus-visible { outline: 2px solid var(--bone-color-primary); outline-offset: 2px; }`，禁止 `outline:none`（审计脚本拦截）。
- **不改**：间距、圆角、字号沿用 antd 5 token，不自建第二套度量体系。

### 3.2 原语层（`@bone/ui`，不含业务逻辑）

**组件**

```ts
// 页头：标题 / 面包屑 / 主次操作 / 返回
interface PageScaffoldProps {
  title: ReactNode; subtitle?: ReactNode; breadcrumb?: BreadcrumbItem[];
  primaryAction?: ReactNode; secondaryActions?: ReactNode;
  onBack?: () => void; backLabel?: string;   // 有值才渲染返回，走 aria-label
  children: ReactNode;
}

// 列表：查询条 + 工具栏 + 批量 + 分页 + 三态
interface ListReportProps<Row> {
  columns: ColumnsType<Row>;
  rows: Row[]; total: number; loading?: boolean;
  error?: { code?: string; message: string; retry?: () => void };
  rowKey: string | ((r: Row) => string);
  filters?: ReactNode;                       // 查询条由调用方组合
  toolbar?: ReactNode;                       // 新建 / 导入 / 导出
  batchActions?: BatchAction<Row>[];         // 权限过滤由调用方完成
  selection?: { selected: string[]; onChange: (keys: string[]) => void };
  pagination: { page: number; size: number; onChange: (p: number, s: number) => void };
  onRowOpen?: (row: Row) => void;            // 行点击 → 对象页
  empty?: { title: string; description?: string; action?: ReactNode };
}

// 对象页：记录头 + 页签 + 操作区
interface ObjectPageProps {
  title: ReactNode; subtitle?: ReactNode; status?: ReactNode;
  tabs: { key: string; label: string; content: ReactNode; count?: number }[];
  activeTab: string; onTabChange: (key: string) => void;
  actions?: ReactNode; onBack?: () => void; backLabel?: string;
  loading?: boolean; error?: { message: string; retry?: () => void };
}

// 状态：词表驱动，颜色不可由业务指定
interface StatusPillProps { status: string; vocabulary: StatusVocabulary; }
```

**Hooks**

```ts
// URL 唯一真源：读写 query，保持既有 key 不变
function useUrlState<K extends string>(keys: readonly K[]): {
  values: Partial<Record<K, string>>;
  setValues: (patch: Partial<Record<K, string | null>>, opts?: { replace?: boolean }) => void;
};

// 脏检查：关弹窗、切路由、关标签页三条路径统一
function useUnsavedGuard(dirty: boolean, opts?: { message?: string }): {
  confirmLeave: () => Promise<boolean>;   // 命令式：await 后再决定是否继续
};

// 批量动作：选中集 + 权限 + 二次确认 + 结果汇总 + 撤销窗口
function useBatchAction<Row>(config: {
  rows: Row[]; selectedKeys: string[]; keyOf: (r: Row) => string;
  actions: BatchAction<Row>[];                       // 每项含 requiredPermission
  run: (actionId: string, keys: string[]) => Promise<BatchResult>;
  onSettled?: (r: BatchResult) => void;
}): { run: (actionId: string) => Promise<void>; running: boolean };

interface BatchResult { ok: number; failed: { key: string; reason: string }[]; undo?: () => Promise<void>; }

// 播报：批量结果、保存成功等异步反馈
function useAnnounce(): (message: string, priority?: 'polite' | 'assertive') => void;
```

**设计约束**

- 原语**不发起请求**：数据、权限判定、状态词表全部由调用方注入 —— 这样 claim 的 `useClaimQuery` 与 iam 的 react-query 都能接。
- 原语**不接管路由**：只通过 `useUrlState` 读写 query，路径跳转仍由各应用 `useNavigate` 完成。
- 每个原语都有独立单测（jsdom），不依赖业务 fixture。

### 3.3 应用接入层（每个应用三件事）

1. `PageHeader` → `PageScaffold`（约 30 分钟/页，纯结构替换）。
2. 列表页 → `ListReport`：保留原 `columns`、`useXxxQuery`、权限组件；把分页/加载/空态交给骨架。
3. 详情抽屉 → `ObjectPage`：保留原 `Tabs` 内容，只统一页签顺序（概览 / 关联 / 审批与审计 / 权限）与记录头。
4. 8 份 `AppAntdProvider` 替换为 `@bone/ui` 既有的 `BoneAppProvider`，并为 `extension` / `generator` 补上接入（逐应用替换，保留回滚）。

---

## 4. URL 契约（深链）

| 场景 | 形态 | 约束 |
|---|---|---|
| 微应用内页面 | `#/policy?policyNo=P-1` | 沿用现有 key，不重命名 |
| 对象页 | `#/case?claimId=C-1&tab=evidence` | `tab` 缺省落第一个页签 |
| 列表筛选 | `#/policy?status=ACTIVE&page=2` | 只放可分享的稳定条件，不放临时输入 |
| 跨应用跳转 | `origin + 前缀 + #/...` | 由外壳 `Intent` 拼装，微应用不裸拼域名 |

**硬约束**：HashRouter 下只能用 hash query；`useUrlState` 内部用 `navigate({ search })`，禁止 `window.history.pushState` 改 path（会与 qiankun 的 base 冲突）。非法/超长值 fail-closed，回落到无参状态。

---

## 5. 状态词表契约

- 每个聚合根在前端声明一份 `StatusVocabulary`（`{ code, label, tone, transitions }`），`StatusPill` 与批量动作都从它取词。
- 批量动作只允许出现在 `transitions` 里；不存在「已完成」这种模型没有的状态（Demo v8 修过的真实缺陷）。
- 词表与后端枚举同源校验：新增一条 vitest，断言词表 code 集合 ⊆ 后端 `*Status` 枚举快照（快照文件由脚本生成，避免手抄漂移）。

---

## 6. 可访问性基线（可门禁）

| 规则 | 判定 | 门禁方式 |
|---|---|---|
| 可点元素可聚焦 | `div/span/li` 绑 `onClick` 必须有 `role` + `tabIndex` + 键盘处理 | 静态审计 `click-on-noninteractive` |
| 控件有可访问名 | 图标按钮必须 `aria-label` 或文本子节点 | 静态审计 `icon-button-no-name` |
| 弹层有语义 | 自建遮罩/抽屉需 `role="dialog"` + `aria-modal` + `aria-labelledby` | 静态审计 + Playwright |
| 焦点可见 | 不得 `outline:none` 且无替代 | 静态审计 `focus-outline-removed` |
| 表格表头 | `Table` 列必须有 `title`/`dataIndex`，可排序列 `aria-sort` | 静态审计 |
| 对比度 | 正文 ≥ 4.5:1，大字/图形 ≥ 3:1 | Playwright 取样 + token 单测 |
| 跳转与播报 | 外壳有 `SkipLink`、切路由有播报 | Playwright 冒烟 |

审计脚本必须 `--check` 非零退出才算门禁（历史教训：report-only 恒 exit 0 是假绿）。

---

## 7. 波次计划

| 波次 | 范围 | 内容 | 产出验证 |
|---|---|---|---|
| **W0 基建** | `@bone/ui` | 新增 4 组件 + 4 hooks（不新造 Provider）；修审计脚本并加 `--check`；原语单测 | 单测全绿；审计在现状代码上跑出**已知缺陷数**（证明灵敏度） |
| **W1 样板** | claim 3 页 | `PolicyManagement`（1504 行）、`Case360`、`ReviewWorkbench` 迁移；把 `useConfirmDiscard`/`useClaimIdParam` 上提为通用 hook | claim 冒烟 6 条 + 深链刷新/后退 |
| **W2 大应用** | metadata + system | 列表/详情骨架替换；命令面板改 combobox/listbox；画布节点键盘可达 | 两应用 typecheck + 冒烟；审计命中归零 |
| **W3 中应用** | masterdata + iam + procurement | 列表骨架 + 行内操作命名 + 抽屉语义 | 三应用冒烟；既有 14 条失败先修 procurement 的 13 条 |
| **W4 小应用** | commerce + extension + generator + integration | 一次性收口（页面少、Table 密度低） | 四应用冒烟 |
| **W5 收口** | 全量 | 8 份 Provider 收敛到 `BoneAppProvider` + 2 个未接主题应用补齐；CI 接入审计与冒烟；文档回写 | `npm run typecheck` + `npm test` 全绿；CI 三门禁生效 |

**排序依据**：先做「改动面最大且样板性最强」的 claim，再用它的两个页验证 API 是否够用；抽象稳定后才铺大应用，避免为 11 个应用设计一个谁都不合适的框架。

---

## 8. 验收标准

每个应用迁移完成必须同时满足：

1. `tsc --noEmit` 0 error；该应用 vitest 全绿（既有失败另行登记，不掩盖）。
2. 静态审计：该应用新增命中 = 0（存量命中按规则逐条归零）。
3. Playwright 冒烟 6 条：列表渲染 → 行点击进对象页 → 刷新后深链还原 → Esc 关闭 → 390 宽汉堡展开/收起 → 无 console error / 无横向溢出。
4. 表单页：离开有未保存确认，浏览器后退被拦截。
5. 批量动作：状态词来自词表，结果有汇总，可撤销。
6. 对比度取样全过，焦点环在键盘路径可见。

---

## 9. 风险与取舍

| 风险 | 取舍 |
|---|---|
| 骨架抽象泄漏（11 个应用诉求不同） | 先在 claim 两页实现，再上提；共享层只保留「结构 + 状态 + 行为」，业务差异留在应用 |
| HashRouter 深链迁移破坏既有链接 | 保持既有 query key 与拼写；新增参数一律可选；迁移期双读（旧 state 优先，URL 兜底） |
| Provider 收敛触碰 10 条启动路径 | 逐应用替换，每次只改一个 `main.tsx`，可单独回滚 |
| 大列表性能 | `ListReport` 默认分页；虚拟滚动按页开启，不作默认 |
| 既有 14 条失败被误当成本次回归 | 先记基线，CI 报告里分列「既有 / 新增」 |
| 测试成本高 | 冒烟只做 6 条关键路径，细节靠单测；不做全量截图比对 |

---

## 10. 待拍板（实现前需要确认）

1. **已有增量怎么处理**：工作树现有 19 个改动文件 + `a11y/` 目录（上一轮外壳与零散页面修复），是作为 W0 的起点保留，还是回退到干净基线后按本设计重做？
2. **抽象顺序**：先 claim 两页验证再上提（推荐），还是先把 `ListReport` API 设计完整再铺？
3. **Provider 收敛**是否纳入本轮（会触碰 10 个启动路径，且 `BoneAppProvider` 缺 `form.validateMessages`），还是留到 W5 单独做？
4. **i18n**：本轮只做机制（`useI18n` 接线 + key 迁移路径），还是要求 11 个应用全量词条迁移？
5. **Comet**：旧 change `frontend-shell-a11y-upgrade` 停在 build 等回执，是接管（rebind）还是归档废弃；本 change 的验收证据是否直接以 CI 结果为准。
