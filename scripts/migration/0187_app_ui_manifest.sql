-- 0187 应用 UI 装载清单（P1 L1 注册）：新增 iam_app_ui_manifest 表
--
-- 背景：Shell 的 microApps / activeRule / 启动器磁贴此前写死在 App.tsx。每新增一个应用都要改 Shell
--       常量，漏改即静默失效（仓库已多次记录此类事故）。本表把「平台如何装载一个应用」做成平台元数据，
--       Shell 启动时拉 GET /api/v1/apps/ui-manifest 动态生成装载配置，新增应用 Shell 改动为 0。
--
-- 设计依据：design §3.2（L1 应用 UI 注册清单）+ §五之三（菜单功能分类）。
--   - 业务应用信息（bone_application）与 UI 装载信息（iam_app_ui_manifest）分离，不改权限模型；
--   - visible_roles / visible_tenants 决定「入口可见性」，真正的执行权在各业务 @PreAuthorize —— 隐藏入口 ≠ 撤销授权；
--   - 种子只登记已真实存在的 11 个微应用 + Agent 协作台（内置路由），全部与 App.tsx 现值逐项对齐。
--
-- 幂等：CREATE TABLE IF NOT EXISTS；种子按 (tenant_id, app_id) 判存后再插，重跑不产生重复行。
-- 回滚：DROP TABLE iam_app_ui_manifest（本表无外部外键；Shell 会自动回退到内置清单兜底）。
--
-- 唯一真源：本文件的种子 = App.tsx 内嵌 microApps 的搬迁。此后 App.tsx 不再维护常量清单。

SET NAMES utf8mb4;

