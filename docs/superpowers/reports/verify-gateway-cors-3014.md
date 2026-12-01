# Verify 报告 · gateway-cors-3014

## 验证项与证据

| 项 | 命令 / 证据 | 结果 |
|---|---|---|
| 缺陷复现（修复前） | `curl -X OPTIONS http://127.0.0.1:8888/api/v1/iam/login -H "Origin: http://localhost:3014" ...` | 403；对照 3013 为 200 |
| 配置修复 | `bone-platform/bone-gateway/src/main/resources/application.yml` 补 3014 两种 host，并更新区间注释 | 已落盘 |
| 产物重建 | `mvn -o -q -pl bone-platform/bone-gateway -DskipTests -Dspotless.check.skip=true package` | jar 时间更新为 2026-11-30 13:25 |
| 网关重启 | 独立会话启动 8888，pid 15981，`/actuator/health` | 200 |
| CORS 复验 | 预检 3013 / 3014 / 127.0.0.1:3014 | 全部 200 |
| 登录冒烟 | `POST /api/v1/iam/login`（admin/123456，X-Tenant-Id: 0） | 200，`success=true` |
| Build 检查 | `comet guard gateway-cors-3014 build --apply -- bash -c <上述断言>` | ALL CHECKS PASSED — phase=verify |
| 启动日志 | 本次重启后的 gateway/masterdata/claim/procurement 日志 | 无应用启动失败；仅 Netty macOS 原生 DNS 库缺失的既有非阻断 WARN |

## 范围与偏差

- 仅修改网关本机 CORS 白名单，未改 API 契约、数据或依赖。
- `review_mode: off`（hotfix 默认），按配置跳过独立最终审查；验证方式为 light。
- 未处理网关配置键 `spring.cloud.gateway.globalcors.*` 的 Spring Cloud 弃用告警：属于独立配置迁移，不在本次缺陷范围。

## 结论

CORS 缺陷已消除，网关登录与各端口健康均正常。Verify 通过。
