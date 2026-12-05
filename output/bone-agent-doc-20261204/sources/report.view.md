

# BONE 平台外壳与 SaaS 应用 UI 衔接设计 
2026-12-04 · 现状取证 + 业界实践对标 + 可落地契约设计 · 配套前三份报告（中台优化 / 规范体系 / 跨应用交互） 一句话结论： BONE 的前端已经有「外壳之形」——qiankun 挂了 10 个微应用，菜单由后端权限驱动，主题/语言/租户广播可用；缺的是「外壳之约」——应用不注册、导航无意图、外壳能力无人消费。因此 UI 衔接要做的不是重写 Shell，而是把现有能力收敛成 一个外壳、两级注册、三类契约、四层治理 ，让第 N 个 SaaS 应用做到「注册即得入口，Shell 代码零修改」。 10 Shell 硬编码的微应用数量（App.tsx:695–771） 4 新增应用必改的 Shell 映射表 / 路由位 0 应用切换器、标准导航 API、Shell Services 消费者 ≈0 设计 Token 的业务代码引用率（11/11 仅声明依赖） 

## 一、现状：骨架可用，最后一公里没通 

### 1.1 已经能直接复用的部分 
|  | 能力  | 证据  | 判定 
|  | qiankun 装载与故障兜底  | apps/bone-shell/src/App.tsx:695–771 注册 10 个应用； 790–802 启动配置； 775–788 加载失败归因； 1273–1293 容器常驻； 1621–1653 错误边界  | 可直接用 
|  | 后端权限驱动的动态菜单  | App.tsx:521–560 调 /iam/menus/current 且失败不回退静态菜单； MenuController.java:63–74 、 MenuApplicationService.java:191–233 做租户 + scopes 双过滤  | 可直接用 
|  | 全局上下文与广播  | App.tsx:650–677 下发 token/user/permissions/theme/locale； 635–640 挂事件总线； 486–501 租户切换强制 remount 并广播  | 可直接用 
|  | 命令面板 / 通知中心  | CommandPalette.tsx:12–21,88–96 ； NotificationPanel App.tsx:94–223,1353 ；未读红点 1046–1066  | 可直接用 
|  | 共享构建与权限组件  | packages/shared-config/src/index.ts:35–72 统一 Vite 工厂； @bone/ui 的 AuthButton 40 处、 usePermission 8 处引用  | 可直接用 