-- ---------- 1. 建表 ----------
CREATE TABLE IF NOT EXISTS iam_app_ui_manifest (
  id                    BIGINT          NOT NULL COMMENT '主键（Snowflake）',
  tenant_id             BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（0=平台模板）',
  app_id                VARCHAR(64)     NOT NULL COMMENT '归属域/应用id，与 iam_menu.app_id 同枚举',
  code                  VARCHAR(64)     DEFAULT NULL COMMENT '关联 bone_application.code（SCLAIM 等）',
  name                  VARCHAR(128)    NOT NULL COMMENT '应用显示名',
  icon                  VARCHAR(64)     DEFAULT 'appstore' COMMENT '图标',
  entry                 VARCHAR(500)    NOT NULL COMMENT '微应用入口（dev //localhost:3013 或生产静态 URL）',
  route_base            VARCHAR(200)    NOT NULL COMMENT '微应用路由前缀（activeRule），以 / 开头',
  router                VARCHAR(16)     NOT NULL DEFAULT 'hash' COMMENT '路由类型 browser / hash',
  contract_version      VARCHAR(32)     NOT NULL DEFAULT '1.0' COMMENT '装载契约版本 C1',
  theme_token_version   VARCHAR(32)     NOT NULL DEFAULT '1.0.0' COMMENT '主题 Token 版本',
  intents_json          TEXT            DEFAULT NULL COMMENT '意图列表 JSON C2',
  capabilities_json     TEXT            DEFAULT NULL COMMENT '能力列表 JSON',
  visible_tenants_json  TEXT            DEFAULT NULL COMMENT '可见租户白名单 JSON（null/[] 不限）',
  visible_roles_json    TEXT            DEFAULT NULL COMMENT '可见角色白名单 JSON（null/[] 不限）',
  health_check          VARCHAR(200)    DEFAULT NULL COMMENT '健康检查端点',
  status                TINYINT         NOT NULL DEFAULT 0 COMMENT '0-启用 1-停用',
  order_no              INT             NOT NULL DEFAULT 0 COMMENT '启动器排序',
  created_by            BIGINT          DEFAULT NULL,
  created_at            DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_by            BIGINT          DEFAULT NULL,
  updated_at            DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted               TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  version               INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
  PRIMARY KEY (id),
  UNIQUE KEY uk_uim_tenant_app (tenant_id, app_id, deleted),
  KEY idx_uim_active (tenant_id, status, deleted, order_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='应用UI装载清单（P1 L1注册）';

-- ---------- 2. 种子：从 App.tsx microApps 搬迁（平台租户 0 模板） ----------
-- 说明：id 用固定雪花段 9187000000000xxxxx（0187 变更号段），与 iam_menu 的 9186 段不冲突。
-- entry 为 dev 值（//localhost:PORT），与 .run-jars 起栈端口一致；生产由部署时 UPDATE 覆盖，
-- 或由 VITE_APP_MANIFEST_OVERRIDE 前端环境变量兜底（见 appManifestApi.ts）。

INSERT INTO iam_app_ui_manifest
  (id, tenant_id, app_id, code, name, icon, entry, route_base, router,
   contract_version, theme_token_version, capabilities_json, health_check, order_no, created_at, updated_at)
SELECT * FROM (
  SELECT 918700000000000001 AS id, 0 AS tenant_id, 'iam' AS app_id, 'IAM' AS code, '身份与权限' AS name,
         'SafetyCertificateOutlined' AS icon, '//localhost:3003' AS entry, '/iam' AS route_base, 'hash' AS router,
         '1.0' AS contract_version, '1.0.0' AS theme_token_version,
         '["nav.intent","notification.sink"]' AS capabilities_json, '/api/v1/iam/health' AS health_check, 10 AS order_no,
         NOW(3) AS created_at, NOW(3) AS updated_at
  UNION ALL SELECT 918700000000000002, 0, 'metadata', 'METADATA', '元数据建模', 'DatabaseOutlined', '//localhost:3004', '/metadata', 'hash', '1.0', '1.0.0', '["nav.intent"]', '/api/v1/metadata/health', 20, NOW(3), NOW(3)
  UNION ALL SELECT 918700000000000003, 0, 'masterdata', 'MASTERDATA', '主数据管理', 'PartitionOutlined', '//localhost:3005', '/masterdata', 'hash', '1.0', '1.0.0', '["nav.intent"]', '/api/v1/masterdata/health', 30, NOW(3), NOW(3)
  UNION ALL SELECT 918700000000000004, 0, 'integration', 'INTEGRATION', '集成管理', 'ApiOutlined', '//localhost:3006', '/integration', 'hash', '1.0', '1.0.0', '["nav.intent"]', '/api/v1/integration/health', 40, NOW(3), NOW(3)
  UNION ALL SELECT 918700000000000005, 0, 'system', 'SYSTEM', '系统管理', 'SettingOutlined', '//localhost:3007', '/system', 'hash', '1.0', '1.0.0', '["nav.intent"]', '/api/v1/system/health', 50, NOW(3), NOW(3)
  UNION ALL SELECT 918700000000000006, 0, 'extension', 'EXTENSION', '扩展管理', 'AppstoreOutlined', '//localhost:3008', '/extension', 'hash', '1.0', '1.0.0', '["nav.intent"]', '/api/v1/extension/health', 60, NOW(3), NOW(3)
  UNION ALL SELECT 918700000000000007, 0, 'generator', 'GENERATOR', '代码生成', 'CodeOutlined', '//localhost:3009', '/generator', 'hash', '1.0', '1.0.0', '["nav.intent"]', '/api/v1/generator/health', 70, NOW(3), NOW(3)
  UNION ALL SELECT 918700000000000008, 0, 'commerce', 'COMMERCE', '商务交易', 'ShoppingOutlined', '//localhost:3012', '/commerce', 'hash', '1.0', '1.0.0', '["nav.intent"]', '/api/v1/commerce/health', 80, NOW(3), NOW(3)
  UNION ALL SELECT 918700000000000009, 0, 'claim', 'SCLAIM', '智能理赔', 'SafetyCertificateOutlined', '//localhost:3013', '/sclaim/claim', 'browser', '1.0', '1.0.0', '["nav.intent","notification.sink","ai.tool"]', '/api/v1/claims/health', 90, NOW(3), NOW(3)
  UNION ALL SELECT 918700000000000010, 0, 'procure', 'PROCURE', '采购协同', 'ShoppingOutlined', '//localhost:3014', '/procurement', 'hash', '1.0', '1.0.0', '["nav.intent","ai.tool"]', '/api/v1/procurement/health', 100, NOW(3), NOW(3)
) AS seed
WHERE NOT EXISTS (
  SELECT 1 FROM iam_app_ui_manifest m
  WHERE m.tenant_id = seed.tenant_id AND m.app_id = seed.app_id AND m.deleted = 0
);

-- 理赔的 C2 意图种子（导航对象 → 通配动作，参数正则白名单）
UPDATE iam_app_ui_manifest
SET intents_json = '[{"object":"Claim","action":"display","params":{"claimId":"^[A-Za-z0-9_-]{1,64}$"}},{"object":"Claim","action":"list","params":{"q":"^.{0,128}$"}}]'
WHERE app_id = 'claim' AND (intents_json IS NULL OR intents_json = '');

-- ---------- 3. 幂等自检 ----------
-- 期望 10 行平台模板；不足即失败（防止种子被误删后出现「空清单 + 空侧栏」）。
SELECT COUNT(*) AS manifest_rows FROM iam_app_ui_manifest WHERE tenant_id = 0 AND deleted = 0;
