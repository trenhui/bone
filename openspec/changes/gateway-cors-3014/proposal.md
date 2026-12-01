## Why

采购微应用 `bone-procurement-app` 运行在 3014，前端代理把 `/api` 指向网关 8888；网关 CORS 白名单只登记到 3013，导致该应用的预检请求返回 403。症状是页面能打开，但所有接口被浏览器跨域拦截。

## What Changes

- 在网关 CORS `allowedOrigins` 中补登记 `http://localhost:3014` 与 `http://127.0.0.1:3014`。
- 同步注释中的端口区间为 3000–3014，避免后续再次漏登。
- 重建网关并重启，用 curl 预检验证 3014 与 3013 均返回 200。

## Capabilities

### New Capabilities

无

### Modified Capabilities

无（仅修正网关本机开发 CORS 白名单，不改变 API 契约；`.openspec.yaml` 设置 `skip_specs: true`）

## Impact

- 配置：`bone-platform/bone-gateway/src/main/resources/application.yml`
- 运行时：网关 8888 需重建并重启
- 风险：只扩大本机开发源站白名单，不触及生产来源；无接口、数据或依赖变更