### 1.2 卡住中台化的六个缺口 
|  | 缺口  | 实证  | 后果 
|  | 应用注册硬编码  | App.tsx:695–771 （microApps）、 266–281 （路由前缀）、 1027–1030 （容器 base）、 1454–1469 （空路由占位）、 300–315 （菜单路径判定）、 325–366 （图标白名单）  | 新增应用要手改 8 处 Shell 常量 + 7 类应用文件；漏改路由前缀则菜单被静默过滤，漏改空路由则被送回首页 
|  | 没有应用切换器  | Shell 源码 grep AppSwitcher|app-switcher|应用切换 零命中；用户菜单只有「个人中心 / 退出登录」（ 1604–1619 ）  | 多应用只能靠侧边栏菜单树找入口，跨应用「我在哪、能去哪」无统一答案 
|  | 后端应用授权没接前端  | AppController.java:45–62 的 /apps/mine 带 @PreAuthorize("iam:apps:read") ； ApplicationDTO.java:7–19 只有 name/code/icon/status/myRole，无 entry/route  | 普通用户拿不到应用列表；即使拿到也没有装载所需信息。菜单前缀成了事实上的「应用边界」 
|  | 没有跨应用导航 API  | Shell→App 只有 handleMenuClick → navigate(path#hash) （ 903–922 ）；跨应用只能裸 <a target="_blank"> （ sclaimRoutes.ts:89–103 ）； commandItems.ts:82 硬编码理赔路径  | 每个跨应用入口各写一套 URL 拼装，参数校验只在理赔做对（ caseDeepLinks.ts:58–126 fail-closed），其余应用无约束 
|  | Shell Services 闲置  | packages/core/event-bus/src/micro-app-messenger.ts:66 定义了 request/response 能力，Shell 与 10 个应用均无消费者；实际只有 shell→app 广播与 401 的 bone:auth:expired （ apiClient.ts:118–122 ）  | 微应用为拿身份/主题只能直读 window.__BONE_GLOBAL_CONTEXT__ ；qiankun 又禁用 localStorage 代理，导致应用直接读真实 token，边界模糊 
|  | 设计系统 / i18n 只做了一半  | packages/ui/design-system/src/index.ts:1–10 仅导出 tokens/theme/authority； ui/package.json 为 private:true, version:1.0.0 且 main 直指 TS 源码； colors 仅 1 个文件引用， designTokens/spacing/typography 业务代码 0 引用；只有 Shell 用 BoneAppProvider ，微应用 AppAntdProvider 硬编码 zhCN （如 bone-iam-app/.../AppAntdProvider.tsx:19–22 ）  | 10 个应用看着统一、实际主题与语言切换不同步；11 个 t() 调用集中在 system-app（445 处），其余 9 个应用 0 处 另有两处必须一并收口的假象： config/createMicroAppViteConfig.ts:28–91 与 src/qiankun-entry.ts 是死代码，但 index.html 的两种入口机制在 10 个应用里并存；前端架构文档写「strictStyleIsolation 已启用、prefetch: all」，代码实为 experimentalStyleIsolation:true, prefetch:false （ App.tsx:796–801 ）。规范与代码不一致会直接误导第 N 个应用的接入者。 

## 二、业界实践对标：平台外壳究竟该做什么 
来源以厂商官方页面为主；Salesforce 的应用管理器细节来自社区整理，已单独标注。所有实践都只取「可映射到 BONE 的机制」，不照搬产品形态。 
|  | 平台  | 关键做法  | 对 BONE 的直接启发 
|  | Salesforce Lightning App Launcher / App Manager；社区整理： salesforcefaqs.com 、 sfdxtalk.com  | 顶部九宫格 App Launcher 做跨应用切换；每个 App 由管理员配置导航项、品牌色、工具条；用户可在管理员设定的范围内个性化排序与临时标签，提供「重置为默认」；建议每应用 6–10 个核心项，共享 50 项上限；App 分为 standard / console 两种导航风格。 关键安全语义：在 AppMenu 里隐藏磁贴只是不展示，真正访问权由 Profile / PermissionSet 的 applicationVisibilities 决定。  | 补应用切换器 + 「管理员基线 + 用户个性化」两级导航；明确「隐藏入口 ≠ 撤销授权」；核心导航项控制在 10 个以内；工具条对应 BONE 的通知/待办；为理赔这类多案件并行场景保留 console 风格的可能 
|  | SAP Fiori launchpad Spaces & Pages 官方模型，经 developers.sap.com / SAP Help 二手整理核对  | Space（岗位工作区）→ Page（分区）→ Section/Tile；Tile 通过 语义对象 + 动作（semantic object / action）的 Target Mapping 解析到应用 URL，而不是硬编码链接；Business Catalog → Role → Space 形成授权链，页面编辑时做上下文检查（未授权目录的磁贴标记 out of context）；官方以 Spaces/Pages 取代已弃用的 Groups；建议每页磁贴 <30、一人一角色（persona）、设 Fiori CoE 统一治理；区分「可见性链」与「可启动链」。  | BONE 菜单节点升级为 appId + object + action + params 的意图描述；Shell 提供 intent 解析器而不是各应用裸拼 URL；菜单下发做租户/角色过滤，应用启动另做一次授权校验；建立平台侧「外壳治理 Owner」 
|  | Workday design.workday.com 官方首页与设计系统页  | 官方主张： “Tell us what you are trying to do. Not which menu, not which module. We will open the view.” ；Sana Canvas 设计系统以 tokens / 120+ components / patterns / guidelines 为底座，guidelines 明确包含 AI、内容、全球化；引用 Forrester 数据：大型组织平均运行 367 个软件应用，知识工作者约 30% 时间花在找数据上。  | 把现有 CommandPalette 从「菜单搜索」升级为「意图搜索」：输入目标，返回跨应用可执行动作；设计系统必须版本化并有 AI/全球化约定；多应用时代找入口的成本会成为主要摩擦 
|  | Microsoft Power Platform learn.microsoft.com/en-us/power-platform 官方  | 同一平台承载 Copilot Studio / Power Apps / Automate / BI / Pages，共享 Dataverse 与连接器；提供 CoE Starter Kit、ALM 指南和 Architecture Center，把「怎么建、怎么治理、怎么发布」做成平台级资产。  | 中台不仅给运行时能力，还要给「应用接入套件」：注册清单、脚手架、CoE 治理清单、发布流水线；这正对应上一轮报告里的 bone init app 与 N5 规范 
|  | Micro Frontends micro-frontends.org 官方站  | 五条核心原则：技术无关、隔离团队代码（不共享运行时/全局状态）、命名空间前缀、优先用浏览器原生事件而非自建全局 PubSub、保持韧性。  | 保留 qiankun 但收敛共享面： window.__BONE_GLOBAL_CONTEXT__ 只能是降级快照，不能当主 API；事件统一 bone:<appId>:* 命名空间；外壳挂掉单个应用应仍能渲染 共同规律：成熟平台都把「应用如何出现、如何被找到、如何被授权」做成 平台元数据 ，而不是散落在各应用代码里。BONE 的动态菜单已经走了半步，缺的是把应用清单和导航意图也纳入同一套元数据。 

## 三、目标设计：一个外壳、两级注册、三类契约、四层治理 

### 3.1 一个外壳：职责边界固定 
Shell 只做五件与业务无关的事： 身份与租户、全局体验（主题/语言/通知/搜索）、应用装载、跨应用导航、全局审计与遥测 。业务画面、业务状态机、业务规则一律留在 SaaS 应用内。判断标准：如果某个功能换一个 SaaS 应用仍然需要，它属于 Shell；否则属于应用。 

### 3.2 两级注册：应用注册表 + 导航工作区 

#### L1 应用 UI 注册清单（新增） 
新增 GET /api/v1/apps/ui-manifest ：仅要求已认证， 不要求 iam:apps:read （否则普通用户看不到应用），按租户与角色过滤；响应带 manifestVersion 供 Shell 缓存。数据落在 iam_app_ui_manifest （以 app_code 关联现有 ApplicationDTO.code ），不改现有 iam_app 的业务字段。 {
  "appId": "synap-claim",
  "code": "SCLAIM",
  "name": "智能理赔",
  "entry": "https://static.bone.local/sclaim/claim/index.html",
  "routeBase": "/sclaim/claim",
  "router": "browser",
  "contractVersion": "1.0",
  "themeTokenVersion": "1.2.0",
  "icon": "insurance",
  "capabilities": ["nav.intent", "notification.sink", "ai.tool"],
  "intents": [
    { "object": "Claim", "action": "display",
      "params": { "claimId": "id:[A-Za-z0-9_-]{1,64}" } }
  ],
  "visibleTo": { "tenants": "*", "roles": ["claim_user", "claim_admin"] },
  "healthCheck": "/api/v1/apps/sclaim/health"
} 
Shell 启动时拉清单，动态生成 microApps 与 activeRule ，删除 MICRO_APP_ROUTE_PREFIXES / MICRO_APP_BASES / isKnownMenuPath 特例 / 空路由占位中的硬编码。应用清单变更无需重新发 Shell。 

#### L2 导航与工作区注册（升级现有菜单） 
iam_menu 节点补四列： app_id 、 intent_object 、 intent_action 、 workspace （Space/Page 归属）、 personalizable 。沿用现有 /menus/current 的租户 + scopes 过滤（ MenuApplicationService.java:191–233 ），不另起一套。管理员维护基线导航项，用户只可排序/置顶自己有权限的项，并有「重置为默认」——即 Salesforce 的两级导航模型。 

### 3.3 三类契约 
|  | 契约  | 内容  | 替换现状 
|  | C1 装载契约 BoneMicroApp  | 统一 bootstrap/mount/unmount 与 props schema： {appId, tenantId, user, permissions, themeMode, locale, correlationId, contractVersion, services} 。删除 qiankun-entry.js 与 src/qiankun-entry.ts 两套入口，统一由 createQiankunViteConfig 产出。 themeMode 而非已解析的 theme ，让应用按同一 Token 版本自行解析。  | App.tsx:650–677 的 qiankun 一次性下发 + window.__BONE_GLOBAL_CONTEXT__ 补丁；两套入口机制 
|  | C2 导航契约 Intent  | Shell 暴露 bone.navigate({object, action, params, target:'self'|'tab', correlationId}) ；URL 表达统一为 /_intent/{object}/{action}?... ；Shell 按注册表解析目标应用与路由，参数按 manifest 的正则白名单校验，不合法则 fail-closed 并提示。深链刷新可复现，不依赖 sessionStorage 临时状态。  | 各应用裸拼 <a href> 、 commandItems.ts:82 硬编码理赔路径、只有理赔做对的 isSafeClaimId 
|  | C3 Shell Services  | navigation / notify / identity / telemetry / preferences / ai （发起工具调用并强制 HITL）。走 MicroAppMessenger 的 request/response，事件命名空间 bone:<appId>:* ；服务调用自动带 appId + correlationId 。微应用不再直读 token。  | 事件总线只做 shell→app 广播；微应用直读 window.__BONE_GLOBAL_CONTEXT__ 与真实 token 

### 3.4 四层治理：UI 一致性与安全边界 
视觉一致性 ： @bone/ui 从「TS 源码 + workspace alias」改为构建产物 + semver；Token 单一真源，所有应用必须使用 BoneAppProvider ；CI 门禁检查 Provider 接入、antd locale 跟随、Token 版本一致。 现状：11/11 声明依赖，但只有 Shell 用 Provider， designTokens 业务引用 0。 
路由隔离 ：注册表下发 routeBase 与 router 类型；过渡期允许理赔 BrowserRouter 与其余 HashRouter 并存，但新应用只能用一种，且不再在 Shell 写特例。事件命名空间 bone:<appId>:* 避免跨应用串扰。 
权限双链 ：可见性链（manifest.visibleTo + 菜单 scopes）决定「是否显示入口」；可启动链（后端 @PreAuthorize + 应用授权）决定「是否能执行」。两链独立校验，撤销授权后已打开页面再次请求即 403 并提示，不能靠隐藏菜单代替撤销。 
关联与回放 ：以网关 X-Trace-Id 为唯一 correlationId ，贯穿深链、通知、Shell Services 与 AI 工具调用；AI 内部 traceId 降为子 span，避免上一轮发现的「两套 ID 拼不回全链」。 

## 四、落地路线（每阶段都有可验证判据） 
|  | 阶段  | 动作  | 验收判据 
|  | P0 消歧 先做  | 删死入口与死 Vite 工厂；文档对齐 prefetch/strictStyleIsolation ；统一 themeMode 字段；拍板新应用路由策略。  | 两套入口机制归零；前端架构文档与 App.tsx:796–801 一致；不存在无法解释的 Shell 常量。 
|  | P1 注册与切换器  | iam_app_ui_manifest + /apps/ui-manifest ；Shell 动态装载；上线 App Switcher；接入应用授权。  | 新增一个应用 Shell 代码改动为 0；无 iam:apps:read 的普通用户能看到自己被授权的应用；隐藏应用后直达 URL 仍被后端拒绝。 
|  | P2 导航与服务  | Intent API + 深链白名单； MicroAppMessenger 接线为 Shell Services；命令面板升级为意图搜索；设计系统版本化与 Provider 门禁。  | 跨应用跳转可在 trace 中回放；深链刷新不丢上下文；主题/语言 11/11 应用同步且 antd locale 跟随；Token 版本一致率 100%。 
|  | P3 工作台与 AI  | Spaces/Pages 式岗位工作台与用户个性化；AI 助手侧栏接 MCP Tool（沿用上一轮 Tool 七要素与 HITL）；发布 CoE 接入清单。  | 首例 AI 经 HITL 完成跨应用动作且可回放；新应用接入只需清单 + 脚手架 + 菜单种子，无需手改 Shell / 门禁白名单。 

## 五、明确不做（反模式清单） 
不把 window.__BONE_GLOBAL_CONTEXT__ 当主 API——它只是 qiankun 首次下发的降级快照。 
不把全局事件总线当万能 RPC——无 request/response、无权限、无 trace，出问题无法回放。 
不把「菜单里看不到」当成「没有权限」——Salesforce 的教训是两件事。 
不允许两套入口机制 / 两套 Vite 工厂继续并存——新应用按旧模板复制就会继承坑。 
不允许裸拼跨应用 URL——参数必须走 manifest 白名单与 fail-closed。 
不允许应用自建 AppAntdProvider 硬编码 zhCN ——主题与语言必须从 Shell 契约派生。 
不允许 Token 只以 TS 源码共享、版本号恒为 1.0.0——无法做兼容性与回滚。 
不要求新应用手改 Shell 常量——漏改静默失效，这类事故仓库注释里已多次记录。 

## 五之二、平台基础能力整合：PaaS 自己的管理面 
中台要支撑多个 SaaS 应用，不能只给业务应用提供运行时能力，还必须把「平台自身怎么管」做成一等界面。本轮按 Salesforce Setup / App Manager / Permission Sets、SAP Fiori 的 Catalog → Role → Space 授权链、Power Platform 的 CoE 治理思路，把平台控制台补进 Demo。 
|  | 管理域  | 界面  | 业界依据  | BONE 落地约定 
|  | 身份与访问  | 用户管理、角色与权限集、租户管理  | Salesforce Permission Sets 可叠加到用户；Profile/Tab 可见性与应用分配分离；SAP 一人一业务角色（persona）  | 用户 → 角色 → 权限码 → 应用授权四层；租户切换仅平台管理员可用，切换后广播 bone:tenant:change 并 remount 微应用 
|  | 应用与导航  | 应用注册清单、菜单与 Space/Page  | Salesforce App Manager 配置导航项、工具条、用户 Profile 分配；SAP Target Mapping 用语义对象 + 动作解析入口  | L1 manifest 管 entry/routeBase/契约版本/Token 版本；L2 菜单节点带 appId + intent_object + intent_action + workspace ；管理员基线 + 用户置顶 
|  | 平台配置  | 设计系统 Token、错误码台账、配额与成本  | Workday Sana Canvas 的 tokens / components / guidelines；Power Platform 统一计量与治理  | Token 构建产物 + semver，接入门禁；错误码码表 + HTTP 映射 + 双语包三处必齐；配额权威态收口 bone-ai-app 
|  | 运维与审计  | Trace 回放  | Salesforce / SAP 的平台级审计与可追溯  | 以网关 X-Trace-Id 为唯一 correlationId，深链、通知、AI 工具调用共享同一链 关键联动：控制台里「撤销采购授权」会同步让应用切换器、意图搜索、深链直达全部失效；「隐藏理赔入口」只移除入口、权限仍有效。这两个开关把 Salesforce 的核心教训（隐藏磁贴不等于撤销访问权）做成了可操作的验证。 
交互原型已同步更新： outputs/BONE平台外壳UI衔接交互Demo-20261204.html （v2），新增平台控制台应用及 10 个治理页面；原业务应用与意图导航保持不变。 

## 五之三、菜单功能分类：哪些是基础功能，哪些跟 SaaS 应用走 
前面解决了「外壳怎么接应用」，这一节解决更前置的问题： 哪些功能属于平台，哪些属于产品 。分类不是为了好看，而是决定三件事——谁建设、谁发布、谁授权。按「必需性 → 复用度 → 领域语义 → 是否隐藏」四步判定，结果落在两个桶、四层。 
|  | 层级  | 归属桶  | 判定标准  | 实测条目  | 典型功能  | 建设 / 发布方 
|  | L0 平台内核  | 基础功能  | 所有 SaaS 必需；随平台发布；应用不可关闭  | 21  | 用户 / 角色 / 权限 / 租户 / 菜单 / 应用注册 / 审计 / 配置 / 字典 / 文件 / 通知 / 错误码 / 关联 ID  | 平台侧统一建设，平台发布门禁 
|  | L1 平台能力  | 被 ≥2 个应用复用，或有独立管理界面；按需开通  | 37  | 元数据建模 / 主数据 13 项 / 集成连接器 / 流程编排 / 工作流设计器 / 扩展管理 / 代码生成 / AI 网关·规则·RAG·Trace·HITL·Eval  | 平台侧建设，应用按 scope 申请；能力版本化 
|  | L2 业务应用  | SaaS 应用  | 单一业务域、有领域语义、可独立部署发布  | 42  | 智能理赔 20 项 / 采购协同 12 项 / 商务交易 8 项 / 费用报销 2 项  | 产品侧建设，应用发布门禁；菜单随产品走 
|  | L3 应用私有  | 隐藏路由 / 按钮级 / 应用内配置；不进全局菜单  | 12  | 理赔的 plan / liability / blind-labels / workbench / case / decision-graph / audit，以及补货管理、扩展沙箱、字段管理、模板向导  | 产品侧自管，平台只管权限码与审计 
取证口径 ：真实菜单树来自 scripts/migration/0024_seed_iam_menu_tree.sql （每租户 11 分组 + 62 目录菜单 + 57 按钮），叠加 0053/0063/0064/0067/0068/0070/0100/0134/0164 等业务种子；前端路由逐个比对 bone-frontend/apps/*/src/App.tsx 与 routes.tsx ，后端真源比对各 Controller 与 bone-init.sql 。完整 112 项逐条清单与证据字段在 Demo 的「平台控制台 → 菜单功能分类」页。 现状根因： iam_menu 表只有 id / tenant_id / name / parent_id / path / icon / order_no / permission / type， 没有 app_id 与 layer ； bone_application / bone_module 是另一套数据，与菜单树无外键。当前归属实际是「租户 × 权限码 × path 前缀」二维推断，所以分类只写在文档里不会生效。建议给菜单节点补 app_id / layer / intent_object / intent_action / workspace 五个字段，并让 L0/L1 种子变更走平台发布门禁、L2/L3 走应用发布门禁。 
与业界对齐 ：Salesforce 把 Setup（平台配置）与 App Navigation（应用导航）彻底分开，App Manager 只管应用自己的导航项与工具条；SAP Fiori 用 Catalog → Role → Space 把「能力目录」与「岗位工作区」分层；Power Platform 用 CoE 统一治理平台侧资产。BONE 的 L0/L1 对应前者，L2/L3 对应后者， 隐藏入口不等于撤销权限 这条映射在 Demo 里已做成可操作开关。 
交互原型同步升级到 v3： outputs/BONE平台外壳UI衔接交互Demo-20261204.html ，新增「菜单功能分类」页（四层卡片筛选、判定规则、112 项可搜索清单、逐项证据抽屉、11 个微应用全景），应用切换器也带上了层级标识。 

## 五之四、框架功能地图与多皮肤：让「怎么整合」看得见 
分类清单回答了「谁建设谁发布」，但用户更需要看到 每个功能到底怎么和现有框架接上 。v4 Demo 新增「框架功能地图」应用：把 112 项真实菜单按 13 个真实微应用/后端模块分组，逐项可点；点开后显示从菜单种子到业务实现的五步链路、真实契约字段、归属判定与界面预览。 
|  | 链路环节  | Demo 中展示的真实证据  | 当前缺口（真实标注，非模拟） 
|  | 01 菜单种子  | scripts/migration/ 下对应 INSERT 脚本（0024 / 0064 / 0100 / 0134 / 0164 等）  | — 
|  | 02 iam_menu 挂载  | tenant_id + path + permission 三元组；菜单按租户继承与 JWT scopes 双过滤  | 无 app_id / layer 列 ，无法表达归属 
|  | 03 Shell 拉取  | App.tsx:531 GET /menus/current ，失败不回退静态菜单  | 路由前缀映射仍硬编码在 App.tsx:266-281 / 695-771 
|  | 04 微应用装载  | qiankun activeRule + 各应用 src/App.tsx / routes.tsx 路由  | 仅后端能力（AI / 文件 / 通知 / 错误码）无前端菜单 
|  | 05 业务实现  | 真实 Controller 与前端页面路径，逐项列出  | 部分能力只有 Controller、无管理界面 
交互方式 ：九宫格第一个磁贴「框架功能地图」进入；左侧按真实微应用切换，每组下再按菜单分组列出功能；点击任一功能进入详情，可翻页、写 Trace、以 Intent 打开对应应用、跳到分类清单。深链格式 #/framework-map/<appId>/<index> ，刷新后自动恢复并校正归属应用。 多皮肤按 token 化实现：6 套皮肤（BONE 专业蓝 / 极夜深空 / 翡翠青 / 星云紫 / 暖砂 / 石墨灰）只切换语义 Token（背景、面板、文字、边框、主色、渐变、阴影），组件与业务代码零改动，切换后写入 localStorage 并广播 bone:preferences:change 。这与 Lightning Design System 的 design tokens、Workday Sana Canvas 的 tokens/components/guidelines、SAP Fiori 主题化是同一套思路——皮肤不是给单个页面换色，而是平台级体验契约。 
视觉层面同步升级：渐变品牌区与标题、卡片分层阴影、导航项左侧色条与微动效、指标卡顶部渐变、页面进入动画、链路五步的时间线式布局。深色皮肤（极夜 / 石墨）重新定义全部前景与面板变量，保证文字对比度而非简单反色。 
交互原型升级到 v4： outputs/BONE平台外壳UI衔接交互Demo-20261204.html 。已用无头浏览器验证功能地图、深链恢复、浅色与深色皮肤渲染，均无运行时错误。 

## 五之五、Demo 与 Agent 的交互设计：外壳如何「围着 Agent 转」 
前面的 Demo 解决了「人怎么用外壳」，这一节回答「 Agent 怎么用外壳、人怎么看着 Agent 用 」。这是中台与 Agent 深度连接的关键一公里：Agent 不能只会聊天，必须能调用工具、被观察、被打断、被追责。 

### 1. 协议分层（各管一段，不互相替代） 
|  | 协议 / 机制  | 管什么  | BONE 现状与取舍 
|  | MCP  | Agent ↔ 工具：工具发现与调用  | 全仓零实现；作为 P1 Tool 注册表的对外协议，优先落 tool calling 
|  | A2A  | Agent ↔ Agent：跨组织委派  | 零实现；无真实跨组织场景前暂缓，Demo 中明确标注「暂缓」 
|  | AG-UI  | Agent ↔ 前端：结构化事件流  | 本次新增 C4 契约；通过 @ag-ui/core SDK 消费，不手写 wire format 
|  | A2UI  | Agent 声明 UI 组件  | Agent 只声明 card 等受限组件，外壳用注册组件渲染，不执行 Agent 生成的代码 
AG-UI（CopilotKit 发起）已成为 Agent→前端事件流的事实标准，被 Microsoft Agent Framework、Google ADK、AWS Strands 等采用；A2UI 由 Google 于 2026 提出。二者与 MCP/A2A 互补而非竞争：MCP 管 Agent 能做什么，AG-UI 管用户看到什么。 

### 2. 事件模型：工具调用、审批、工件都是一等事件 
Demo 的「Agent 协作台」把一次会话渲染为结构化事件流，而不是聊天文本： agent.started → text.message → tool.started → tool.progress → tool.completed → approval.requested → approval.resolved → artifact.created → agent.completed 。每个事件携带稳定的 runId / timestamp / source / summary ；刻意不下发 chain-of-thought、完整 prompt 与凭据。这与 agentic UI 的实践一致： 没有可见的工具进度，用户就无法建立信任，也无法在中途干预 。 

### 3. 写操作闸门：prepare / commit 分离 风险操作分两步： prepare 只生成 diff 预览、零副作用； commit 必须经人工确认。Demo 中「审批 PO-2026-0888」走到 approval.requested 会暂停，展示状态变更 diff、confirmBy 与幂等键，提供「确认 / 修改参数 / 拒绝 / 转人工接手」四种处置。拒绝与转人工都产生审计事件且不写业务数据。人工接手保留会话、计划、已执行调用与部分产物（human handoff with state preserved），不丢上下文。 

### 4. 三种协作模式：只改变「何时打断」，不改变「是否可打断」 
|  | 模式  | Agent 行为  | 人的角色  | 适用场景 
|  | 人在环内 HITL  | 每个写操作暂停等待确认  | 逐步批准 / 改参 / 拒绝  | 资金、审批、生产变更 
|  | 人在环上 HOTL  | 自动推进，事件实时可见  | 监督仪表盘，随时打断  | 批量处理、运维 
|  | 目标委托 Delegation  | 后台执行，关键节点通知  | 给目标，完成后复核  | 长任务、报表 
无论哪种模式，写操作的人工闸门都存在；委托模式只是把它变成 异步审批闸门 ，而非取消。临时副本已用自动点击验证：发起任务后事件流推进到 approval.requested 并暂停；确认后依次出现 approval.resolved、artifact.created、agent.completed，审批卡消失，全程无运行时错误。 

### 5. 权限、幂等与回放 
权限继承 ：Agent 使用发起用户的 JWT（tenant / app / scopes），不共享 API Key、不提权；Tool 分 L1 公开 / L2 受控 / L3 敏感，L3 写操作还需目标应用 scope。 
工具七要素 ：名称、描述、输入 schema、权限级别、HITL 要求、审计绑定、幂等键——缺一即 CI 变红（Demo「工具注册表」页展示 5 个工具的完整契约）。 
唯一关联 ID ：Agent 事件复用网关 X-Trace-Id 为 correlationId，AI 内部 traceId 降为子 span，深链 / 通知 / 工具调用共享同一条链，可在 Trace 面板回放。 

### 6. 与仓库现状的差距（必须诚实标注） 
以上是 设计目标与可交互原型 ，不是已实现能力。仓库现状：全仓 Java 代码 tool_calls / McpServer / AgentCard 零命中； LlmRequest 仅 8 个字段、无 tools 维度；HITL 只在应用侧（synap-claim）有实现，中台没有统一事件层。因此落地顺序是：先给 bone-ai-gateway 加 tool calling 与结构化事件输出 → 接 AG-UI SDK 到外壳 → 再上 MCP Server；A2A 等真实跨组织委派出现再做。 
交互原型升级到 v5： outputs/BONE平台外壳UI衔接交互Demo-20261204.html （仍是唯一 Demo 文件，原地升级）。顶栏「Agent 协作」直达，九宫格也新增磁贴。 

## 六、待拍板（下一轮可直接按编号裁定） 
|  | #  | 待定项  | 建议默认值 
|  | 1  | 新应用路由策略：统一 BrowserRouter，还是保留 Hash 过渡？  | 新应用统一 BrowserRouter + basename；存量 9 个 Hash 应用不动，按退役节奏迁移 
|  | 2  | 注册清单落点：扩展 iam_app ，还是新建 iam_app_ui_manifest ？  | 新建关联表；业务应用信息与 UI 装载信息分离，避免影响现有权限模型 
|  | 3  | 导航个性化是否进入首期？  | 首期只做管理员基线 + 固定排序；用户个性化放 P3，避免权限与体验复杂度叠加 
|  | 4  | AI 助手入口与 MCP Tool 的联动时机  | 顺序：gateway 加 tool calling → AG-UI 事件流接外壳（五之五的 C4）→ MCP Server；A2A 暂缓。已在 v5 Demo 中给出可交互形态供确认 
|  | 9  | Agent↔前端事件层选型：AG-UI SDK 还是自建事件协议？  | 用 @ag-ui/core 等维护中的 SDK，不手写 wire format；C4 契约绑定 runId / correlationId，避免与 MCP 混淆 
|  | 10  | 写操作 HITL 的默认模式  | 默认 HITL（资金 / 审批 / 生产变更必须逐步确认）；HOTL 用于批量与运维；Delegation 保留异步审批闸门，不允许绕过 
|  | 5  | @bone/ui 是否独立版本发布？  | 是；先做构建产物 + semver，再做破坏性变更治理，否则 Token 一致率无法验收 
|  | 6  | i18n 是否全量 key 化？  | 新应用强制双包对齐；存量按「用户可见文案」优先级分批，先修 antd locale 不同步 
|  | 7  | 菜单归属是否落库（ iam_menu 增 app_id / layer / intent 字段）？  | 落库；L0/L1 的 app_id 为 null 且走平台发布门禁，L2/L3 必填 appId 且走应用发布门禁。不做则分类只能是文档约定，无法门禁化 
|  | 8  | 费用报销（仅 0068 种子、无独立应用）如何处理？  | 归 L2，由财务 SaaS 承接；未立项前保留菜单种子但关闭入口，避免出现「有菜单无页面」 
本报告为只读分析的交付物，未修改仓库代码、未提交、未推送。证据路径基于 2026-12-04 工作树；外部资料来源见第二节各行标注，Salesforce 细节为社区整理而非厂商原文，已在表中说明。 