# 网关采购前端 CORS 白名单修复

## 方案

在 `application.yml` 的 `spring.cloud.gateway.globalcors.cors-configurations.[/**].allowedOrigins` 中，紧随 3013 之后加入 3014 的 localhost 与 127.0.0.1 两种写法，并把注释里的区间说明从 3000–3013 更新为 3000–3014。保持现有 key 形态不变，避免同时引入 Spring Cloud Gateway 新配置键的迁移风险。

## 取舍

- 不采用网关全局放通：`allowedOrigins` 按前缀白名单维护，是全站接口的安全边界；只为实际存在的 3014 微应用开口。
- 不改用新配置键：`spring.cloud.gateway.server.webflux.*` 的迁移涉及整套 CORS/路由配置，超出本次缺陷范围。

## 验证

反馈回路为一条 curl 预检命令：对 `http://127.0.0.1:8888/api/v1/iam/login` 发 `OPTIONS`，带 `Origin: http://localhost:3014`。修复前 403、修复后 200；同时复核 3013 仍为 200，并做一次网关登录冒烟。
