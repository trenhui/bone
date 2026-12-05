-- ============================================================
-- Bone 数据库初始化脚本（最终版）
-- 规范: doc/architecture/数据库开发规范.md
-- 使用: mysql -u root -p < bone-init.sql
-- 说明: 本文件是**当前全量结构**（含 CREATE DATABASE / USE）。
--       新环境 = 本文件（结构）+ 种子（数据），两步都要走，只灌本文件会得到一个「有表没数据」的空壳：
--         mysql -u root -p < bone-init.sql
--         mysql -u root -p bone < scripts/seed/bootstrap/10_bootstrap_seed.sql
--       本文件自带**最小引导数据**（admin 账号 / 默认租户 / 内置角色 / 基础权限 / 系统配置），
--       保证「灌完能登录」；但**菜单树、完整权限点、字典**在种子里，缺了的表现是：
--       登录后侧栏空白、下拉无值、部分接口 403（菜单按 permission 过滤，码不在持有集即被剪掉）。
--       种子由 scripts/seed-bootstrap.py 生成，幂等（REPLACE INTO），可重复执行；
--       它与本文件的基础权限有重叠，重复灌入不会产生重复行。
--       已经存在的旧库不走全量重建，而是按 scripts/migration/migration-manifest.json
--       的 order 应用增量并由 scripts/migrate.py 记账（账本表 schema_migration_journal）。
--       内部开发库仍可 DROP DATABASE 后全量重建——重建后账本随之清空，需重跑一次
--       `python3 scripts/migrate.py --baseline` 才可以继续用 --status 判断待办。
--       重新生成本文件时请排除 schema_migration_journal：那是**环境状态**，不是结构。
--
--       文件末尾「6. 迁移并入的结构」是托管区块：由 scripts/sync-init-from-live.py 从活库导出，
--       内容 = 迁移脚本建过且已落地的表（wf_* 工作流、t_claim_* 理赔、meta_* 运行时等）。
--       该区块禁止手工编辑——`sync-init-from-live.py --check` 会逐字节比对，改了即红。
-- ============================================================

CREATE DATABASE IF NOT EXISTS bone
    DEFAULT CHARACTER SET utf8mb4
    DEFAULT COLLATE utf8mb4_unicode_ci;
USE bone;

-- 确保连接字符集正确，防止中文乱码
SET NAMES utf8mb4;
SET CHARACTER SET utf8mb4;
SET character_set_connection=utf8mb4;

-- ============================================================
-- 1. IAM
-- ============================================================

DROP TABLE IF EXISTS iam_refresh_token;
DROP TABLE IF EXISTS iam_policy;
DROP TABLE IF EXISTS iam_account_role;
DROP TABLE IF EXISTS iam_role_permission;
DROP TABLE IF EXISTS iam_audit_settings;
DROP TABLE IF EXISTS iam_audit_log;
DROP TABLE IF EXISTS iam_account;
DROP TABLE IF EXISTS iam_role;
DROP TABLE IF EXISTS iam_permission;
DROP TABLE IF EXISTS iam_tenant;

CREATE TABLE iam_tenant (
    id                  BIGINT          NOT NULL COMMENT '租户主键（Snowflake）',
    name                VARCHAR(200)    NOT NULL COMMENT '租户名称',
    code                VARCHAR(50)     NOT NULL COMMENT '租户编码',
    level               TINYINT         NOT NULL DEFAULT 0 COMMENT '租户等级',
    status              TINYINT         NOT NULL DEFAULT 1 COMMENT '状态',
    admin_email         VARCHAR(200)    NOT NULL COMMENT '管理员邮箱',
    max_accounts        INT             DEFAULT NULL COMMENT '账号配额上限，NULL=不限制',
    max_roles           INT             DEFAULT NULL COMMENT '角色配额上限，NULL=不限制',
    allocated_accounts  INT             NOT NULL DEFAULT 0 COMMENT '已分配账号数（配额核算，避免 count 全表）',
    allocated_roles     INT             NOT NULL DEFAULT 0 COMMENT '已分配角色数（配额核算，避免 count 全表）',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_iam_tenant_code (code, deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='租户表';

CREATE TABLE iam_account (
    id                  BIGINT          NOT NULL COMMENT '账户主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    username            VARCHAR(100)    NOT NULL COMMENT '用户名',
    password_hash       VARCHAR(255)    NOT NULL COMMENT '密码哈希（BCrypt）',
    email               VARCHAR(200)    NOT NULL DEFAULT '' COMMENT '邮箱',
    phone               VARCHAR(20)     DEFAULT NULL COMMENT '手机号',
    real_name           VARCHAR(100)    DEFAULT NULL COMMENT '真实姓名',
    avatar_url          VARCHAR(500)    DEFAULT NULL COMMENT '头像URL',
    dept_id             BIGINT          DEFAULT NULL COMMENT '归属部门ID（主部门，跨聚合只存ID不级联）',
    manager_id          BIGINT          DEFAULT NULL COMMENT '直属主管账户ID（审批流 LINE_MANAGER 策略的数据源，跨聚合只存ID不级联）',
    status              TINYINT         NOT NULL DEFAULT 1 COMMENT '0-禁用 1-启用 2-锁定',
    is_admin            TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否管理员',
    last_login_at       DATETIME(3)     DEFAULT NULL COMMENT '最后登录时间',
    last_login_ip       VARCHAR(50)     DEFAULT NULL COMMENT '最后登录IP',
    login_fail_count    SMALLINT        NOT NULL DEFAULT 0 COMMENT '连续登录失败次数',
    locked_at        DATETIME(3)     DEFAULT NULL COMMENT '锁定截止时间',
    password_updated_at      DATETIME(3)     DEFAULT NULL COMMENT '密码最后修改时间',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_iam_account_username (tenant_id, username, deleted),
    KEY idx_iam_account_tenant (tenant_id),
    KEY idx_iam_account_dept (dept_id),
    KEY idx_iam_account_manager (manager_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='IAM账户';

CREATE TABLE iam_role (
    id                  BIGINT          NOT NULL COMMENT '角色主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(100)    NOT NULL COMMENT '角色名称',
    code                VARCHAR(100)    NOT NULL COMMENT '角色编码',
    type                TINYINT         NOT NULL DEFAULT 1 COMMENT '0-系统 1-自定义',
    description         VARCHAR(500)    DEFAULT NULL COMMENT '角色描述',
    parent_role_id      BIGINT          DEFAULT NULL COMMENT '父角色ID',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_iam_role_code (tenant_id, code, deleted),
    KEY idx_iam_role_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='IAM角色';

CREATE TABLE iam_permission (
    id                  BIGINT          NOT NULL COMMENT '权限主键（Snowflake）',
    code                VARCHAR(200)    NOT NULL COMMENT '权限编码',
    name                VARCHAR(200)    NOT NULL COMMENT '权限名称',
    resource_type       VARCHAR(50)     NOT NULL DEFAULT '' COMMENT '资源类型',
    resource_path       VARCHAR(500)    NOT NULL DEFAULT '' COMMENT '资源路径',
    action              VARCHAR(50)     NOT NULL DEFAULT '' COMMENT '操作',
    parent_id           BIGINT          DEFAULT NULL COMMENT '父权限ID',
    type                VARCHAR(50)     NOT NULL DEFAULT 'OPERATION' COMMENT '权限类型',
    sort_order          INT             NOT NULL DEFAULT 0 COMMENT '排序',
    description         VARCHAR(500)    DEFAULT NULL COMMENT '描述',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_iam_permission_code (code, deleted),
    KEY idx_iam_permission_resource (resource_type, resource_path(100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='IAM权限';

CREATE TABLE iam_account_role (
    id                  BIGINT          NOT NULL COMMENT '关联主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    account_id          BIGINT          NOT NULL COMMENT '账户ID',
    role_id             BIGINT          NOT NULL COMMENT '角色ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_iam_account_role (account_id, role_id),
    KEY idx_iam_account_role_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='账户角色关联';

CREATE TABLE iam_role_permission (
    id                  BIGINT          NOT NULL COMMENT '关联主键（Snowflake）',
    role_id             BIGINT          NOT NULL COMMENT '角色ID',
    permission_id       BIGINT          NOT NULL COMMENT '权限ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_iam_role_permission (role_id, permission_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='角色权限关联';

CREATE TABLE iam_audit_log (
    id                  BIGINT          NOT NULL COMMENT '审计主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    user_id             BIGINT          DEFAULT NULL COMMENT '操作用户ID',
    operation           VARCHAR(50)     NOT NULL COMMENT '操作类型',
    resource_id         VARCHAR(100)    DEFAULT NULL COMMENT '资源ID',
    resource_type       VARCHAR(50)     DEFAULT NULL COMMENT '资源类型',
    ip                  VARCHAR(45)     DEFAULT NULL COMMENT '操作IP',
    user_agent          VARCHAR(255)    DEFAULT NULL COMMENT '用户代理',
    parameters          TEXT            DEFAULT NULL COMMENT '请求参数',
    result              TEXT            DEFAULT NULL COMMENT '操作结果',
    duration            INT             DEFAULT NULL COMMENT '耗时毫秒',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_iam_audit_user_time (user_id, created_at),
    KEY idx_iam_audit_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='IAM审计日志';

CREATE TABLE iam_audit_settings (
    id                      BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id               BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    retention_days          INT             NOT NULL DEFAULT 30 COMMENT '日志保留天数',
    auto_archive_enabled    TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否自动归档',
    archive_after_days      INT             NOT NULL DEFAULT 15 COMMENT '归档阈值天数',
    storage_type            VARCHAR(32)     NOT NULL DEFAULT 'DATABASE' COMMENT '存储类型',
    worm_enabled            TINYINT(1)      NOT NULL DEFAULT 0 COMMENT 'WORM 合规',
    created_at              DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at              DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    version                 INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_iam_audit_settings_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='IAM 审计策略配置';

CREATE TABLE iam_policy (
    id                  BIGINT          NOT NULL COMMENT '策略主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    code                VARCHAR(100)    NOT NULL COMMENT '策略编码',
    name                VARCHAR(200)    NOT NULL COMMENT '策略名称',
    resource_type       VARCHAR(50)     NOT NULL COMMENT '资源类型',
    resource_path       VARCHAR(500)    NOT NULL COMMENT '资源路径',
    action              VARCHAR(50)     NOT NULL COMMENT '操作',
    `condition`         JSON            NOT NULL COMMENT 'SpEL条件',
    effect              VARCHAR(10)     NOT NULL DEFAULT 'ALLOW' COMMENT 'ALLOW/DENY',
    priority            INT             NOT NULL DEFAULT 0 COMMENT '优先级',
    is_enabled          TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用',
    description         VARCHAR(500)    DEFAULT NULL COMMENT '描述',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_iam_policy_code (tenant_id, code),
    KEY idx_iam_policy_resource (resource_type, resource_path(100), action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='ABAC策略表';

CREATE TABLE iam_refresh_token (
    id                  BIGINT          NOT NULL COMMENT '令牌主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL COMMENT '租户ID',
    account_id          BIGINT          NOT NULL COMMENT '账户ID',
    token_hash          VARCHAR(255)    NOT NULL COMMENT '令牌哈希',
    expires_at          DATETIME(3)     NOT NULL COMMENT '过期时间',
    is_revoked          TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否撤销',
    replaced_by         VARCHAR(255)    DEFAULT NULL COMMENT '替换令牌哈希',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_iam_refresh_token_hash (token_hash),
    KEY idx_iam_refresh_account (account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='刷新令牌表';

CREATE TABLE iam_dept (
    id                  BIGINT          NOT NULL COMMENT '部门主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(200)    NOT NULL COMMENT '部门名称',
    parent_id           BIGINT          DEFAULT NULL COMMENT '父部门ID',
    leader_id           BIGINT          DEFAULT NULL COMMENT '部门负责人账户ID（审批流 DEPT_HEAD 策略的数据源，跨聚合只存ID不级联）',
    order_no            INT             NOT NULL DEFAULT 0 COMMENT '排序',
    status              TINYINT         NOT NULL DEFAULT 1 COMMENT '状态 0-停用 1-启用',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_iam_dept_tenant (tenant_id),
    KEY idx_iam_dept_parent (parent_id),
    KEY idx_iam_dept_leader (leader_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='IAM部门';

CREATE TABLE iam_menu (
    id                  BIGINT          NOT NULL COMMENT '菜单主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(200)    NOT NULL COMMENT '菜单名称',
    parent_id           BIGINT          DEFAULT NULL COMMENT '父菜单ID',
    path                VARCHAR(500)    DEFAULT NULL COMMENT '路由路径',
    icon                VARCHAR(200)    DEFAULT NULL COMMENT '图标',
    order_no            INT             NOT NULL DEFAULT 0 COMMENT '排序',
    permission          VARCHAR(200)    DEFAULT NULL COMMENT '权限标识',
    app_id              VARCHAR(64)     DEFAULT NULL COMMENT '归属域（iam/system/metadata/masterdata/integration/extension/generator/ai/claim/procure/commerce/expense/infra）',
    layer               VARCHAR(4)      DEFAULT NULL COMMENT '归属层级 L0 平台内核 / L1 平台能力 / L2 业务应用 / L3 应用私有',
    workspace           VARCHAR(64)     DEFAULT NULL COMMENT '岗位工作区（SAP Fiori Space），一个 Space 可聚合多应用功能',
    intent_object       VARCHAR(64)     DEFAULT NULL COMMENT '语义导航对象（C2 Intent 契约解析键）',
    intent_action       VARCHAR(32)     DEFAULT NULL COMMENT '语义导航动作（display/list/create/approve/adjust）',
    type                TINYINT         NOT NULL DEFAULT 1 COMMENT '类型 0-目录 1-菜单 2-按钮',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_iam_menu_tenant (tenant_id),
    KEY idx_iam_menu_parent (parent_id),
    KEY idx_iam_menu_ws (tenant_id, workspace, type, deleted),
    KEY idx_iam_menu_cls (tenant_id, layer, app_id, deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='IAM菜单';

-- 应用 UI 装载清单（P1 L1 注册，迁移 0187 同批）：Shell 拉 /api/v1/apps/ui-manifest 动态装载微应用。
-- 业务应用信息(bone_application) 与 UI 装载信息分离；隐藏入口 ≠ 撤销授权（可见性链不承载权限码）。
CREATE TABLE IF NOT EXISTS iam_app_ui_manifest (
  id                    BIGINT          NOT NULL COMMENT '主键（Snowflake）',
  tenant_id             BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（0=平台模板）',
  app_id                VARCHAR(64)     NOT NULL COMMENT '归属域/应用id，与 iam_menu.app_id 同枚举',
  code                  VARCHAR(64)     DEFAULT NULL COMMENT '关联 bone_application.code',
  name                  VARCHAR(128)    NOT NULL COMMENT '应用显示名',
  icon                  VARCHAR(64)     DEFAULT 'appstore' COMMENT '图标',
  entry                 VARCHAR(500)    NOT NULL COMMENT '微应用入口',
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

-- BONE_IAM_DEMO_PASSWORD_ACK: 演示账号 admin / tenant_admin 默认口令为 123456（仅开发/CI 允许；生产须改密，登录时 requirePasswordChange 会强制提示）
INSERT INTO iam_account (id, tenant_id, username, password_hash, email, real_name, status, is_admin)
VALUES (1, 0, 'admin', '$2a$10$nZLjv4A8i.Q64tYZxrXVTuPQJ.g337OkdOx8rAKnKJL3a2dqdKR8q', 'admin@bone.com', '系统管理员', 1, 1);

-- 演示租户 + 租户管理员（详设 §2.9）：平台管理员(tenant 0) 与租户管理员(tenant 1001) 双视角
INSERT INTO iam_tenant (id, name, code, level, status, admin_email)
VALUES (1001, '演示租户', 'DEMO', 0, 1, 'tenant_admin@bone.demo');

INSERT INTO iam_role (id, tenant_id, name, code, type, description)
VALUES
    (1, 0, '超级管理员', 'SUPER_ADMIN', 0, '平台超级管理员'),
    (2, 0, '普通用户', 'USER', 1, '普通用户'),
    (3, 1001, '租户管理员', 'TENANT_ADMIN_demo', 1, '演示租户内置管理员角色（创建租户时自动初始化）');

INSERT INTO iam_account (id, tenant_id, username, password_hash, email, real_name, status, is_admin)
VALUES (2, 1001, 'tenant_admin', '$2a$10$nZLjv4A8i.Q64tYZxrXVTuPQJ.g337OkdOx8rAKnKJL3a2dqdKR8q', 'tenant_admin@bone.demo', '租户管理员', 1, 0);

INSERT INTO iam_account_role (id, tenant_id, account_id, role_id)
VALUES (1, 0, 1, 1), (2, 1001, 2, 3);

-- 租户管理员角色绑定租户域权限（应用/账号/角色/组织/菜单/审计；不含平台域：permissions/tenants/sessions）
INSERT INTO iam_role_permission (id, role_id, permission_id)
VALUES
    (26, 3, 1), (27, 3, 2), (28, 3, 3), (29, 3, 4),
    (30, 3, 22), (31, 3, 23), (32, 3, 24), (33, 3, 25),
    (34, 3, 12), (35, 3, 13), (38, 3, 26), (39, 3, 27);

INSERT INTO iam_permission (id, code, name, resource_type, resource_path, action, type, sort_order, description)
VALUES
    (1, 'iam:accounts:read', 'IAM-账号查看', 'iam', 'accounts', 'read', 'OPERATION', 10, '平台权限目录'),
    (2, 'iam:accounts:write', 'IAM-账号维护', 'iam', 'accounts', 'write', 'OPERATION', 20, NULL),
    (3, 'iam:roles:read', 'IAM-角色查看', 'iam', 'roles', 'read', 'OPERATION', 30, NULL),
    (4, 'iam:roles:write', 'IAM-角色维护', 'iam', 'roles', 'write', 'OPERATION', 40, NULL),
    (5, 'iam:permissions:read', 'IAM-权限查看', 'iam', 'permissions', 'read', 'OPERATION', 50, NULL),
    (6, 'iam:permissions:write', 'IAM-权限维护', 'iam', 'permissions', 'write', 'OPERATION', 60, NULL),
    (7, 'metadata:read', '元数据-读', 'metadata', '*', 'read', 'OPERATION', 70, 'deprecated 别名：映射 metadata:model:read / metadata:runtime:read（2a §4.3）'),
    (8, 'metadata:write', '元数据-写', 'metadata', '*', 'write', 'OPERATION', 80, 'deprecated 别名：映射 metadata:model:write / metadata:runtime:write'),
    (19, 'metadata:publish', '元数据-发布', 'metadata', '*', 'publish', 'OPERATION', 85, 'catalog 实体 publish；G4 发布包落地后由 metadata:release:create/approve 取代'),
    (55, 'metadata:model:read', '元数据-建模查看', 'metadata', 'model', 'read', 'OPERATION', 71, '实体/字段/关系/物理结构查看（G5 拆分）'),
    (56, 'metadata:model:write', '元数据-建模维护', 'metadata', 'model', 'write', 'OPERATION', 81, '建模写：实体/字段/关系 CRUD 与发布（G5 拆分；受应用角色约束 G1②）'),
    (57, 'metadata:runtime:read', '元数据-运行时查看', 'metadata', 'runtime', 'read', 'OPERATION', 72, '模式 B 业务记录查看（运营台）'),
    (58, 'metadata:runtime:write', '元数据-运行时维护', 'metadata', 'runtime', 'write', 'OPERATION', 82, '模式 B 业务记录 CRUD（运营台；建模权限已剥离）'),
    (59, 'metadata:template:read', '元数据-模板查看', 'metadata', 'template', 'read', 'OPERATION', 73, '平台模型模板与版本查看（G3）'),
    (60, 'metadata:template:write', '元数据-模板维护', 'metadata', 'template', 'write', 'OPERATION', 83, '平台模型模板维护与实例化（G3）'),
    (9, 'extension:points:read', '扩展点-读', 'extension', 'points', 'read', 'OPERATION', 90, NULL),
    (10, 'extension:points:write', '扩展点-写', 'extension', 'points', 'write', 'OPERATION', 100, NULL),
    (11, 'extension:plugins:deploy', '插件-部署', 'extension', 'plugins', 'deploy', 'OPERATION', 110, NULL),
    (64, 'extension:plugins:read', '插件-查看', 'extension', 'plugins', 'read', 'OPERATION', 111, '5a G3 权限分层'),
    (65, 'extension:plugins:write', '插件-维护', 'extension', 'plugins', 'write', 'OPERATION', 112, '插件元数据 CRUD；与部署分权（5a G3）'),
    (66, 'extension:plugins:bind', '插件-绑定', 'extension', 'plugins', 'bind', 'OPERATION', 113, '绑定/解绑扩展点（5a G3）'),
    (67, 'extension:runtime:publish', '运行时-生效', 'extension', 'runtime', 'publish', 'OPERATION', 114, 'publish-runtime 生效切换；与部署分权 SoD（5a G3）'),
    (68, 'extension:observe:read', '观测-查看', 'extension', 'observe', 'read', 'OPERATION', 115, '执行日志/审计/概览/依赖图查看（5a G3）'),
    (69, 'extension:marketplace:install', '市场-安装', 'extension', 'marketplace', 'install', 'OPERATION', 116, '市场插件安装（5a G5）'),
    (70, 'extension:marketplace:manage', '市场-管理', 'extension', 'marketplace', 'manage', 'OPERATION', 117, '市场目录运营（5a G3；目录管理 API 落地后启用）'),
    (12, 'iam:audit:read', 'IAM-审计查看', 'iam', 'audit', 'read', 'OPERATION', 120, NULL),
    (13, 'iam:audit:write', 'IAM-审计设置', 'iam', 'audit', 'write', 'OPERATION', 130, NULL),
    (14, 'iam:tenants:read', 'IAM-租户查看', 'iam', 'tenants', 'read', 'OPERATION', 140, NULL),
    (15, 'iam:tenants:write', 'IAM-租户维护', 'iam', 'tenants', 'write', 'OPERATION', 150, NULL),
    (16, 'iam:sessions:read', 'IAM-会话查看', 'iam', 'sessions', 'read', 'OPERATION', 160, '查看 refresh token 在线会话'),
    (17, 'iam:sessions:write', 'IAM-会话吊销', 'iam', 'sessions', 'write', 'OPERATION', 170, '强制下线/吊销 refresh token'),
    (18, 'sys:console:read', 'SYS-控制台查看', 'system', 'console', 'read', 'OPERATION', 180, '查看平台概览/服务状态/关键指标/快捷操作'),
    (20, 'order:orders:read', '订单-查看', 'order', 'orders', 'read', 'OPERATION', 190, 'bone-blueprint 订单查询（样板 scope 示范）'),
    (21, 'order:orders:write', '订单-维护', 'order', 'orders', 'write', 'OPERATION', 200, 'bone-blueprint 下单/取消/发货/送达'),
    (28, 'order:payment:read', '支付单查询', 'API', '/api/v1/payments', 'read', 'OPERATION', 205, 'bone-blueprint 支付单查询/回调查看'),
    (29, 'order:payment:write', '支付单发起/退款', 'API', '/api/v1/payments', 'write', 'OPERATION', 210, 'bone-blueprint 发起支付/退款/回调'),
    (100, 'commerce:channel:read', '渠道-查看', 'commerce', 'channel', 'read', 'OPERATION', 500, '多渠道交易域（bone-blueprint 渠道/商品/库存/发货）'),
    (101, 'commerce:channel:write', '渠道-维护', 'commerce', 'channel', 'write', 'OPERATION', 501, '多渠道交易域（bone-blueprint 渠道/商品/库存/发货）'),
    (102, 'commerce:product:read', '渠道商品-查看', 'commerce', 'product', 'read', 'OPERATION', 502, '多渠道交易域（bone-blueprint 渠道/商品/库存/发货）'),
    (103, 'commerce:product:write', '渠道商品-上架/下架', 'commerce', 'product', 'write', 'OPERATION', 503, '多渠道交易域（bone-blueprint 渠道/商品/库存/发货）'),
    (104, 'commerce:inventory:read', '库存-查看', 'commerce', 'inventory', 'read', 'OPERATION', 504, '多渠道交易域（bone-blueprint 渠道/商品/库存/发货）'),
    (105, 'commerce:inventory:write', '库存-入库/预留', 'commerce', 'inventory', 'write', 'OPERATION', 505, '多渠道交易域（bone-blueprint 渠道/商品/库存/发货）'),
    (106, 'commerce:shipment:read', '发货物流-查看', 'commerce', 'shipment', 'read', 'OPERATION', 506, '多渠道交易域（bone-blueprint 渠道/商品/库存/发货）'),
    (107, 'commerce:shipment:write', '发货物流-发货/签收', 'commerce', 'shipment', 'write', 'OPERATION', 507, '多渠道交易域（bone-blueprint 渠道/商品/库存/发货）'),
    (108, 'commerce:channel-buyer:read', '渠道买家映射-查看', 'commerce', 'channel-buyer', 'read', 'OPERATION', 508, '多渠道交易域（渠道买家↔内部客户映射/待绑定清单）'),
    (109, 'commerce:channel-buyer:write', '渠道买家映射-绑定/改绑/解绑', 'commerce', 'channel-buyer', 'write', 'OPERATION', 509, '多渠道交易域（改绑影响历史订单客户归属，需单独授权）'),
    (110, 'commerce:broadcast:read', '库存广播任务-查看', 'commerce', 'broadcast', 'read', 'OPERATION', 510, '多渠道交易域（Outbox 投递状态/失败清单）'),
    (111, 'commerce:broadcast:write', '库存广播任务-重试/手动推送', 'commerce', 'broadcast', 'write', 'OPERATION', 511, '多渠道交易域（重试会真实调用渠道接口并消耗配额）'),
    (22, 'iam:depts:read', 'IAM-组织查看', 'iam', 'depts', 'read', 'OPERATION', 220, '组织机构树查看（DeptController @PreAuthorize）'),
    (23, 'iam:depts:write', 'IAM-组织维护', 'iam', 'depts', 'write', 'OPERATION', 220, '组织机构新建/编辑/删除'),
    (24, 'iam:menus:read', 'IAM-菜单查看', 'iam', 'menus', 'read', 'OPERATION', 230, '菜单树/当前用户菜单查看'),
    (25, 'iam:menus:write', 'IAM-菜单维护', 'iam', 'menus', 'write', 'OPERATION', 240, '菜单新建/编辑/删除'),
    (26, 'iam:apps:read', 'IAM-应用查看', 'iam', 'apps', 'read', 'OPERATION', 250, '应用列表/详情/成员查看（AppController @PreAuthorize）'),
    (27, 'iam:apps:write', 'IAM-应用维护', 'iam', 'apps', 'write', 'OPERATION', 260, '应用新建/编辑/删除/成员授权'),
    (40, 'masterdata:entities:read', '主数据-实体查看', 'masterdata', 'entities', 'read', 'OPERATION', 300, '主数据实体/域视图查看'),
    (41, 'masterdata:entities:write', '主数据-实体维护', 'masterdata', 'entities', 'write', 'OPERATION', 310, '实体创建/治理等级/责任归口'),
    (42, 'masterdata:records:read', '主数据-记录查看', 'masterdata', 'records', 'read', 'OPERATION', 320, '记录列表/详情/版本历史'),
    (43, 'masterdata:records:write', '主数据-记录维护', 'masterdata', 'records', 'write', 'OPERATION', 330, '记录创建/修改/提交/发布/导入'),
    (44, 'masterdata:records:approve', '主数据-记录审批', 'masterdata', 'records', 'approve', 'OPERATION', 340, '审批通过/驳回（SoD：不得自审）'),
    (113, 'masterdata:entities:approve', '主数据-实体审批', 'masterdata', 'entities', 'approve', 'OPERATION', 315, '实体审批通过/驳回（SoD：不得自审，与 records:approve 同构，UC-MD-T7）'),
    (45, 'masterdata:categories:read', '主数据-分类查看', 'masterdata', 'categories', 'read', 'OPERATION', 350, '分类树/记录归类查看'),
    (46, 'masterdata:categories:write', '主数据-分类维护', 'masterdata', 'categories', 'write', 'OPERATION', 360, '分类树维护/记录归类'),
    (47, 'masterdata:templates:read', '主数据-模板查看', 'masterdata', 'templates', 'read', 'OPERATION', 370, '域模板与版本查看'),
    (48, 'masterdata:templates:write', '主数据-模板维护', 'masterdata', 'templates', 'write', 'OPERATION', 380, '域模板维护/发版（平台域）'),
    (49, 'masterdata:templates:instantiate', '主数据-模板实例化', 'masterdata', 'templates', 'instantiate', 'OPERATION', 390, '从模板实例化主数据实体（租户）'),
    (50, 'masterdata:subscriptions:write', '主数据-订阅维护', 'masterdata', 'subscriptions', 'write', 'OPERATION', 400, '订阅申请/批准/撤销'),
    (51, 'masterdata:quality:write', '主数据-质量治理', 'masterdata', 'quality', 'write', 'OPERATION', 410, '质检任务/规则/整改工单维护'),
    (52, 'masterdata:reference:read', '主数据-参考数据查看', 'masterdata', 'reference', 'read', 'OPERATION', 420, '参考数据值域/值查看'),
    (53, 'masterdata:reference:write', '主数据-参考数据维护', 'masterdata', 'reference', 'write', 'OPERATION', 430, '参考数据值域/值维护'),
    (54, 'masterdata:governance:write', '主数据-治理操作', 'masterdata', 'governance', 'write', 'OPERATION', 440, '治理角色指派/订阅批准/漂移处置/反馈处理'),
    (61, 'sys:config:write', 'SYS-配置维护', 'system', 'config', 'write', 'OPERATION', 450, '全局系统配置写（平台域；ConfigController @PreAuthorize）'),
    (62, 'sys:dict:write', 'SYS-字典维护', 'system', 'dicts', 'write', 'OPERATION', 460, '全局字典写（平台域；DictController @PreAuthorize）'),
    (63, 'sys:schedule:write', 'SYS-调度维护', 'system', 'schedule-tasks', 'write', 'OPERATION', 470, '定时任务维护/启停/立即执行（平台域；ScheduleTaskController @PreAuthorize）'),
    (85, 'sys:log:write', 'SYS-日志维护', 'system', 'logs', 'write', 'OPERATION', 480, '日志创建/导出（平台域；LogController @PreAuthorize）'),
    -- ===== 2026-10-03 授权缺口收敛：新增 12 个权限码 =====
    (71, 'masterdata:standards:write', '主数据-数据标准维护', 'masterdata', 'standards', 'write', 'OPERATION', 445,
     '数据标准创建/修改/删除（平台治理面，不授予租户管理员；与 masterdata:reference:* 是父子资源非同义）'),
    (72, 'integration:flows:read', '集成-流程读', 'integration', 'flows', 'read', 'OPERATION', 500, '集成流程列表/详情/版本查看'),
    (73, 'integration:flows:write', '集成-流程写', 'integration', 'flows', 'write', 'OPERATION', 510,
     '集成流程增删改/测试/启停（FlowController @PreAuthorize）'),
    (74, 'integration:connectors:read', '集成-连接器读', 'integration', 'connectors', 'read', 'OPERATION', 520, '连接器列表/详情查看'),
    (75, 'integration:connectors:write', '集成-连接器写', 'integration', 'connectors', 'write', 'OPERATION', 530,
     '连接器增删改/测试/启停（ConnectorController @PreAuthorize）'),
    (76, 'integration:executions:write', '集成-执行触发', 'integration', 'executions', 'write', 'OPERATION', 540,
     '触发执行/重试（两者共用 ExecuteFlowApplicationService，权限边界一致故不拆码）'),
    (77, 'generator:templates:write', '代码生成-模板维护', 'generator', 'templates', 'write', 'OPERATION', 600, '代码模板增删改/发布'),
    (78, 'generator:datasources:write', '代码生成-数据源维护', 'generator', 'datasources', 'write', 'OPERATION', 610,
     '数据源增删改/连接测试（不涉及改表结构）'),
    (79, 'generator:datasources:sync', '代码生成-数据源同步', 'generator', 'datasources', 'sync', 'OPERATION', 620,
     '表元数据同步/存量列回填：**只读源库不执行 DDL**（loadTables 而非 execute），但会**整表覆盖**'
     'gen_column_metadata（removeByTableMetadataId + batchInsert），手工加的列映射会丢失，属破坏性写入；不授予租户管理员'),
    (80, 'generator:codegen:write', '代码生成-任务提交', 'generator', 'codegen', 'write', 'OPERATION', 630, '提交代码生成任务/快捷生成'),
    (81, 'generator:admin:write', '代码生成-管理操作', 'generator', 'admin', 'write', 'OPERATION', 640,
     '批量改实体名等管理动作；跨实体批量影响，不授予租户管理员'),
    (82, 'file:objects:write', '文件-对象写入', 'file', 'objects', 'write', 'OPERATION', 700,
     '文件上传/删除（租户前缀已由 FileObjectKeyGenerator 强制；**必须授予所有活跃角色**，否则附件类功能全 403'),
    (83, 'sys:alert:read', 'SYS-告警查看', 'system', 'alert', 'read', 'OPERATION', 490, '告警规则/事件查看（平台级表但非任何人可读）'),
    (88, 'sys:ops:execute', 'SYS-运维高危动作', 'system', 'ops', 'execute', 'OPERATION', 495,
     '部署/升级/重启/关停平台实例（SystemController 运维端点；当前恒501 未实现，**预挂门禁**以防实现时漏授权；'
     '误调用直接终止运行中的服务，爆炸半径最大，只授超管不授租户管理员'),
    (84, 'sys:alert:write', 'SYS-告警维护', 'system', 'alert', 'write', 'OPERATION', 491, '告警规则维护/事件上报/标记解决'),
    -- ===== 2026-10-27 工作流设计器 =====
    -- id 避开 0059 已占用的 114-119（理赔域），否则增量脚本会撞主键。
    -- wf_process_def 带 tenant_id ⇒ 流程定义是租户域资产，故用独立 workflow 域，不挂 sys:（平台域）。
    (120, 'workflow:definitions:read', '工作流-定义查看', 'workflow', 'definitions', 'read', 'OPERATION', 760,
     '定义总览/草稿/版本/校验/试运行（WorkflowDesignerController 读端点；后端由 WorkflowDesignerAuthorizer 判权）'),
    (121, 'workflow:definitions:write', '工作流-定义维护', 'workflow', 'definitions', 'write', 'OPERATION', 770,
     '保存草稿/丢弃/发布/上下线（写路径审计列 X-Operator-Id 必填；发布 fail-closed）');

INSERT INTO iam_role_permission (id, role_id, permission_id)
VALUES
    (1, 1, 1), (2, 1, 2), (3, 1, 3), (4, 1, 4), (5, 1, 5), (6, 1, 6),
    (7, 1, 7), (8, 1, 8), (9, 1, 9), (10, 1, 10), (11, 1, 11),
    (12, 1, 12), (13, 1, 13), (14, 1, 14), (15, 1, 15),
    (16, 1, 16), (17, 1, 17), (18, 1, 18), (19, 1, 19),
    (20, 1, 20), (21, 1, 21), (22, 1, 22), (23, 1, 23),
    (90, 1, 28), (91, 1, 29),
    (24, 1, 24), (25, 1, 25), (36, 1, 26), (37, 1, 27),
    (75, 1, 55), (76, 1, 56), (77, 1, 57), (78, 1, 58), (79, 1, 59), (80, 1, 60),
    (40, 1, 40), (41, 1, 41), (42, 1, 42), (43, 1, 43), (44, 1, 44), (114, 1, 113),
    (45, 1, 45), (46, 1, 46), (47, 1, 47), (48, 1, 48), (49, 1, 49),
    (50, 1, 50), (51, 1, 51), (52, 1, 52), (53, 1, 53), (54, 1, 54),
    (60, 3, 40), (61, 3, 41), (62, 3, 42), (63, 3, 43), (64, 3, 44), (115, 3, 113),
    (65, 3, 45), (66, 3, 46), (67, 3, 47), (68, 3, 49),
    (70, 3, 50), (71, 3, 51), (72, 3, 52), (73, 3, 53), (74, 3, 54),
    -- G5 元数据建模/运行时/模板查看拆分：租户管理员绑定（template:write 属平台域不绑）
    (81, 3, 55), (82, 3, 56), (83, 3, 57), (84, 3, 58), (85, 3, 59);
-- SYS 平台域写码绑定超管（61/62/63；租户管理员不绑——全局表写属平台域）
INSERT INTO iam_role_permission (id, role_id, permission_id)
VALUES (86, 1, 61), (87, 1, 62), (88, 1, 63), (89, 1, 64),
    (300, 1, 100), (301, 1, 101), (302, 1, 102), (303, 1, 103), (304, 1, 104), (305, 1, 105), (306, 1, 106), (307, 1, 107);

-- ===== 2026-10-03 新增 12 个权限码的角色绑定 =====
-- 超管（role 1）全绑71-82：写端点挂了这些码，超管必须持码否则 403。
INSERT INTO iam_role_permission (id, role_id, permission_id)
VALUES (92, 1, 71), (93, 1, 72), (94, 1, 73), (95, 1, 74), (96, 1, 75), (97, 1, 76),
       (98, 1, 77), (99, 1, 78), (100, 1, 79), (101, 1, 80), (102, 1, 81), (103, 1, 82),
       (110, 1, 83), (111, 1, 84),
       -- 88 = sys:ops:execute（部署/升级/重启/关停）：爆炸半径最大，只授超管。
       -- **不绑租户管理员**（与 71/77-81 同理，理由见 TenantAdminBootstrapSupport javadoc）。
       (112, 1, 88);

-- ===== 2026-10-27 工作流设计器两码的角色绑定 =====
-- 超管（role 1）与租户管理员（role 3）都绑：流程定义是租户域资产（wf_process_def.tenant_id），
-- 租户管理员应当能设计本租户的审批流；与 TenantAdminBootstrapSupport.TENANT_ADMIN_PERMISSION_CODES 严格一致。
INSERT INTO iam_role_permission (id, role_id, permission_id)
VALUES (316, 1, 120), (317, 1, 121),
       (318, 3, 120), (319, 3, 121);

-- 租户管理员（role 3）：与 TenantAdminBootstrapSupport.TENANT_ADMIN_PERMISSION_CODES 严格一致。
-- 授予 72-76（集成：租户自有资产，运营必需）+ 82（文件上传：附件/头像功能依赖）。
-- 不授予 71（数据标准=跨租户契约，平台治理面）、77-81（generator=改真实库结构/批量改名，爆炸半径超出单租户）。
INSERT INTO iam_role_permission (id, role_id, permission_id)
VALUES (104, 3, 72), (105, 3, 73), (106, 3, 74), (107, 3, 75), (108, 3, 76), (109, 3, 82);

-- ============================================================
-- 2. System
-- ============================================================

DROP TABLE IF EXISTS sys_alert_event;
DROP TABLE IF EXISTS sys_alert_rule;
DROP TABLE IF EXISTS sys_log;
DROP TABLE IF EXISTS sys_dict;
DROP TABLE IF EXISTS sys_schedule_task;
DROP TABLE IF EXISTS sys_config;

CREATE TABLE sys_config (
    id                  BIGINT          NOT NULL COMMENT '配置主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    config_key          VARCHAR(100)    NOT NULL COMMENT '配置键',
    config_value        TEXT            NOT NULL COMMENT '配置值',
    description         VARCHAR(255)    DEFAULT NULL COMMENT '配置描述',
    config_type         VARCHAR(20)     NOT NULL COMMENT 'SYSTEM/SERVICE/FEATURE',
    encrypted           TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否加密存储',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_sys_config_key (tenant_id, config_key, deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统配置';

CREATE TABLE sys_config_history (
    id          BIGINT          NOT NULL COMMENT '历史记录主键（Snowflake）',
    tenant_id   BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    config_id   BIGINT          NOT NULL COMMENT '配置ID',
    config_key  VARCHAR(100)    NOT NULL COMMENT '配置键',
    old_value   TEXT            DEFAULT NULL COMMENT '变更前配置值',
    new_value   TEXT            DEFAULT NULL COMMENT '变更后配置值',
    change_type VARCHAR(20)     NOT NULL COMMENT 'CREATE/UPDATE',
    operator    VARCHAR(100)    DEFAULT NULL COMMENT '操作人（审计占位）',
    event_id    VARCHAR(36)     DEFAULT NULL COMMENT '幂等事件ID（事件重放去重，R7）',
    created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '变更时间',
    PRIMARY KEY (id),
    KEY idx_sys_config_history_config (config_id),
    KEY idx_sys_config_history_time (created_at),
    UNIQUE KEY uk_sys_config_history_event (event_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统配置变更历史';

CREATE TABLE sys_log (
    id                  BIGINT          NOT NULL COMMENT '日志主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    level               VARCHAR(20)     NOT NULL COMMENT 'ERROR/WARN/INFO/DEBUG/TRACE',
    service             VARCHAR(100)    NOT NULL COMMENT '服务名称',
    content             TEXT            NOT NULL COMMENT '日志内容',
    trace_id            VARCHAR(100)    DEFAULT NULL COMMENT '追踪ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_sys_log_level (level),
    KEY idx_sys_log_service (service),
    KEY idx_sys_log_trace (trace_id),
    KEY idx_sys_log_time (created_at),
    KEY idx_sys_log_tenant_time (tenant_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统日志';

CREATE TABLE sys_dict (
    id                  BIGINT          NOT NULL COMMENT '字典主键（分布式ID）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    type                VARCHAR(50)     NOT NULL COMMENT '字典类型（DictType 枚举名）',
    type_name           VARCHAR(100)    DEFAULT NULL COMMENT '类型名称',
    code                VARCHAR(100)    DEFAULT NULL COMMENT '字典编码',
    label               VARCHAR(100)    DEFAULT NULL COMMENT '字典显示名',
    value               VARCHAR(255)    DEFAULT NULL COMMENT '字典值',
    sort                INT             DEFAULT 0 COMMENT '排序',
    status              INT             NOT NULL DEFAULT 1 COMMENT '状态（1=启用 0=禁用）',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_sys_dict_type (type),
    KEY idx_sys_dict_code (code),
    KEY idx_sys_dict_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统字典（v1 扁平模型，已下线，保留仅供迁移；新代码请用 sys_dict_type + sys_dict_item）';

-- 字典类型（定义层）：设计见 doc/design/modules/7a. 数据字典模块详细设计方案.md
CREATE TABLE sys_dict_type (
    id                  BIGINT          NOT NULL COMMENT '类型主键（分布式ID）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（0=平台级，全租户可见）',
    code                VARCHAR(64)     NOT NULL COMMENT '值域编码，如 sys_status',
    name                VARCHAR(100)    NOT NULL COMMENT '值域名称',
    category            VARCHAR(20)     NOT NULL DEFAULT 'LIST' COMMENT '值域分类（ENUM/LIST/CASCADE）',
    module_code         VARCHAR(64)     DEFAULT NULL COMMENT '归属模块（system/masterdata/metadata...）',
    enum_class          VARCHAR(255)    DEFAULT NULL COMMENT '绑定的 Java 枚举全限定名（category=ENUM 必填）',
    max_depth           INT             NOT NULL DEFAULT 0 COMMENT 'CASCADE 层级上限（0=不限）',
    value_type          VARCHAR(20)     NOT NULL DEFAULT 'STRING' COMMENT '值的技术类型（STRING/INT/DECIMAL/BOOLEAN，SAP Domain 口径）',
    value_regex         VARCHAR(255)    DEFAULT NULL COMMENT '值格式正则（为空不校验）',
    code_segments       VARCHAR(64)     DEFAULT NULL COMMENT '层级编码分段，如 2,2,2（GB/T 2260 风格：由编码前缀推导父级）',
    description         VARCHAR(255)    DEFAULT NULL COMMENT '用途说明',
    builtin             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '平台内置（禁删、code 禁改）',
    editable            TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '租户是否可改其项',
    sort                INT             NOT NULL DEFAULT 0 COMMENT '排序',
    status              INT             NOT NULL DEFAULT 1 COMMENT '状态（1=启用 0=禁用）',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_dict_type (tenant_id, code, deleted),
    KEY idx_dict_type_module (tenant_id, module_code, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='字典类型';

-- 字典项（值层 · 扁平）：父子关系不落在本表，见 sys_dict_hierarchy
-- 租户级行按 code 覆盖同名平台行
CREATE TABLE sys_dict_item (
    id                  BIGINT          NOT NULL COMMENT '字典项主键（分布式ID）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（0=平台项；>0=租户覆盖项/自有项）',
    type_code           VARCHAR(64)     NOT NULL COMMENT '所属字典类型编码',
    code                VARCHAR(100)    NOT NULL COMMENT '项编码（ENUM 类即枚举常量名）',
    label               VARCHAR(100)    NOT NULL COMMENT '显示名（默认语言）',
    value               VARCHAR(255)    DEFAULT NULL COMMENT '业务值（可与 code 不同）',
    enum_name           VARCHAR(100)    DEFAULT NULL COMMENT '绑定枚举常量名（ENUM 类冗余，便于反查）',
    tag_type            VARCHAR(20)     NOT NULL DEFAULT 'default' COMMENT '展示语义（default/info/success/warning/error）',
    i18n_key            VARCHAR(128)    DEFAULT NULL COMMENT '前端静态语言包键（服务端译文见 sys_dict_item_text）',
    external_code       VARCHAR(100)    DEFAULT NULL COMMENT '外部标准码（GB/T 2260 / ISO 4217，仅用于对接）',
    effective_from      DATETIME(3)     DEFAULT NULL COMMENT '生效开始时间（为空=不限；Oracle 时间有效性）',
    effective_to        DATETIME(3)     DEFAULT NULL COMMENT '生效结束时间（为空=不限）',
    is_default          TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否该类型默认项',
    sort                INT             NOT NULL DEFAULT 0 COMMENT '排序',
    status              INT             NOT NULL DEFAULT 1 COMMENT '状态（1=启用 0=禁用）',
    description         VARCHAR(255)    DEFAULT NULL COMMENT '备注',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_dict_item (tenant_id, type_code, code, deleted),
    KEY idx_dict_item_type (tenant_id, type_code, sort)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='字典项';

-- 层级关系（可插拔：同一值域可有多套层级视图，SAP hierarchy / SKOS broader 风格）
CREATE TABLE sys_dict_hierarchy (
    id                  BIGINT          NOT NULL COMMENT '主键（分布式ID）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    type_code           VARCHAR(64)     NOT NULL COMMENT '所属字典类型编码',
    hierarchy_code      VARCHAR(64)     NOT NULL DEFAULT 'DEFAULT' COMMENT '层级视图编码（DEFAULT 为默认视图）',
    code                VARCHAR(100)    NOT NULL COMMENT '子节点编码（引用 sys_dict_item.code）',
    parent_code         VARCHAR(100)    DEFAULT NULL COMMENT '父节点编码（NULL=根）',
    path                VARCHAR(512)    NOT NULL COMMENT '物化路径，如 /GD/GZ/（子树按前缀匹配，避免递归）',
    level               INT             NOT NULL DEFAULT 1 COMMENT '深度（根=1），供 max_depth 校验与前端缩进',
    sort                INT             NOT NULL DEFAULT 0 COMMENT '同级排序',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_dict_hierarchy (tenant_id, type_code, hierarchy_code, code, deleted),
    KEY idx_dict_hierarchy_parent (tenant_id, type_code, hierarchy_code, parent_code),
    KEY idx_dict_hierarchy_path (tenant_id, type_code, hierarchy_code, path)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='字典层级关系';

-- 字典项译文（SAP T005T / Oracle _TL 风格：值语言无关，译文按 (code, language) 存）
CREATE TABLE sys_dict_item_text (
    id                  BIGINT          NOT NULL COMMENT '主键（分布式ID）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    type_code           VARCHAR(64)     NOT NULL COMMENT '所属字典类型编码',
    code                VARCHAR(100)    NOT NULL COMMENT '字典项编码',
    language            VARCHAR(16)     NOT NULL COMMENT '语言标签（zh-CN / en-US …）',
    label               VARCHAR(100)    NOT NULL COMMENT '该语言下的显示名',
    description         VARCHAR(255)    DEFAULT NULL COMMENT '该语言下的说明',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_dict_item_text (tenant_id, type_code, code, language, deleted),
    KEY idx_dict_item_text_lang (tenant_id, type_code, language)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='字典项多语言译文';

CREATE TABLE sys_schedule_task (
    id                  BIGINT          NOT NULL COMMENT '任务主键（分布式ID）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(100)    NOT NULL COMMENT '任务名称',
    cron                VARCHAR(100)    DEFAULT NULL COMMENT 'Cron 表达式',
    handler             VARCHAR(255)    DEFAULT NULL COMMENT '任务处理器',
    status              VARCHAR(20)     NOT NULL DEFAULT 'DISABLED' COMMENT '任务状态（TaskStatus 枚举名）',
    last_run_at         DATETIME(3)     DEFAULT NULL COMMENT '上次执行时间',
    next_run_at         DATETIME(3)     DEFAULT NULL COMMENT '下次执行时间',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_sys_schedule_status (status),
    KEY idx_sys_schedule_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统定时任务';

CREATE TABLE sys_schedule_task_log (
    id                  BIGINT          NOT NULL COMMENT '记录主键（分布式ID）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    task_id             BIGINT          NOT NULL COMMENT '定时任务ID',
    task_name           VARCHAR(100)    NOT NULL COMMENT '执行时任务名称快照',
    handler             VARCHAR(255)    DEFAULT NULL COMMENT '执行时处理器bean名快照',
    trigger_type        VARCHAR(20)     NOT NULL DEFAULT 'CRON' COMMENT '触发方式（CRON/MANUAL）',
    run_status          VARCHAR(20)     NOT NULL COMMENT '执行结果（SUCCESS/FAILED）',
    started_at          DATETIME(3)     NOT NULL COMMENT '开始时间',
    finished_at         DATETIME(3)     DEFAULT NULL COMMENT '结束时间',
    duration_ms         BIGINT          DEFAULT NULL COMMENT '耗时（毫秒）',
    message             VARCHAR(1000)   DEFAULT NULL COMMENT '失败异常摘要（成功为空）',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_sched_log_task (task_id, created_at),
    KEY idx_sched_log_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='定时任务执行记录';

CREATE TABLE sys_alert_rule (
    id                  BIGINT          NOT NULL COMMENT '规则主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(100)    NOT NULL COMMENT '规则名称',
    description         VARCHAR(255)    DEFAULT NULL COMMENT '规则描述',
    metric_name         VARCHAR(100)    NOT NULL COMMENT '指标名称',
    threshold_value     DECIMAL(20,4)   NOT NULL COMMENT '阈值',
    alert_level         VARCHAR(20)     NOT NULL COMMENT 'CRITICAL/WARNING/INFO',
    notification_channels JSON          DEFAULT NULL COMMENT '通知渠道',
    enabled             TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_sys_alert_rule_metric (metric_name),
    KEY idx_sys_alert_rule_level (alert_level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='告警规则';

CREATE TABLE sys_alert_event (
    id                  BIGINT          NOT NULL COMMENT '事件主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    rule_id             BIGINT          NOT NULL COMMENT '告警规则ID',
    rule_name           VARCHAR(100)    DEFAULT NULL COMMENT '规则名称',
    alert_level         VARCHAR(20)     NOT NULL COMMENT '告警级别',
    metric_name         VARCHAR(100)    NOT NULL COMMENT '指标名称',
    current_value       DECIMAL(20,4)   NOT NULL COMMENT '当前值',
    threshold_value     DECIMAL(20,4)   NOT NULL COMMENT '阈值',
    message             VARCHAR(500)    NOT NULL COMMENT '告警消息',
    status              VARCHAR(20)     NOT NULL DEFAULT 'TRIGGERED' COMMENT 'TRIGGERED/RESOLVED',
    resolved_at         DATETIME(3)     DEFAULT NULL COMMENT '恢复时间',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_sys_alert_event_rule (rule_id),
    KEY idx_sys_alert_event_status (status),
    KEY idx_sys_alert_event_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='告警事件';

-- ------------------------------------------------------------
-- 2.1 System 演示种子数据（MVP-09：配置管理 / 监控告警页面开箱即有内容）
--
-- 背景：此前 sys_config / sys_alert_rule 仅有表结构、零数据，前端「系统 / 配置管理」
-- 与「系统 / 监控告警」打开即为空列表，详情页（/system/config/{id}、/system/alert/rules/{id}）
-- 取不到真实 id，MVP 验收无法演示。此处补齐最小演示集，按唯一键幂等。
-- ------------------------------------------------------------
INSERT INTO sys_config (id, tenant_id, config_key, config_value, description, config_type, encrypted)
VALUES
    (1, 0, 'platform.name', 'Bone Platform', '平台显示名称', 'SYSTEM', 0),
    (2, 0, 'feature.runtime.crud', 'true', '模式B运行时动态 CRUD 总开关', 'FEATURE', 0),
    (3, 0, 'feature.metadata.eav', 'false', 'EAV 扩展字段实验特性（MVP 默认关闭）', 'FEATURE', 0),
    (4, 0, 'service.metadata.timeout-ms', '3000', '元数据服务调用超时（毫秒）', 'SERVICE', 0)
ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), description = VALUES(description);

INSERT INTO sys_alert_rule (id, tenant_id, name, description, metric_name, threshold_value, alert_level, notification_channels, enabled)
VALUES
    (1, 0, 'CPU 使用率过高', 'CPU 使用率持续高于阈值时触发', 'cpu.usage', 85.0000, 'CRITICAL', '["CONSOLE"]', 1),
    (2, 0, 'API 错误率过高', '网关 API 错误率高于阈值时触发', 'api.error_rate', 5.0000, 'WARNING', '["CONSOLE"]', 1)
ON DUPLICATE KEY UPDATE name = VALUES(name), threshold_value = VALUES(threshold_value);

-- ============================================================
-- 3. Integration（对齐 bone-platform/bone-integration 领域模型）
-- ============================================================

DROP TABLE IF EXISTS int_flow_connection;
DROP TABLE IF EXISTS int_flow_node;
DROP TABLE IF EXISTS int_execution_log;
DROP TABLE IF EXISTS int_dead_letter;
DROP TABLE IF EXISTS int_template;
DROP TABLE IF EXISTS int_flow;
DROP TABLE IF EXISTS int_outbox;
DROP TABLE IF EXISTS int_connector;

CREATE TABLE int_connector (
    id                  BIGINT          NOT NULL COMMENT '连接器主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(100)    NOT NULL COMMENT '连接器名称',
    type                VARCHAR(50)     NOT NULL COMMENT '连接器类型',
    config              JSON            NOT NULL COMMENT '连接器配置',
    status              VARCHAR(20)     NOT NULL DEFAULT 'DISABLED' COMMENT 'ENABLED/DISABLED',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_int_connector_tenant (tenant_id),
    KEY idx_int_connector_type (type),
    KEY idx_int_connector_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='连接器';

CREATE TABLE int_flow (
    id                  BIGINT          NOT NULL COMMENT '流程主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(100)    NOT NULL COMMENT '流程名称',
    description         VARCHAR(255)    DEFAULT NULL COMMENT '流程描述',
    status              VARCHAR(20)     NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/ACTIVE/INACTIVE/DELETED',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_int_flow_tenant (tenant_id),
    KEY idx_int_flow_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='集成流程';

CREATE TABLE int_flow_node (
    id                  BIGINT          NOT NULL COMMENT '节点主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    flow_id             BIGINT          NOT NULL COMMENT '流程ID',
    name                VARCHAR(100)    NOT NULL COMMENT '节点名称',
    type                VARCHAR(50)     NOT NULL COMMENT '节点类型',
    config              JSON            NOT NULL COMMENT '节点配置',
    position_x          INT             NOT NULL DEFAULT 0 COMMENT '画布X',
    position_y          INT             NOT NULL DEFAULT 0 COMMENT '画布Y',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_int_flow_node_flow (flow_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='流程节点';

CREATE TABLE int_flow_connection (
    id                  BIGINT          NOT NULL COMMENT '连线主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    flow_id             BIGINT          NOT NULL COMMENT '流程ID',
    source_node_id      BIGINT          NOT NULL COMMENT '源节点ID',
    target_node_id      BIGINT          NOT NULL COMMENT '目标节点ID',
    `condition`         VARCHAR(500)    DEFAULT NULL COMMENT '条件表达式',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_int_flow_conn_flow (flow_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='流程连线';

CREATE TABLE int_execution_log (
    id                  BIGINT          NOT NULL COMMENT '执行记录主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    flow_id             BIGINT          NOT NULL COMMENT '流程ID',
    status              VARCHAR(20)     NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/RUNNING/SUCCESS/FAILED/TIMEOUT',
    started_at          DATETIME(3)     DEFAULT NULL COMMENT '开始时间',
    ended_at            DATETIME(3)     DEFAULT NULL COMMENT '结束时间',
    input_data          TEXT            DEFAULT NULL COMMENT '输入数据',
    output_data         TEXT            DEFAULT NULL COMMENT '输出数据',
    error_message       TEXT            DEFAULT NULL COMMENT '错误信息',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_int_execution_log_flow (flow_id),
    KEY idx_int_execution_log_status (status),
    KEY idx_int_execution_log_time (started_at, ended_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='流程执行日志';

CREATE TABLE int_dead_letter (
    id                  BIGINT          NOT NULL COMMENT '死信主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    flow_id             BIGINT          NOT NULL COMMENT '流程ID',
    original_message    JSON            DEFAULT NULL COMMENT '原始消息',
    headers             JSON            DEFAULT NULL COMMENT '消息头',
    error_message       TEXT            DEFAULT NULL COMMENT '错误消息',
    error_stack         TEXT            DEFAULT NULL COMMENT '错误堆栈',
    status              VARCHAR(20)     NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/RETRYING/RESOLVED/FAILED',
    max_retries         INT             NOT NULL DEFAULT 3 COMMENT '最大重试次数',
    retry_count         INT             NOT NULL DEFAULT 0 COMMENT '当前重试次数',
    next_retry_at       DATETIME(3)     DEFAULT NULL COMMENT '下次重试时间',
    last_error          TEXT            DEFAULT NULL COMMENT '最后错误',
    resolved_at         DATETIME(3)     DEFAULT NULL COMMENT '解决时间',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_int_dl_flow (flow_id),
    KEY idx_int_dl_next_retry (status, next_retry_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='死信队列表';

CREATE TABLE int_outbox (
    id                  BIGINT          NOT NULL COMMENT 'Outbox 主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    event_id            VARCHAR(36)     NOT NULL COMMENT '信封 eventId（UUID）',
    event_type          VARCHAR(80)     NOT NULL COMMENT '事件类型',
    topic               VARCHAR(200)    NOT NULL COMMENT 'MQ Topic',
    partition_key       VARCHAR(100)    NOT NULL COMMENT '分区键（默认 tenant_id）',
    envelope_json       JSON            NOT NULL COMMENT '消息信封 JSON',
    status              VARCHAR(20)     NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/SENT/FAILED',
    retry_count         INT             NOT NULL DEFAULT 0 COMMENT '中继重试次数',
    sent_at             DATETIME(3)     DEFAULT NULL COMMENT '发送成功时间',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_int_outbox_event_id (event_id),
    KEY idx_int_outbox_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='集成领域事件 Outbox';

-- ============================================================
-- 蓝图样板（bone-blueprint）：订单 / 支付限界上下文
-- ============================================================

CREATE TABLE t_order (
    id                  BIGINT          NOT NULL COMMENT '订单主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    customer_id         BIGINT          NOT NULL COMMENT '客户ID',
    total_amount        DECIMAL(18,2)   NOT NULL COMMENT '订单总额（= 明细小计之和 + 运费 - 优惠，金额三口径）',
    order_no            VARCHAR(32)     DEFAULT NULL COMMENT '业务订单号（对外展示/客服检索键，与物理 id 分离）',
    channel_source      VARCHAR(32)     DEFAULT NULL COMMENT '订单来源渠道：APP/H5/小程序/POS',
    channel_code        VARCHAR(32)     DEFAULT NULL COMMENT '销售渠道码：TAOBAO/JD/DOUYIN/PDD（与 channel_source 不同：后者是下单终端）',
    channel_order_no    VARCHAR(64)     DEFAULT NULL COMMENT '渠道原始订单号（渠道侧主键，回传/对账用）',
    channel_buyer_id    VARCHAR(128)    DEFAULT NULL COMMENT '渠道买家账号ID（对账/排障：同一渠道买家的订单聚合）',
    freight_amount      DECIMAL(18,2)   NOT NULL DEFAULT 0 COMMENT '运费',
    discount_amount     DECIMAL(18,2)   NOT NULL DEFAULT 0 COMMENT '优惠总额',
    paid_time           DATETIME(3)     DEFAULT NULL COMMENT '支付完成时刻（订单生命周期时间轴刻度）',
    status              VARCHAR(20)     NOT NULL COMMENT 'CREATED/PAID/SHIPPED/DELIVERED/CANCELLED/REFUNDED',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（CORE-07）',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_order_tenant_customer (tenant_id, customer_id),
    KEY idx_order_tenant_status (tenant_id, status),
    UNIQUE KEY uk_order_tenant_order_no (tenant_id, order_no),
    UNIQUE KEY uk_order_tenant_channel_order_no (tenant_id, channel_code, channel_order_no),
    KEY idx_order_tenant_channel (tenant_id, channel_source),
    KEY idx_order_tenant_channel_code (tenant_id, channel_code),
    KEY idx_order_tenant_channel_buyer (tenant_id, channel_code, channel_buyer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='订单（Order 上下文聚合根）';

-- 明细为 Order 聚合内实体：租户隔离经父聚合 t_order.tenant_id 间接保证，
-- 故不落 tenant_id 列（子表例外，见 数据库开发规范 §2 说明）。
CREATE TABLE t_order_item (
    id                  BIGINT          NOT NULL COMMENT '明细主键（Snowflake）',
    order_id            BIGINT          NOT NULL COMMENT '关联 t_order.id',
    product_id          BIGINT          NOT NULL COMMENT '商品ID',
    product_name        VARCHAR(200)    NOT NULL COMMENT '商品名称',
    quantity            INT             NOT NULL COMMENT '数量',
    unit_price          DECIMAL(18,2)   NOT NULL COMMENT '单价',
    subtotal            DECIMAL(18,2)   NOT NULL COMMENT '小计',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_order_item_order (order_id),
    KEY idx_order_item_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='订单明细（Order 聚合内实体）';

CREATE TABLE bp_payment (
    id                  BIGINT          NOT NULL COMMENT '支付单主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    order_id            BIGINT          NOT NULL COMMENT '关联 t_order.id',
    customer_id         BIGINT          NOT NULL COMMENT '客户ID',
    amount              DECIMAL(18,2)   NOT NULL COMMENT '支付金额',
    channel             VARCHAR(30)     NOT NULL COMMENT 'SIMULATED/WECHAT/ALIPAY',
    status              VARCHAR(20)     NOT NULL COMMENT 'PENDING/PAYING/SUCCESS/FAILED/CLOSED',
    currency            VARCHAR(8)      NOT NULL DEFAULT 'CNY' COMMENT '币种（ISO 4217，跨境前置）',
    channel_trade_no    VARCHAR(64)     DEFAULT NULL COMMENT '渠道流水号（消费端幂等键）',
    pay_url             VARCHAR(500)    DEFAULT NULL COMMENT '支付链接',
    pay_expire_at       DATETIME(3)     DEFAULT NULL COMMENT '支付有效期截止时刻（驱动超时关单）',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（CORE-07）',
    paid_at             DATETIME(3)     DEFAULT NULL COMMENT '支付成功时间',
    refunded_at         DATETIME(3)     DEFAULT NULL COMMENT '退款时间',
    refund_amount       DECIMAL(18,2)   DEFAULT NULL COMMENT '退款金额',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_payment_tenant_order (tenant_id, order_id),
    KEY idx_payment_tenant_status (tenant_id, status),
    -- 幂等兜底：渠道回填的 channel_trade_no 回填后须唯一；MySQL 中 NULL 不计入唯一约束，
    -- 故多个未回调（NULL）行不冲突，回调回填后强制唯一，防渠道重复推送造成并发双写。
    UNIQUE KEY uk_payment_tenant_channel_trade_no (tenant_id, channel_trade_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='支付单（Payment 上下文聚合根）';

CREATE TABLE bp_outbox (
    id                  BIGINT          NOT NULL COMMENT 'Outbox 主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    event_id            VARCHAR(36)     NOT NULL COMMENT '信封 eventId（UUID）',
    event_type          VARCHAR(80)     NOT NULL COMMENT '事件类型',
    topic               VARCHAR(200)    NOT NULL COMMENT 'MQ Topic',
    partition_key       VARCHAR(100)    NOT NULL COMMENT '分区键（默认 tenant_id）',
    envelope_json       JSON            NOT NULL COMMENT '消息信封 JSON',
    schema_version      VARCHAR(16)     NOT NULL DEFAULT '1.0' COMMENT '信封 schema 版本',
    status              VARCHAR(20)     NOT NULL DEFAULT 'PENDING' COMMENT '投递状态：PENDING（待抢占）/PROCESSING（已抢占投递中）/SENT（投递成功）/FAILED（终态失败）',
    retry_count         INT             NOT NULL DEFAULT 0 COMMENT '中继重试次数',
    claimed_at          DATETIME(3)     DEFAULT NULL COMMENT '抢占时间（CAS 翻转 PENDING→PROCESSING 时写入）。多实例下卡死自愈的判据：PROCESSING 且 claimed_at 早于 stuck-timeout-ms（默认 60s）或为 NULL（字段上线前的存量行）才允许回收为 PENDING——缺失该判据会把其他实例正在投递的记录误判为崩溃遗留，造成双投',
    sent_at             DATETIME(3)     DEFAULT NULL COMMENT '发送成功时间',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_bp_outbox_event_id (event_id),
    KEY idx_bp_outbox_status (status, created_at),
    -- 卡死自愈查询（reconcileStuck）：WHERE status='PROCESSING' AND (claimed_at < 阈值 OR claimed_at IS NULL)，
    -- 两段查询共用本索引的 (status, claimed_at) 前缀，避免全表扫 PROCESSING。
    KEY idx_bp_outbox_status_claimed (status, claimed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='蓝图集成事件 Outbox';

-- ↑ 存量库升级提示（2026-10-06）：已部署环境执行
--   ALTER TABLE bp_outbox
--     ADD COLUMN claimed_at DATETIME(3) DEFAULT NULL COMMENT '抢占时间（CAS 翻转 PENDING→PROCESSING 时写入）' AFTER retry_count,
--     ADD KEY idx_bp_outbox_status_claimed (status, claimed_at);
--   存量 PROCESSING 行 claimed_at 为 NULL，中继自愈（reconcileStuck）按「遗留」直接回收为 PENDING，无需人工刷数。

-- 消费端幂等去重表（消息与事件规范 §5）：Outbox 为至少一次投递，消费端必须按 eventId 落库去重。
-- 保留期须 ≥ 最长重试窗口，可按 created_at 定期归档（见 idx_processed_event_created_at）。
CREATE TABLE bp_processed_event (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    consumer_group      VARCHAR(120)    NOT NULL COMMENT '消费组：同一 eventId 可被不同组各消费一次',
    event_id            VARCHAR(36)     NOT NULL COMMENT '信封 eventId（幂等键）',
    topic               VARCHAR(200)    NOT NULL COMMENT '来源 Topic',
    processed_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '处理完成时间',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_processed_event_consumer_event (consumer_group, event_id),
    KEY idx_processed_event_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='消费端幂等去重（eventId）';

-- 幂等写快照（API 规范 §6.1/§8）：Idempotency-Key → 响应快照，同键同 body 重放同一响应，同键异 body 返 409
CREATE TABLE bp_idempotency_record (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    scope_key           VARCHAR(255)    NOT NULL COMMENT '作用域键：租户|用户|幂等键|方法|路径',
    request_fingerprint VARCHAR(64)     NOT NULL COMMENT '请求载荷指纹（SHA-256）',
    snapshot_json       JSON            NOT NULL COMMENT '响应快照（状态码 / Location / 响应体）',
    expires_at          DATETIME(3)     NOT NULL COMMENT '过期时间（TTL 24h，过后同一键可复用）',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_idempotency_tenant_scope (tenant_id, scope_key),
    KEY idx_idempotency_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='幂等请求快照（Idempotency-Key）';

CREATE TABLE bp_channel (
    id                  BIGINT          NOT NULL COMMENT '渠道主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    channel_code        VARCHAR(32)     NOT NULL COMMENT '渠道码：TAOBAO/JD/DOUYIN/PDD',
    channel_name        VARCHAR(64)     NOT NULL COMMENT '渠道中文名',
    ext_impl_code       VARCHAR(64)     DEFAULT NULL COMMENT '命中的扩展实现 code（扩展点路由结果，可观测用）',
    api_endpoint        VARCHAR(255)    DEFAULT NULL COMMENT '渠道开放平台网关地址',
    app_key             VARCHAR(128)    DEFAULT NULL COMMENT '渠道 appKey（生产应走密钥管理，此处仅联调占位）',
    enabled             TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用（停用后不参与拉单/上架/发货）',
    order_sync_enabled  TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否开启订单自动同步',
    last_sync_at        DATETIME(3)     DEFAULT NULL COMMENT '最近一次拉单时间',
    remark              VARCHAR(255)    DEFAULT NULL COMMENT '备注',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（CORE-07）',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_tenant_code (tenant_id, channel_code, deleted),
    KEY idx_channel_tenant_enabled (tenant_id, enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='销售渠道注册（多渠道交易域）';

-- 渠道种子：四平台「能力」由扩展实现（@Extension tags channel=XXX）提供，
-- 此处只声明「开通与接入信息」。gateway 指向各平台官方网关，app-key 为占位（生产走密钥管理）。
INSERT INTO bp_channel (id, tenant_id, channel_code, channel_name, api_endpoint, app_key,
                        enabled, order_sync_enabled, version, created_at, updated_at, deleted) VALUES
    (1000000000000000001, 0, 'TAOBAO', '淘宝', 'https://eco.taobao.com/router/rest', 'demo-taobao-app-key', 1, 0, 0, NOW(3), NOW(3), 0),
    (1000000000000000002, 0, 'JD', '京东', 'https://router.jd.com/api', 'demo-jd-app-key', 1, 0, 0, NOW(3), NOW(3), 0),
    (1000000000000000003, 0, 'DOUYIN', '抖音', 'https://openapi-fxg.jinritemai.com', 'demo-douyin-app-key', 1, 0, 0, NOW(3), NOW(3), 0),
    (1000000000000000004, 0, 'PDD', '拼多多', 'https://gw-api.pinduoduo.com/api/router', 'demo-pdd-app-key', 1, 0, 0, NOW(3), NOW(3), 0);

CREATE TABLE bp_channel_product (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    channel_code        VARCHAR(32)     NOT NULL COMMENT '渠道码',
    product_id          BIGINT          NOT NULL COMMENT '内部商品ID',
    product_name        VARCHAR(200)    NOT NULL COMMENT '商品名称（上架时快照）',
    channel_product_id  VARCHAR(64)     DEFAULT NULL COMMENT '渠道侧商品ID（上架成功后回填；下架后清空）',
    listing_status      VARCHAR(20)     NOT NULL DEFAULT 'UNLISTED' COMMENT 'UNLISTED/LISTING/ONLINE/DELISTING/OFFLINE/FAILED',
    listing_price       DECIMAL(18,2)   DEFAULT NULL COMMENT '渠道挂牌价',
    listing_stock       INT             NOT NULL DEFAULT 0 COMMENT '最近一次同步到渠道的库存（对账用）',
    last_sync_at        DATETIME(3)     DEFAULT NULL COMMENT '最近一次同步时间',
    fail_reason         VARCHAR(500)    DEFAULT NULL COMMENT '最近一次失败原因（FAILED 态必填）',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（CORE-07）',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_cproduct_tenant_channel_product (tenant_id, channel_code, product_id, deleted),
    KEY idx_cproduct_tenant_status (tenant_id, listing_status),
    KEY idx_cproduct_tenant_channel_status (tenant_id, channel_code, listing_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道商品上架（多渠道交易域）';

CREATE TABLE bp_inventory (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    product_id          BIGINT          NOT NULL COMMENT '商品ID',
    product_name        VARCHAR(200)    DEFAULT NULL COMMENT '商品名称（冗余展示，主数据在 masterdata）',
    warehouse_code      VARCHAR(32)     NOT NULL DEFAULT 'DEFAULT' COMMENT '仓库编码',
    available_qty       INT             NOT NULL DEFAULT 0 COMMENT '可用库存 = 总库存 - 预留',
    reserved_qty        INT             NOT NULL DEFAULT 0 COMMENT '已预留（已下单未出库）',
    safety_stock        INT             NOT NULL DEFAULT 0 COMMENT '安全库存（低于此值触发补货预警）',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（CORE-07）',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_inventory_tenant_product_warehouse (tenant_id, product_id, warehouse_code, deleted),
    KEY idx_inventory_tenant_available (tenant_id, available_qty)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='库存（多渠道交易域，替代 MockInventoryGatewayAdapter）';

CREATE TABLE bp_replenishment_order (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    replenish_no        VARCHAR(32)     NOT NULL COMMENT '补货单号 RP+yyyyMMdd+id',
    product_id          BIGINT          NOT NULL COMMENT '商品ID',
    product_name        VARCHAR(200)    DEFAULT NULL COMMENT '商品名称（冗余）',
    warehouse_code      VARCHAR(32)     NOT NULL DEFAULT 'DEFAULT' COMMENT '仓库编码',
    quantity            INT             NOT NULL COMMENT '计划补货数量',
    suggested_qty       INT             DEFAULT NULL COMMENT '系统建议量（创建时快照）',
    available_snapshot  INT             DEFAULT NULL COMMENT '创建时可用库存快照',
    safety_snapshot     INT             DEFAULT NULL COMMENT '创建时安全库存快照',
    supplier_code       VARCHAR(64)     DEFAULT NULL COMMENT '供应商编码（演示）',
    status              VARCHAR(20)     NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/SUBMITTED/APPROVED/RECEIVED/CANCELLED',
    remark              VARCHAR(500)    DEFAULT NULL COMMENT '备注',
    submitted_at        DATETIME(3)     DEFAULT NULL COMMENT '提交时间',
    approved_at         DATETIME(3)     DEFAULT NULL COMMENT '审批时间',
    received_at         DATETIME(3)     DEFAULT NULL COMMENT '到货入库时间',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_replenish_tenant_no (tenant_id, replenish_no, deleted),
    KEY idx_replenish_tenant_status (tenant_id, status),
    KEY idx_replenish_tenant_product (tenant_id, product_id, warehouse_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='供应链补货单（库存低于安全库存时的补货闭环）';

CREATE TABLE bp_shipment (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    order_id            BIGINT          NOT NULL COMMENT '关联 t_order.id',
    channel_code        VARCHAR(32)     DEFAULT NULL COMMENT '渠道码（渠道订单发货回传用）',
    shipment_no         VARCHAR(32)     DEFAULT NULL COMMENT '发货单号（SF + yyyyMMdd + 雪花ID）',
    logistics_company   VARCHAR(64)     DEFAULT NULL COMMENT '物流公司',
    tracking_no         VARCHAR(64)     DEFAULT NULL COMMENT '运单号',
    status              VARCHAR(20)     NOT NULL DEFAULT 'CREATED' COMMENT 'CREATED/SHIPPED/IN_TRANSIT/SIGNED/FAILED',
    receiver_name       VARCHAR(64)     DEFAULT NULL COMMENT '收货人',
    receiver_phone      VARCHAR(32)     DEFAULT NULL COMMENT '收货电话',
    receiver_address    VARCHAR(500)    DEFAULT NULL COMMENT '收货地址',
    channel_ack         TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否已回传渠道（1=已回传）',
    channel_ack_at      DATETIME(3)     DEFAULT NULL COMMENT '渠道回传时间',
    shipped_at          DATETIME(3)     DEFAULT NULL COMMENT '发货时间',
    signed_at           DATETIME(3)     DEFAULT NULL COMMENT '签收时间',
    fail_reason         VARCHAR(500)    DEFAULT NULL COMMENT '失败原因',
    remark              VARCHAR(500)    DEFAULT NULL COMMENT '备注',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（CORE-07）',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_shipment_tenant_order (tenant_id, order_id, deleted),
    UNIQUE KEY uk_shipment_tenant_no (tenant_id, shipment_no),
    KEY idx_shipment_tenant_status (tenant_id, status),
    KEY idx_shipment_tenant_channel (tenant_id, channel_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='发货单（多渠道交易域）';

CREATE TABLE bp_shipment_trace (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    shipment_id         BIGINT          NOT NULL COMMENT '关联 bp_shipment.id',
    trace_time          DATETIME(3)     NOT NULL COMMENT '轨迹发生时间',
    trace_status        VARCHAR(32)     DEFAULT NULL COMMENT '轨迹状态（渠道原始状态码）',
    trace_desc          VARCHAR(500)    NOT NULL COMMENT '轨迹描述',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_trace_tenant_shipment (tenant_id, shipment_id),
    KEY idx_trace_time (trace_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='物流轨迹（多渠道交易域）';

CREATE TABLE bp_channel_buyer (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    channel_code        VARCHAR(32)     NOT NULL COMMENT '渠道码：TAOBAO/JD/DOUYIN/PDD',
    channel_buyer_id    VARCHAR(128)    NOT NULL COMMENT '渠道买家账号ID（淘宝 buyer_user_id / 京东 buyerdno / 抖音 buyer_second_id / 拼多多 user_id）',
    channel_buyer_nick  VARCHAR(128)    DEFAULT NULL COMMENT '渠道买家昵称快照（仅供运营识别，昵称可变，不作映射键）',
    customer_id         BIGINT          NOT NULL DEFAULT 0 COMMENT '内部客户ID；0 表示「影子客户（尚未绑定）」',
    customer_name       VARCHAR(128)    DEFAULT NULL COMMENT '内部客户名称快照（绑定时留痕，渠道侧改名不影响）',
    binding_source      VARCHAR(16)     NOT NULL DEFAULT 'MANUAL' COMMENT '绑定来源：MANUAL=人工绑定；AUTO_SHADOW=拉单时自动建的影子映射',
    order_count         INT             NOT NULL DEFAULT 0 COMMENT '累计拉单笔数（用于识别高频渠道买家，优先人工绑定）',
    first_seen_at       DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '首次观测到该渠道买家的时间',
    last_order_at       DATETIME(3)     DEFAULT NULL COMMENT '最近一次拉单命中该买家的时间',
    remark              VARCHAR(255)    DEFAULT NULL COMMENT '备注（绑定原因、人工登记等）',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（CORE-07）',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_buyer (tenant_id, channel_code, channel_buyer_id, deleted),
    KEY idx_channel_buyer_customer (tenant_id, customer_id),
    KEY idx_channel_buyer_unbound (tenant_id, channel_code, customer_id, last_order_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道买家与内部客户映射（多渠道交易域）';

CREATE TABLE bp_channel_broadcast_task (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    product_id          BIGINT          NOT NULL COMMENT '内部商品ID',
    channel_code        VARCHAR(32)     NOT NULL COMMENT '渠道码：TAOBAO/JD/DOUYIN/PDD',
    channel_product_id  VARCHAR(128)    DEFAULT NULL COMMENT '渠道侧商品ID（投递时用；为空表示尚未上架成功，不应入队）',
    product_name        VARCHAR(255)    DEFAULT NULL COMMENT '商品名称快照（投递失败时便于运营定位）',
    target_stock        INT             NOT NULL DEFAULT 0 COMMENT '目标库存（覆盖式：渠道库存应为这个值，不是增量）',
    status              VARCHAR(16)     NOT NULL DEFAULT 'PENDING' COMMENT '投递状态：PENDING/PROCESSING/SENT/FAILED',
    retry_count         INT             NOT NULL DEFAULT 0 COMMENT '已重试次数',
    max_retry           INT             NOT NULL DEFAULT 5 COMMENT '最大重试次数，超过置 FAILED（死信）',
    next_retry_at       DATETIME(3)     DEFAULT NULL COMMENT '下次可重试时间（指数退避）',
    last_error          VARCHAR(512)    DEFAULT NULL COMMENT '最近一次失败原因（渠道原始 message）',
    merged_into_id      BIGINT          DEFAULT NULL COMMENT '被合并到哪条任务（同商品同渠道只投最新库存，旧的标 SENT 并记此字段）',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（CORE-07）',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间（合并时刷新，中继据此取最新）',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_broadcast_pending (status, next_retry_at),
    KEY idx_broadcast_product (tenant_id, product_id, channel_code, status),
    KEY idx_broadcast_created (tenant_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='渠道库存广播任务（Outbox 异步投递）';

CREATE TABLE int_template (
    id                  BIGINT          NOT NULL COMMENT '模板主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(200)    NOT NULL COMMENT '模板名称',
    code                VARCHAR(100)    NOT NULL COMMENT '模板编码',
    description         TEXT            DEFAULT NULL COMMENT '描述',
    category            VARCHAR(50)     NOT NULL COMMENT '分类',
    source_type         VARCHAR(50)     NOT NULL COMMENT '源连接器类型',
    target_type         VARCHAR(50)     NOT NULL COMMENT '目标连接器类型',
    default_nodes       JSON            DEFAULT NULL COMMENT '默认节点定义',
    use_count           BIGINT          NOT NULL DEFAULT 0 COMMENT '使用次数',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_int_tpl_code (tenant_id, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='集成模板表';

-- ============================================================
-- 4. Metadata
-- ============================================================

DROP TABLE IF EXISTS md_quality_rule;
DROP TABLE IF EXISTS meta_code_template;
DROP TABLE IF EXISTS meta_entity_relation;
DROP TABLE IF EXISTS meta_field;
DROP TABLE IF EXISTS meta_entity;
DROP TABLE IF EXISTS meta_model_template_field;
DROP TABLE IF EXISTS meta_model_template;

CREATE TABLE meta_entity (
    id                  BIGINT          NOT NULL COMMENT '实体主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL COMMENT '租户ID',
    name                VARCHAR(200)    NOT NULL COMMENT '实体名称',
    code                VARCHAR(200)    NOT NULL COMMENT '实体编码',
    display_name        VARCHAR(200)    NOT NULL COMMENT '显示名称',
    description         TEXT            DEFAULT NULL COMMENT '描述',
    table_name          VARCHAR(200)    NOT NULL COMMENT '对应数据库表名',
    type                TINYINT         NOT NULL DEFAULT 0 COMMENT '0-普通 1-主数据',
    delivery_mode       TINYINT         NOT NULL DEFAULT 0 COMMENT '0-GENERATIVE生成式 1-RUNTIME运行时',
    status              TINYINT         NOT NULL DEFAULT 0 COMMENT '0-草稿 1-已发布 2-已归档',
    module_id           BIGINT          DEFAULT NULL COMMENT '所属模块ID（bone_module.id）',
    scope               VARCHAR(20)     NOT NULL DEFAULT 'TENANT' COMMENT '归属层（G3/ADR-0031）：PLATFORM平台 TENANT租户',
    template_id         BIGINT          DEFAULT NULL COMMENT '实例化来源模板ID（G3，meta_model_template.id）',
    is_builtin          TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否内置',
    icon                VARCHAR(100)    DEFAULT NULL COMMENT '图标',
    sort_order          INT             NOT NULL DEFAULT 0 COMMENT '排序号',
    row_policies       TEXT            DEFAULT NULL COMMENT '行级 ACL 策略 JSON（owner_field + rules；null=默认 created_by 单规则，Runtime §4.7.1）',
    auto_number        JSON            DEFAULT NULL COMMENT '自动编号配置 JSON（如 {"field":"claim_no","prefix":"CLM","reset":"daily"}）；非空时记录创建由平台生成单据号',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_meta_e_code (tenant_id, code),
    UNIQUE KEY uk_meta_e_table (tenant_id, table_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='元数据实体表';

CREATE TABLE meta_field (
    id                  BIGINT          NOT NULL COMMENT '字段主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL COMMENT '租户ID',
    entity_id           BIGINT          NOT NULL COMMENT '所属实体ID',
    module_id           BIGINT          DEFAULT NULL COMMENT '所属模块ID（bone_module.id）',
    name                VARCHAR(100)    NOT NULL COMMENT '字段名称',
    code                VARCHAR(100)    NOT NULL COMMENT '字段编码',
    display_name        VARCHAR(200)    NOT NULL COMMENT '显示名称',
    type                VARCHAR(50)     NOT NULL COMMENT '字段类型',
    length              INT             DEFAULT NULL COMMENT '字段长度',
    numeric_precision   INT             DEFAULT NULL COMMENT '小数精度',
    is_required         TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否必填',
    is_unique           TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否唯一',
    is_pk               TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否主键',
    is_indexed          TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否建索引',
    default_value       VARCHAR(500)    DEFAULT NULL COMMENT '默认值',
    enum_values         JSON            DEFAULT NULL COMMENT '枚举值/标准码表',
    enum_source         JSON            DEFAULT NULL COMMENT '枚举选项源声明(inline缺省/dict;空=inline本地枚举,行为与存量一致)。设计doc/design/modules/11',
    validation_rules    JSON            DEFAULT NULL COMMENT '校验规则/质量规则',
    comment             VARCHAR(500)    DEFAULT NULL COMMENT '字段注释',
    data_classification VARCHAR(50)     DEFAULT NULL COMMENT '数据分级(PUBLIC/INTERNAL/CONFIDENTIAL/SECRET/TOP_SECRET)',
    is_pii              TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否个人敏感信息(PII)',
    sensitivity_level   VARCHAR(20)     DEFAULT NULL COMMENT '敏感级别(L1一般/L2较敏感/L3敏感/L4极敏感)',
    data_steward        VARCHAR(100)    DEFAULT NULL COMMENT '数据管家/责任人',
    business_term       VARCHAR(200)    DEFAULT NULL COMMENT '业务术语/数据标准',
    source_system       VARCHAR(200)    DEFAULT NULL COMMENT '来源系统(血缘)',
    physical_column     VARCHAR(100)    DEFAULT NULL COMMENT '预留列物理列名(ext_*)',
    sort_order          INT             NOT NULL DEFAULT 0 COMMENT '排序号',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_meta_f_entity_code (entity_id, code),
    KEY idx_meta_f_entity (entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='元数据字段表';

-- 平台模型层（G3/ADR-0031）：平台沉淀可复用模型蓝图，租户实例化复制为 meta_entity(scope=TENANT, template_id)
CREATE TABLE meta_model_template (
    id                  BIGINT          NOT NULL COMMENT '模板主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（平台层固定 0，全租户共享）',
    code                VARCHAR(200)    NOT NULL COMMENT '模板编码',
    name                VARCHAR(200)    NOT NULL COMMENT '模板名称',
    description         TEXT            DEFAULT NULL COMMENT '描述',
    category            VARCHAR(100)    DEFAULT NULL COMMENT '业务域分类（客户/订单/支付/物料/组织…）',
    current_version     VARCHAR(50)     NOT NULL DEFAULT 'v1.0.0' COMMENT '当前版本',
    status              TINYINT         NOT NULL DEFAULT 0 COMMENT '0-草稿 1-已发布（发布后方可实例化）',
    delivery_mode       TINYINT         NOT NULL DEFAULT 0 COMMENT '交付模式（0041）：0-生成式(GENERATIVE)不建运行时物理表 1-运行时(RUNTIME)发布即建表对齐；实例化默认继承',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_meta_tpl_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='平台模型模板（G3）';

CREATE TABLE meta_model_template_field (
    id                  BIGINT          NOT NULL COMMENT '模板字段主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（平台层固定 0）',
    template_id         BIGINT          NOT NULL COMMENT '所属模板ID',
    code                VARCHAR(100)    NOT NULL COMMENT '字段编码',
    name                VARCHAR(100)    NOT NULL COMMENT '字段名称',
    display_name        VARCHAR(200)    NOT NULL COMMENT '显示名称',
    field_type          VARCHAR(50)     NOT NULL COMMENT '字段类型（string/integer/decimal/boolean/date/datetime/text）',
    length              INT             DEFAULT NULL COMMENT '字段长度',
    is_required         TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否必填',
    is_unique           TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否唯一',
    default_value       VARCHAR(500)    DEFAULT NULL COMMENT '默认值',
    comment             VARCHAR(500)    DEFAULT NULL COMMENT '字段注释',
    sort_order          INT             NOT NULL DEFAULT 0 COMMENT '排序号',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_meta_tpl_f_code (template_id, code),
    KEY idx_meta_tpl_f_tpl (template_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='平台模型模板字段集（G3）';

-- 平台模板种子（UC-MP1 示例：客户主数据蓝图，字段集对齐 3a 主数据场景），按 code 幂等
INSERT INTO meta_model_template (id, tenant_id, code, name, description, category, current_version, status, created_by, created_at, updated_at, deleted, version)
VALUES (9101, 0, 'tpl_customer_base', '客户主数据基础模板', '客户主数据最小可用蓝图：编码/名称/手机号/邮箱/地址，供租户一键实例化后按需扩展', '客户', 'v1.0.0', 1, 1, NOW(3), NOW(3), 0, 0)
ON DUPLICATE KEY UPDATE name = VALUES(name), current_version = VALUES(current_version), status = VALUES(status);

INSERT INTO meta_model_template_field (id, tenant_id, template_id, code, name, display_name, field_type, length, is_required, is_unique, default_value, comment, sort_order, created_by, created_at, updated_at, deleted, version)
VALUES
    (9111, 0, 9101, 'cust_no', 'customerNo', '客户编码', 'string', 64, 1, 1, NULL, '业务唯一编码', 1, 1, NOW(3), NOW(3), 0, 0),
    (9112, 0, 9101, 'cust_name', 'customerName', '客户名称', 'string', 200, 1, 0, NULL, '客户全称', 2, 1, NOW(3), NOW(3), 0, 0),
    (9113, 0, 9101, 'mobile', 'mobile', '手机号', 'string', 20, 0, 0, NULL, '联系手机号', 3, 1, NOW(3), NOW(3), 0, 0),
    (9114, 0, 9101, 'email', 'email', '邮箱', 'string', 200, 0, 0, NULL, NULL, 4, 1, NOW(3), NOW(3), 0, 0),
    (9115, 0, 9101, 'address', 'address', '地址', 'string', 500, 0, 0, NULL, NULL, 5, 1, NOW(3), NOW(3), 0, 0)
ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), sort_order = VALUES(sort_order);

-- 界面列投影覆盖（0042 · P2-④ 服务端化）：用户级 UI 偏好，替代 MVP 的 localStorage 方案。
-- 唯一键不含 deleted —— reset 语义为软删后重建，不撞 uk_overlay_tenant_user_entity。
CREATE TABLE IF NOT EXISTS meta_ui_overlay (
    id                  BIGINT          NOT NULL COMMENT '雪花ID',
    tenant_id           BIGINT          NOT NULL COMMENT '租户ID',
    user_id             BIGINT          NOT NULL COMMENT '账号ID（CurrentUserProvider；无主体落 0）',
    entity_code         VARCHAR(128)    NOT NULL COMMENT '实体编码',
    overlay_json        JSON            NOT NULL COMMENT 'UiOverlay 序列化（version+overrides+density）',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_overlay_tenant_user_entity (tenant_id, user_id, entity_code),
    KEY idx_overlay_entity (entity_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='界面列投影覆盖（用户级UI偏好）';

CREATE TABLE meta_entity_relation (
    id                  BIGINT          NOT NULL COMMENT '关系主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL COMMENT '租户ID',
    name                VARCHAR(200)    NOT NULL COMMENT '关系名称',
    source_entity_id    BIGINT          NOT NULL COMMENT '源实体ID',
    target_entity_id    BIGINT          NOT NULL COMMENT '目标实体ID',
    type                VARCHAR(20)     NOT NULL COMMENT 'OneToOne/OneToMany/ManyToOne/ManyToMany',
    source_field_id     BIGINT          DEFAULT NULL COMMENT '源关联字段ID',
    target_field_id     BIGINT          DEFAULT NULL COMMENT '目标关联字段ID',
    foreign_key_field   VARCHAR(100)    DEFAULT NULL COMMENT '外键字段名',
    is_required         TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否必填',
    cascade_type        VARCHAR(50)     DEFAULT NULL COMMENT '级联类型',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_meta_er_name (tenant_id, name),
    KEY idx_meta_er_source (source_entity_id),
    KEY idx_meta_er_target (target_entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='实体关系表';

-- 运行时单据号序列计数器（0043）：以 (tenant:entity:field:date) 为键原子自增。
CREATE TABLE meta_runtime_sequence (
    seq_key       VARCHAR(200) NOT NULL COMMENT '序号键（tenant:entity:field:date）',
    current_value BIGINT        NOT NULL DEFAULT 0 COMMENT '当前序号值',
    PRIMARY KEY (seq_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='运行时单据号序列计数器';

CREATE TABLE meta_code_template (
    id                  BIGINT          NOT NULL COMMENT '模板主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(200)    NOT NULL COMMENT '模板名称',
    code                VARCHAR(200)    NOT NULL COMMENT '模板编码',
    type                VARCHAR(50)     NOT NULL COMMENT '模板类型',
    description         TEXT            DEFAULT NULL COMMENT '描述',
    version             VARCHAR(50)     NOT NULL COMMENT '版本号',
    content             MEDIUMTEXT      NOT NULL COMMENT '模板内容',
    engine              VARCHAR(20)     NOT NULL DEFAULT 'FREEMARKER' COMMENT '模板引擎（全大写，与 gen_code_template 一致）',
    sample_output       MEDIUMTEXT      DEFAULT NULL COMMENT '示例输出',
    status              TINYINT         NOT NULL DEFAULT 0 COMMENT '0-草稿 1-已发布 2-废弃',
    published_at        DATETIME(3)     DEFAULT NULL COMMENT '发布时间',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_meta_ct_code_version (tenant_id, code, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='元数据代码生成模板表';

CREATE TABLE md_quality_rule (
    id                  BIGINT          NOT NULL COMMENT '规则主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL COMMENT '租户ID',
    entity_id           BIGINT          NOT NULL COMMENT '所属实体ID',
    name                VARCHAR(200)    NOT NULL COMMENT '规则名称',
    type                VARCHAR(50)     NOT NULL COMMENT '规则类型',
    expression          TEXT            NOT NULL COMMENT '规则表达式',
    severity            TINYINT         NOT NULL DEFAULT 1 COMMENT '严重级别',
    is_enabled          TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用',
    last_checked_at     DATETIME(3)     DEFAULT NULL COMMENT '最后检查时间',
    violation_count     BIGINT          NOT NULL DEFAULT 0 COMMENT '违规数',
    created_by           BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by           BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_meta_dqr_entity (entity_id),
    UNIQUE KEY uk_meta_dqr_tenant_name (tenant_id, name, deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='数据质量规则表';

-- ============================================================
-- 5. Extension Studio（exts_*）
-- ============================================================

DROP TABLE IF EXISTS exts_audit_log;
DROP TABLE IF EXISTS exts_plugin_execution_log;
DROP TABLE IF EXISTS exts_plugin_version;
DROP TABLE IF EXISTS exts_extension_impl;
DROP TABLE IF EXISTS exts_extension_point;

CREATE TABLE exts_extension_point (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    point_name          VARCHAR(255)    NOT NULL COMMENT '扩展点名称',
    point_code          VARCHAR(200)    NOT NULL COMMENT '扩展点编码（通常为接口 FQCN）',
    description         TEXT            DEFAULT NULL COMMENT '描述',
    interface_name      VARCHAR(500)    NOT NULL COMMENT '扩展点接口 FQCN',
    biz_domain          VARCHAR(100)    DEFAULT NULL COMMENT '业务域',
    category            VARCHAR(100)    DEFAULT NULL COMMENT '分类',
    status              VARCHAR(20)     NOT NULL DEFAULT 'ENABLED' COMMENT '状态',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_exts_ep_code (tenant_id, point_code),
    KEY idx_exts_ep_tenant (tenant_id, status),
    KEY idx_exts_ep_iface (interface_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Studio 扩展点';

CREATE TABLE exts_extension_impl (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    extension_point_id  BIGINT          NOT NULL COMMENT '扩展点ID',
    app_id              BIGINT          DEFAULT NULL COMMENT '归属应用ID（bone_application.id，可空=平台通用插件）',
    impl_name           VARCHAR(255)    NOT NULL COMMENT '实现名称',
    impl_code           VARCHAR(200)    NOT NULL COMMENT '实现编码',
    description         VARCHAR(500)    DEFAULT NULL COMMENT '描述',
    class_name          VARCHAR(500)    NOT NULL COMMENT '实现类 FQCN',
    tenant_code         VARCHAR(64)     DEFAULT '*' COMMENT '租户码（* 通配或 iam_tenant.code）',
    biz_code            VARCHAR(64)     DEFAULT '*' COMMENT '业务码',
    use_case            VARCHAR(64)     DEFAULT '*' COMMENT '用例',
    scenario            VARCHAR(64)     DEFAULT '*' COMMENT '场景',
    user_group          VARCHAR(64)     DEFAULT '*' COMMENT '用户组',
    priority            INT             NOT NULL DEFAULT 100 COMMENT '优先级',
    config_json         JSON            DEFAULT NULL COMMENT '配置 JSON',
    status              TINYINT         NOT NULL DEFAULT 1 COMMENT '状态',
    is_default          TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否默认实现',
    rollout_percent     TINYINT         DEFAULT NULL COMMENT '灰度百分比',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_exts_ei_code (extension_point_id, impl_code),
    KEY idx_exts_ei_tenant (tenant_id, extension_point_id),
    KEY idx_exts_ei_point (extension_point_id),
    KEY idx_exts_ei_app (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Studio 扩展实现';

CREATE TABLE exts_plugin_version (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    plugin_id           BIGINT          NOT NULL COMMENT '插件/实现ID',
    release_version     VARCHAR(50)     NOT NULL COMMENT '发布版本号',
    file_path           VARCHAR(512)    NOT NULL COMMENT '制品路径',
    file_size           BIGINT          DEFAULT NULL COMMENT '文件大小',
    checksum            VARCHAR(64)     NOT NULL COMMENT '校验和',
    is_active           TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否当前激活版本',
    deployment_status   VARCHAR(20)     NOT NULL DEFAULT 'STAGED' COMMENT '制品状态 UPLOADED/VALIDATED/STAGED/ACTIVE/DEPRECATED',
    change_log          VARCHAR(500)    DEFAULT NULL COMMENT '变更说明',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_exts_pv (plugin_id, release_version),
    KEY idx_exts_pv_tenant (tenant_id, plugin_id),
    KEY idx_exts_pv_plugin (plugin_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Studio 插件版本';

CREATE TABLE exts_plugin_execution_log (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    plugin_id           BIGINT          NOT NULL COMMENT '插件ID',
    extension_point_id  BIGINT          NOT NULL COMMENT '扩展点ID',
    execution_id        VARCHAR(64)     NOT NULL COMMENT '执行ID',
    status              VARCHAR(20)     NOT NULL COMMENT '执行状态',
    input_data          JSON            DEFAULT NULL COMMENT '输入',
    output_data         JSON            DEFAULT NULL COMMENT '输出',
    error_message       TEXT            DEFAULT NULL COMMENT '错误信息',
    duration_ms         BIGINT          DEFAULT NULL COMMENT '耗时毫秒',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_exts_pel_exec (execution_id),
    KEY idx_exts_pel_tenant (tenant_id, plugin_id, created_at),
    KEY idx_exts_pel_plugin (plugin_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Studio 插件执行日志';

CREATE TABLE exts_audit_log (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    trace_id            VARCHAR(64)     DEFAULT NULL COMMENT '链路ID',
    user_id             VARCHAR(64)     DEFAULT NULL COMMENT '操作用户ID',
    action              VARCHAR(80)     NOT NULL COMMENT '操作动作',
    resource_type       VARCHAR(50)     DEFAULT NULL COMMENT '资源类型',
    resource_id         VARCHAR(100)    DEFAULT NULL COMMENT '资源ID',
    result              VARCHAR(20)     NOT NULL COMMENT '结果 SUCCESS/FAILED',
    detail              TEXT            DEFAULT NULL COMMENT '详情',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_exts_audit_tenant_time (tenant_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Studio 审计日志';

-- ============================================================
-- 6. Studio Generator（gen_*，bone-engine/studio-generator）
-- ============================================================

DROP TABLE IF EXISTS gen_code_generation_history;
DROP TABLE IF EXISTS gen_generation_task;
DROP TABLE IF EXISTS gen_column_metadata;
DROP TABLE IF EXISTS gen_table_metadata;
DROP TABLE IF EXISTS gen_code_template;
DROP TABLE IF EXISTS gen_type_mapping;
DROP TABLE IF EXISTS gen_data_source;

CREATE TABLE gen_data_source (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(100)    NOT NULL COMMENT '数据源名称',
    db_type             VARCHAR(32)     NOT NULL COMMENT '数据库类型 MYSQL/POSTGRESQL/...',
    host                VARCHAR(255)    NOT NULL COMMENT '主机',
    port                INT             NOT NULL COMMENT '端口',
    db_name             VARCHAR(128)    NOT NULL COMMENT '库名',
    username            VARCHAR(128)    NOT NULL COMMENT '用户名',
    password_encrypted  VARCHAR(512)    NOT NULL COMMENT '密码（加密存储）',
    params              VARCHAR(500)    DEFAULT NULL COMMENT 'JDBC 附加参数',
    is_enabled          TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用',
    last_test_at        DATETIME(3)     DEFAULT NULL COMMENT '最近连通测试时间',
    last_test_result    VARCHAR(20)     DEFAULT NULL COMMENT '最近测试结果 SUCCESS/FAILED',
    last_test_message   VARCHAR(500)    DEFAULT NULL COMMENT '最近测试消息',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_gen_ds_tenant_name (tenant_id, name, deleted),
    KEY idx_gen_ds_tenant (tenant_id, deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='代码生成数据源';

CREATE TABLE gen_table_metadata (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    data_source_id      VARCHAR(64)     NOT NULL COMMENT '数据源ID（与 gen_data_source 或过渡期字符串ID）',
    table_schema        VARCHAR(128)    DEFAULT NULL COMMENT '库/schema',
    original_table_name VARCHAR(128)    NOT NULL COMMENT '物理表名',
    custom_entity_name  VARCHAR(128)    DEFAULT NULL COMMENT '自定义实体名',
    module_name         VARCHAR(100)    DEFAULT NULL COMMENT '模块名',
    table_comment       VARCHAR(500)    DEFAULT NULL COMMENT '表注释',
    sync_status         VARCHAR(20)     NOT NULL DEFAULT 'SYNCED' COMMENT '同步状态',
    last_sync_at        DATETIME(3)     DEFAULT NULL COMMENT '最近同步时间',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_gen_tm_ds_table (tenant_id, data_source_id, original_table_name, deleted),
    KEY idx_gen_tm_ds (data_source_id, deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='代码生成表元数据';

CREATE TABLE gen_column_metadata (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    table_metadata_id   BIGINT          NOT NULL COMMENT '所属 gen_table_metadata.id',
    original_column_name VARCHAR(128)   NOT NULL COMMENT '物理列名',
    custom_field_name   VARCHAR(128)    DEFAULT NULL COMMENT '自定义字段名',
    jdbc_type           VARCHAR(64)     DEFAULT NULL COMMENT 'JDBC 类型名',
    java_type           VARCHAR(128)    DEFAULT NULL COMMENT 'Java 类型',
    column_type         VARCHAR(64)     DEFAULT NULL COMMENT '数据库列类型',
    column_length       INT             DEFAULT NULL COMMENT '长度',
    precision_value     INT             DEFAULT NULL COMMENT '精度',
    scale_value         INT             DEFAULT NULL COMMENT '小数位',
    is_nullable         TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否可空',
    is_primary_key      TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否主键',
    is_autoincrement    TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否自增',
    default_value       VARCHAR(500)    DEFAULT NULL COMMENT '默认值',
    column_comment      VARCHAR(500)    DEFAULT NULL COMMENT '列注释',
    sort_order          INT             NOT NULL DEFAULT 0 COMMENT '排序',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_gen_cm_table (table_metadata_id, deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='代码生成列元数据';

CREATE TABLE gen_code_template (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    name                VARCHAR(200)    NOT NULL COMMENT '模板名称',
    code                VARCHAR(200)    NOT NULL COMMENT '模板编码',
    description         TEXT            DEFAULT NULL COMMENT '描述',
    type                VARCHAR(50)     NOT NULL COMMENT '模板类型',
    language            VARCHAR(20)     NOT NULL DEFAULT 'java' COMMENT '语言',
    engine              VARCHAR(20)     NOT NULL DEFAULT 'FREEMARKER' COMMENT '模板引擎',
    template_version    VARCHAR(50)     NOT NULL DEFAULT '1.0.0' COMMENT '模板语义版本',
    content             MEDIUMTEXT      NOT NULL COMMENT '模板内容',
    sample_output       MEDIUMTEXT      DEFAULT NULL COMMENT '示例输出',
    status              VARCHAR(20)     NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/PUBLISHED',
    published_at        DATETIME(3)     DEFAULT NULL COMMENT '发布时间',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_gen_ct_code_ver (tenant_id, code, template_version, deleted),
    KEY idx_gen_ct_tenant (tenant_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='代码生成模板';

-- ------------------------------------------------------------
-- studio-generator 内置模板种子（E-3.7）：type/code 与 classpath templates/{code}.ftl 对齐
--
-- content 一律空串（''）：内置模板的唯一真源是 classpath 下的 .ftl，生成期自动回落读取。
-- 该列 NOT NULL，故不能写 NULL；口径与 scripts/migration/0009、0015 一致（空串=内置、非空=用户自定义）。
-- 早前在库里复制了一份正文，随模板改造已漂移成引用 domain.entity 包与 column.isPrimaryKey
-- 等不存在的属性——content 非空时生成任务会直接抛 InvalidReferenceException 失败。
-- content 非空表示用户自定义模板（覆盖内置模板），预览与校验同口径。
-- 12 个类型覆盖一个聚合的完整骨架（domain → application → adapter），缺一不可。
-- tenant_id=0 平台租户。
-- ------------------------------------------------------------
INSERT INTO gen_code_template (
    id, tenant_id, name, code, description, type, language, engine, template_version,
    content, sample_output, status, published_at, created_by, updated_by, deleted, version
) VALUES
(910000000000000001, 0, 'Java 聚合根', 'entity', '生成 domain/model/{聚合} 下的聚合根（TenantAggregateRoot + @Version）', 'entity', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000002, 0, '域仓储接口', 'repository', '生成 domain/repository 下的仓储接口（实现由 @EnableSqlRepositories 代理）', 'repository', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000003, 0, '创建命令', 'createCommand', '生成 application/command 下的 Create*Command（record 不可变入参）', 'createCommand', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000004, 0, '更新命令', 'updateCommand', '生成 application/command 下的 Update*Command（record，首参为聚合 id）', 'updateCommand', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000005, 0, '应用层读模型', 'queryDto', '生成 application/query/dto 下的 *Dto（应用层出站契约）', 'queryDto', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000006, 0, '应用服务', 'applicationService', '生成 application 下的 *ApplicationService（CRUD + 乐观锁翻译）', 'applicationService', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000007, 0, '创建请求体', 'createRequest', '生成 adapter/web/dto/request 下的 Create*Req（jakarta.validation 约束）', 'createRequest', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000008, 0, '更新请求体', 'updateRequest', '生成 adapter/web/dto/request 下的 Update*Req（不含 id）', 'updateRequest', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000009, 0, '分页查询入参', 'pageQuery', '生成 adapter/web/dto/request 下的 *PageQry（@Min/@Max 兜边界）', 'pageQuery', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000010, 0, '响应契约', 'response', '生成 adapter/web/dto/response 下的 *Resp（E-13.1 命名）', 'response', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000011, 0, 'Web 装配器', 'assembler', '生成 adapter/web/assembler 下的 MapStruct 装配器', 'assembler', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0),
(910000000000000012, 0, 'Web 控制器', 'controller', '生成 adapter/web/controller 下的控制器（ApiResponse 信封 + 校验）', 'controller', 'java', 'FREEMARKER', '1.0.0',
    '', NULL, 'PUBLISHED', NOW(3), 1, 1, 0, 0);


CREATE TABLE gen_type_mapping (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    database_type       VARCHAR(32)     NOT NULL COMMENT '数据库类型',
    jdbc_type_name      VARCHAR(64)     NOT NULL COMMENT 'JDBC 类型',
    java_type           VARCHAR(128)    NOT NULL COMMENT '映射 Java 类型',
    precision_expr      VARCHAR(200)    DEFAULT NULL COMMENT '精度表达式',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_gen_type_map (tenant_id, database_type, jdbc_type_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='JDBC 到 Java 类型映射';

CREATE TABLE gen_generation_task (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    task_id             VARCHAR(64)     NOT NULL COMMENT '任务业务ID（UUID）',
    project_name        VARCHAR(200)    NOT NULL COMMENT '工程名',
    base_package        VARCHAR(300)    NOT NULL COMMENT '基础包名',
    module_name         VARCHAR(100)    DEFAULT NULL COMMENT '模块名',
    data_source_id      BIGINT          DEFAULT NULL COMMENT '数据源ID',
    table_names         JSON            DEFAULT NULL COMMENT '表名列表',
    template_ids        JSON            DEFAULT NULL COMMENT '模板ID列表',
    gen_config          JSON            DEFAULT NULL COMMENT '生成配置',
    generated_files     JSON            DEFAULT NULL COMMENT '生成文件清单',
    zip_url             VARCHAR(512)    DEFAULT NULL COMMENT '产物 ZIP 地址',
    status              VARCHAR(20)     NOT NULL DEFAULT 'PENDING' COMMENT '任务状态',
    error_message       TEXT            DEFAULT NULL COMMENT '失败原因',
    started_at          DATETIME(3)     DEFAULT NULL COMMENT '开始时间',
    completed_at        DATETIME(3)     DEFAULT NULL COMMENT '完成时间',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_gen_gt_task (task_id, deleted),
    KEY idx_gen_gt_tenant (tenant_id, status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='代码生成任务';

CREATE TABLE gen_code_generation_history (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    task_id             VARCHAR(64)     NOT NULL COMMENT '关联任务ID',
    template_id         VARCHAR(512)    DEFAULT NULL COMMENT '模板ID（多模板以逗号分隔）',
    template_name       VARCHAR(200)    DEFAULT NULL COMMENT '模板名称',
    generation_name     VARCHAR(200)    DEFAULT NULL COMMENT '生成批次名称',
    data_source_id      VARCHAR(64)     DEFAULT NULL COMMENT '数据源ID',
    table_names         JSON            DEFAULT NULL COMMENT '表名列表',
    base_package        VARCHAR(300)    DEFAULT NULL COMMENT '基础包名',
    module_name         VARCHAR(100)    DEFAULT NULL COMMENT '模块名',
    status              VARCHAR(20)     NOT NULL DEFAULT 'PENDING' COMMENT '状态',
    file_count          INT             DEFAULT NULL COMMENT '生成文件数',
    execution_time      BIGINT          DEFAULT NULL COMMENT '耗时毫秒',
    output_path         VARCHAR(512)    DEFAULT NULL COMMENT '输出路径',
    error_message       TEXT            DEFAULT NULL COMMENT '错误信息',
    started_at          DATETIME(3)     DEFAULT NULL COMMENT '开始时间',
    completed_at        DATETIME(3)     DEFAULT NULL COMMENT '完成时间',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_gen_cgh_task (task_id),
    KEY idx_gen_cgh_tenant (tenant_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='代码生成历史';

-- ============================================================
-- 7. 统一控制台（cnsl_*）
-- ============================================================

DROP TABLE IF EXISTS cnsl_recent_access;
DROP TABLE IF EXISTS cnsl_notification;
DROP TABLE IF EXISTS cnsl_dashboard_widget;

CREATE TABLE cnsl_dashboard_widget (
    id                  BIGINT          NOT NULL COMMENT 'Widget主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    user_id             BIGINT          NOT NULL COMMENT '用户ID',
    type                VARCHAR(50)     NOT NULL COMMENT 'Widget类型',
    config              JSON            NOT NULL COMMENT 'Widget配置',
    position_x          INT             NOT NULL DEFAULT 0 COMMENT 'X轴位置',
    position_y          INT             NOT NULL DEFAULT 0 COMMENT 'Y轴位置',
    width               INT             NOT NULL DEFAULT 4 COMMENT '宽度（栅格）',
    height              INT             NOT NULL DEFAULT 1 COMMENT '高度（行）',
    is_enabled          TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用',
    sort_order          INT             NOT NULL DEFAULT 0 COMMENT '排序号',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_cnsl_dw_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='仪表盘Widget配置';

CREATE TABLE cnsl_notification (
    id                  BIGINT          NOT NULL COMMENT '通知主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    user_id             BIGINT          NOT NULL COMMENT '用户ID',
    type                VARCHAR(50)     NOT NULL COMMENT '通知类型',
    title               VARCHAR(200)    NOT NULL COMMENT '通知标题',
    content             TEXT            DEFAULT NULL COMMENT '通知内容',
    action_url          VARCHAR(500)    DEFAULT NULL COMMENT '操作链接',
    is_read             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否已读',
    read_at             DATETIME(3)     DEFAULT NULL COMMENT '阅读时间',
    source_module       VARCHAR(50)     NOT NULL COMMENT '来源模块',
    source_event_id     VARCHAR(64)     DEFAULT NULL COMMENT '来源事件ID',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_cnsl_notif_user_read (user_id, is_read),
    KEY idx_cnsl_notif_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知';

CREATE TABLE cnsl_recent_access (
    id                  BIGINT          NOT NULL COMMENT '访问记录主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    user_id             BIGINT          NOT NULL COMMENT '用户ID',
    resource_type       VARCHAR(50)     NOT NULL COMMENT '资源类型',
    resource_id         VARCHAR(200)    NOT NULL COMMENT '资源ID',
    resource_name       VARCHAR(200)    NOT NULL COMMENT '资源名称',
    access_url          VARCHAR(500)    NOT NULL COMMENT '访问URL',
    accessed_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '访问时间',
    PRIMARY KEY (id),
    KEY idx_cnsl_ra_user (user_id, accessed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='最近访问记录';

-- ============================================================
-- 8. 主数据管理（mdm_*，bone-platform/bone-masterdata）
-- ============================================================

DROP TABLE IF EXISTS mdm_feedback;
DROP TABLE IF EXISTS mdm_model_drift;
DROP TABLE IF EXISTS mdm_quality_issue;
DROP TABLE IF EXISTS mdm_reference_value;
DROP TABLE IF EXISTS mdm_reference_set;
DROP TABLE IF EXISTS mdm_steward_scope;
DROP TABLE IF EXISTS mdm_steward;
DROP TABLE IF EXISTS mdm_entity_subscription;
DROP TABLE IF EXISTS mdm_template_version;
DROP TABLE IF EXISTS mdm_domain_template;
DROP TABLE IF EXISTS mdm_qcheck_report;
DROP TABLE IF EXISTS mdm_qcheck_detail;
DROP TABLE IF EXISTS mdm_qcheck_task;
DROP TABLE IF EXISTS mdm_record_category;
DROP TABLE IF EXISTS mdm_category;
DROP TABLE IF EXISTS mdm_field;
DROP TABLE IF EXISTS mdm_record_version;
DROP TABLE IF EXISTS mdm_record;
DROP TABLE IF EXISTS mdm_entity;

CREATE TABLE mdm_entity (
    id                  BIGINT          NOT NULL COMMENT '主数据实体主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    meta_entity_id      BIGINT          DEFAULT NULL COMMENT '来源 meta_entity.id（ADR-0017 血缘追溯，可空=租户自建）',
    entity_code         VARCHAR(200)    DEFAULT NULL COMMENT '主数据实体编码（租户内唯一，存量迁移数据可空）',
    entity_name         VARCHAR(200)    NOT NULL COMMENT '显示名称',
    description         TEXT            DEFAULT NULL COMMENT '描述',
    category            VARCHAR(100)    DEFAULT NULL COMMENT '分类标签（存量兼容列）',
    domain_code         VARCHAR(64)     DEFAULT NULL COMMENT '业务域编码：CUSTOMER/SUPPLIER/MATERIAL/ORG/FIN_ACCOUNT/EMPLOYEE/PROJECT',
    template_id         BIGINT          DEFAULT NULL COMMENT '来源域模板ID（mdm_domain_template.id，可空=租户自建）',
    template_version    VARCHAR(32)     DEFAULT NULL COMMENT '实例化时的模板版本号',
    owning_app_id       BIGINT          DEFAULT NULL COMMENT '责任归口应用ID（bone_application.id，可空=平台共享域）',
    governance_tier     VARCHAR(16)     NOT NULL DEFAULT 'L1' COMMENT '治理等级：L1-轻量 L2-标准 L3-严格（推导 is_versioning/workflow_enabled）',
    is_versioning       TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否启用版本控制（由 governance_tier 推导）',
    workflow_enabled    TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否启用审批流（由 governance_tier 推导）',
    status              VARCHAR(32)     NOT NULL DEFAULT 'DRAFT' COMMENT '状态：DRAFT-草稿 PENDING_REVIEW-待评审 APPROVED-已审批 PUBLISHED-已发布 DISABLED-已停用 RETIRED-已退役（UC-MD-T7 审批流）',
    submitted_by        BIGINT          DEFAULT NULL COMMENT '提交评审人ID（审批流）',
    submitted_at        DATETIME(3)     DEFAULT NULL COMMENT '提交评审时间',
    approved_by         BIGINT          DEFAULT NULL COMMENT '审批通过人ID',
    approved_at         DATETIME(3)     DEFAULT NULL COMMENT '审批通过时间',
    rejected_by         BIGINT          DEFAULT NULL COMMENT '驳回人ID',
    reject_reason       VARCHAR(512)    DEFAULT NULL COMMENT '驳回原因',
    reject_at           DATETIME(3)     DEFAULT NULL COMMENT '驳回时间',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_entity_code (tenant_id, entity_code, deleted),
    UNIQUE KEY uk_mdm_entity_meta (tenant_id, meta_entity_id, deleted),
    KEY idx_mdm_entity_status (status),
    KEY idx_mdm_entity_domain (domain_code),
    KEY idx_mdm_entity_template (template_id),
    KEY idx_mdm_entity_owner (owning_app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据实体（G1 收敛后真源，替代 md_entity）';

CREATE TABLE mdm_record (
    id                  BIGINT          NOT NULL COMMENT '记录主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    mdm_entity_id       BIGINT          NOT NULL COMMENT '主数据实体ID',
    record_code         VARCHAR(200)    DEFAULT NULL COMMENT '业务唯一编码（租户+实体内唯一；存量迁移数据可空）',
    display_name        VARCHAR(500)    DEFAULT NULL COMMENT '显示名称（存量迁移数据可空）',
    current_data        JSON            NOT NULL COMMENT '当前生效属性数据',
    status              VARCHAR(32)     NOT NULL DEFAULT 'DRAFT' COMMENT '状态：DRAFT/PENDING_APPROVAL/APPROVED/PUBLISHED/SUPERSEDED/ARCHIVED',
    version_number      INT             NOT NULL DEFAULT 1 COMMENT '当前版本号',
    effective_from      DATETIME(3)     DEFAULT NULL COMMENT '生效开始时间',
    effective_to        DATETIME(3)     DEFAULT NULL COMMENT '生效结束时间',
    is_current          TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否当前有效版本',
    parent_record_id    BIGINT          DEFAULT NULL COMMENT '父记录ID（黄金记录合并后的来源）',
    submitted_by        BIGINT          DEFAULT NULL COMMENT '审批提交人ID（SoD 校验用）',
    publish_time        DATETIME(3)     DEFAULT NULL COMMENT '发布时间',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_record_code (tenant_id, mdm_entity_id, record_code, deleted),
    KEY idx_mdm_record_entity (mdm_entity_id),
    KEY idx_mdm_record_status (status),
    KEY idx_mdm_record_parent (parent_record_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据记录';

CREATE TABLE mdm_record_version (
    id                  BIGINT          NOT NULL COMMENT '版本历史主键（Snowflake）',
    record_id           BIGINT          NOT NULL COMMENT '关联记录ID',
    version_number      INT             NOT NULL COMMENT '版本号',
    data                JSON            NOT NULL COMMENT '属性快照',
    status              VARCHAR(20)     NOT NULL COMMENT '版本状态',
    change_description  TEXT            DEFAULT NULL COMMENT '变更说明',
    approved_by         BIGINT          DEFAULT NULL COMMENT '审批人ID',
    approved_at         DATETIME(3)     DEFAULT NULL COMMENT '审批时间',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_rv_record_version (record_id, version_number),
    KEY idx_mdm_rv_record (record_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据记录版本历史';

CREATE TABLE mdm_category (
    id                  BIGINT          NOT NULL COMMENT '分类主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    mdm_entity_id       BIGINT          NOT NULL COMMENT '主数据实体ID',
    name                VARCHAR(200)    NOT NULL COMMENT '分类名称',
    code                VARCHAR(100)    NOT NULL COMMENT '分类编码',
    description         VARCHAR(500)    DEFAULT NULL COMMENT '描述',
    parent_category_id  BIGINT          DEFAULT NULL COMMENT '父分类ID',
    level               INT             NOT NULL DEFAULT 0 COMMENT '层级',
    sort_order          INT             NOT NULL DEFAULT 0 COMMENT '排序号',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_cat_code (tenant_id, mdm_entity_id, code, deleted),
    KEY idx_mdm_cat_parent (parent_category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据分类';

CREATE TABLE mdm_record_category (
    id                  BIGINT          NOT NULL COMMENT '关联主键（Snowflake）',
    record_id           BIGINT          NOT NULL COMMENT '主数据记录ID',
    category_id         BIGINT          NOT NULL COMMENT '分类ID',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_rc_record_category (record_id, category_id),
    KEY idx_mdm_rc_category (category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据记录分类关联';

CREATE TABLE mdm_qcheck_task (
    id                  BIGINT          NOT NULL COMMENT '检查任务主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    mdm_entity_id       BIGINT          NOT NULL COMMENT '主数据实体ID',
    check_name          VARCHAR(200)    NOT NULL COMMENT '检查任务名称',
    status              VARCHAR(20)     NOT NULL DEFAULT 'PENDING' COMMENT '状态',
    total_records       INT             NOT NULL DEFAULT 0 COMMENT '检查记录总数',
    passed_records      INT             NOT NULL DEFAULT 0 COMMENT '通过记录数',
    failed_records      INT             NOT NULL DEFAULT 0 COMMENT '失败记录数',
    parameters          JSON            DEFAULT NULL COMMENT '检查参数',
    started_at          DATETIME(3)     DEFAULT NULL COMMENT '开始时间',
    completed_at        DATETIME(3)     DEFAULT NULL COMMENT '完成时间',
    error_message       TEXT            DEFAULT NULL COMMENT '失败原因',
    created_by          BIGINT          DEFAULT NULL COMMENT '触发人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     DEFAULT NULL COMMENT '更新时间（由领域行为赋值，SDK 不自动填）',
    PRIMARY KEY (id),
    KEY idx_mdm_qctask_entity (mdm_entity_id),
    KEY idx_mdm_qctask_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据质量检查任务';

CREATE TABLE mdm_qcheck_detail (
    id                  BIGINT          NOT NULL COMMENT '明细主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    check_id            BIGINT          NOT NULL COMMENT '质量检查任务ID',
    rule_id             BIGINT          NOT NULL COMMENT '质量规则ID',
    record_id           BIGINT          NOT NULL COMMENT '主数据记录ID',
    passed              TINYINT(1)      NOT NULL COMMENT '是否通过',
    message             TEXT            DEFAULT NULL COMMENT '检查消息',
    checked_at          DATETIME(3)     NOT NULL COMMENT '检查时间',
    PRIMARY KEY (id),
    KEY idx_mdm_qcd_check (check_id),
    KEY idx_mdm_qcd_rule (rule_id),
    KEY idx_mdm_qcd_record (record_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据质量检查明细';

CREATE TABLE mdm_qcheck_report (
    id                  BIGINT          NOT NULL COMMENT '报告主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    check_id            BIGINT          NOT NULL COMMENT '质量检查任务ID',
    report_data         JSON            NOT NULL COMMENT '报告数据',
    issue_count         INT             NOT NULL DEFAULT 0 COMMENT '质量问题数',
    report_url          VARCHAR(500)    DEFAULT NULL COMMENT '报告URL',
    created_by          BIGINT          DEFAULT NULL COMMENT '生成人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '生成时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_qrpt_check (check_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据质量检查报告';

-- ------------------------------------------------------------
-- 8.0 主数据字段（G1 收敛：新建以承接 md_field，ADR-0017 提及的 mdm_field）
-- ------------------------------------------------------------

CREATE TABLE mdm_field (
    id                      BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id               BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    master_data_entity_id   BIGINT          NOT NULL COMMENT '主数据实体ID（mdm_entity.id）',
    name                    VARCHAR(200)    NOT NULL COMMENT '字段名称',
    code                    VARCHAR(200)    NOT NULL COMMENT '字段编码',
    type                    VARCHAR(50)     NOT NULL COMMENT '字段类型',
    length                  INT             DEFAULT NULL COMMENT '字段长度',
    required                TINYINT(1)      DEFAULT 0 COMMENT '是否必填',
    default_value           VARCHAR(500)    DEFAULT NULL COMMENT '默认值',
    description             TEXT            DEFAULT NULL COMMENT '描述',
    sort_order              INT             DEFAULT 0 COMMENT '排序',
    source_type             VARCHAR(16)     NOT NULL DEFAULT 'TENANT' COMMENT '来源：TEMPLATE-模板字段（不可删）TENANT-租户扩展',
    enabled                 TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用（删除字段走软禁用，ADR-0017）',
    reference_set_code      VARCHAR(64)     DEFAULT NULL COMMENT '引用的参考数据集编码（值域校验，见 §2.3）',
    min_value               DECIMAL(30,6)  DEFAULT NULL COMMENT '数值字段取值下限（type=NUMBER 生效，空=不限）',
    max_value               DECIMAL(30,6)  DEFAULT NULL COMMENT '数值字段取值上限（type=NUMBER 生效，空=不限）',
    created_at              DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    created_by              BIGINT          DEFAULT NULL COMMENT '创建人',
    updated_at              DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    updated_by              BIGINT          DEFAULT NULL COMMENT '修改人',
    deleted                 TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version                 INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_mdm_field_tenant (tenant_id),
    UNIQUE KEY uk_mdm_field_entity_code (tenant_id, master_data_entity_id, code),
    KEY idx_mdm_field_entity (master_data_entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据字段（G1 收敛后真源，替代 md_field）';

-- ------------------------------------------------------------
-- 8.0.1 域模板（平台层 tenant_id=0，租户实例化；UC-P1/P2 + UC-T1）
-- ------------------------------------------------------------

CREATE TABLE mdm_domain_template (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（平台模板恒为 0）',
    domain_code         VARCHAR(64)     NOT NULL COMMENT '域编码：CUSTOMER/SUPPLIER/MATERIAL/ORG_UNIT/FIN_ACCOUNT/EMPLOYEE/PROJECT',
    domain_name         VARCHAR(200)    NOT NULL COMMENT '域名称',
    description         TEXT            DEFAULT NULL COMMENT '描述',
    current_version     VARCHAR(32)     NOT NULL DEFAULT '1.0.0' COMMENT '当前版本号',
    default_governance_tier VARCHAR(16) NOT NULL DEFAULT 'L1' COMMENT '默认治理等级：L1/L2/L3',
    field_schema        JSON            DEFAULT NULL COMMENT '默认字段集（JSON 数组）',
    rule_schema         JSON            DEFAULT NULL COMMENT '默认质量规则包（JSON 数组）',
    category_schema     JSON            DEFAULT NULL COMMENT '默认分类骨架（JSON 树）',
    status              VARCHAR(32)     NOT NULL DEFAULT 'DRAFT' COMMENT '状态：DRAFT-草稿 PUBLISHED-已发布 ARCHIVED-已归档',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_tpl_domain (tenant_id, domain_code, deleted),
    KEY idx_mdm_tpl_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据域模板（平台层，租户只读实例化）';

CREATE TABLE mdm_template_version (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（恒为 0）',
    template_id         BIGINT          NOT NULL COMMENT '域模板ID',
    version_number      VARCHAR(32)     NOT NULL COMMENT '版本号（semver）',
    change_log          TEXT            DEFAULT NULL COMMENT '变更说明',
    field_schema        JSON            DEFAULT NULL COMMENT '该版本字段集快照',
    rule_schema         JSON            DEFAULT NULL COMMENT '该版本规则包快照',
    category_schema     JSON            DEFAULT NULL COMMENT '该版本分类骨架快照',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_tplv (template_id, version_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='域模板版本（租户自主选择是否跟随升级）';

-- ------------------------------------------------------------
-- 8.0.2 消费订阅与治理授权（UC-T8 / §4.3 Steward Scope）
-- ------------------------------------------------------------

CREATE TABLE mdm_entity_subscription (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    mdm_entity_id       BIGINT          NOT NULL COMMENT '主数据实体ID',
    app_id              BIGINT          NOT NULL COMMENT '消费应用ID（bone_application.id）',
    subscribe_mode      VARCHAR(32)     NOT NULL DEFAULT 'READ' COMMENT '订阅模式：READ-只读取数 EVENT-变更事件',
    status              VARCHAR(32)     NOT NULL DEFAULT 'PENDING' COMMENT '状态：PENDING-待批准 ACTIVE-已生效 REVOKED-已撤销',
    requested_by        BIGINT          DEFAULT NULL COMMENT '申请人ID',
    approved_by         BIGINT          DEFAULT NULL COMMENT '批准人ID',
    approved_at         DATETIME(3)     DEFAULT NULL COMMENT '批准时间',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_sub_entity_app (mdm_entity_id, app_id, subscribe_mode, deleted),
    KEY idx_mdm_sub_app (app_id),
    KEY idx_mdm_sub_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据消费订阅（应用×主数据域，N:M）';

CREATE TABLE mdm_steward (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    mdm_entity_id       BIGINT          NOT NULL COMMENT '主数据实体ID',
    account_id          BIGINT          NOT NULL COMMENT 'IAM 账号ID',
    role_type           VARCHAR(32)     NOT NULL COMMENT '治理角色：OWNER-数据责任人 STEWARD-数据管家 APPROVER-审批人',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     DEFAULT NULL COMMENT '更新时间（HC-008 必备列，0018 补齐；由领域行为赋值，SDK 不自动填）',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_steward (mdm_entity_id, account_id, role_type),
    KEY idx_mdm_steward_account (account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据治理角色指派（Data Owner / Steward / Approver）';

CREATE TABLE mdm_steward_scope (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    steward_id          BIGINT          NOT NULL COMMENT 'mdm_steward.id',
    scope_type          VARCHAR(32)     NOT NULL DEFAULT 'ALL' COMMENT '范围类型：ALL-全域 CATEGORY-分类子树 ORG-组织范围',
    scope_value         VARCHAR(200)    DEFAULT NULL COMMENT '范围值（分类ID 或 组织ID；ALL 时为空）',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_mdm_scope_steward (steward_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='数据管家授权范围（记录级数据权限）';

-- ------------------------------------------------------------
-- 8.0.3 参考数据（§2.3，与主数据分离治理）
-- ------------------------------------------------------------

CREATE TABLE mdm_reference_set (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（2026-09-26 裁决 §8 约束6：值域为平台全局目录恒为 0，列仅为 DDL 基线保留）',
    set_code            VARCHAR(64)     NOT NULL COMMENT '值域编码：CURRENCY/COUNTRY/INDUSTRY/UOM/...',
    set_name            VARCHAR(200)    NOT NULL COMMENT '值域名称',
    external_standard   VARCHAR(64)     DEFAULT NULL COMMENT '外部标准：ISO4217/GB2260 等',
    description         TEXT            DEFAULT NULL COMMENT '描述',
    status              VARCHAR(32)     NOT NULL DEFAULT 'PUBLISHED' COMMENT '状态：DRAFT/PUBLISHED/ARCHIVED',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_refset_code (set_code, deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='参考数据值域（平台全局目录，非租户作用域；租户只读可扩私有值）';

CREATE TABLE mdm_reference_value (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（2026-09-26 overlay 拆分：平台值恒为 0，列仅为 DDL 基线保留；租户私有值在 mdm_reference_value_tenant）',
    set_id              BIGINT          NOT NULL COMMENT '值域ID',
    value_code          VARCHAR(100)    NOT NULL COMMENT '值编码',
    value_name          VARCHAR(200)    NOT NULL COMMENT '值名称',
    external_code       VARCHAR(100)    DEFAULT NULL COMMENT '外部标准码（ISO/GB）',
    sort_order          INT             NOT NULL DEFAULT 0 COMMENT '排序号',
    enabled             TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_refval (set_id, value_code, deleted),
    KEY idx_mdm_refval_set (set_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='参考数据值（平台标准值，非租户作用域；租户私有扩展值见 mdm_reference_value_tenant）';

CREATE TABLE mdm_reference_value_tenant (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL COMMENT '租户ID（租户私有扩展值，SDK 严格过滤/回填）',
    set_id              BIGINT          NOT NULL COMMENT '值域ID（引用平台值域 mdm_reference_set.id）',
    value_code          VARCHAR(100)    NOT NULL COMMENT '值编码（不得与同值域平台值/其他租户已用编码重码，应用服务跨表校验）',
    value_name          VARCHAR(200)    NOT NULL COMMENT '值名称',
    external_code       VARCHAR(100)    DEFAULT NULL COMMENT '外部标准码（ISO/GB），租户私有值可空',
    sort_order          INT             NOT NULL DEFAULT 0 COMMENT '排序号',
    enabled             TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    UNIQUE KEY uk_mdm_refval_tenant (tenant_id, set_id, value_code, deleted),
    KEY idx_mdm_refval_tenant_set (set_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='参考数据租户私有扩展值（2026-09-26 overlay 拆分，§8 约束6）';

-- ------------------------------------------------------------
-- 8.0.4 质量整改工单 / 模型漂移 / 下游反馈（UC-T9 / UC-T10 / UC-C4）
-- ------------------------------------------------------------

CREATE TABLE mdm_quality_issue (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    mdm_entity_id       BIGINT          NOT NULL COMMENT '主数据实体ID',
    record_id           BIGINT          DEFAULT NULL COMMENT '关联记录ID',
    check_id            BIGINT          DEFAULT NULL COMMENT '来源质检任务ID',
    rule_id             BIGINT          DEFAULT NULL COMMENT '命中规则ID',
    issue_desc          VARCHAR(500)    NOT NULL COMMENT '问题描述',
    severity            VARCHAR(16)     NOT NULL DEFAULT 'MEDIUM' COMMENT '严重度：HIGH/MEDIUM/LOW',
    status              VARCHAR(32)     NOT NULL DEFAULT 'OPEN' COMMENT '状态：OPEN-待整改 FIXED-已整改 CLOSED-已关闭 IGNORED-已忽略',
    assignee_id         BIGINT          DEFAULT NULL COMMENT '指派处理人ID',
    due_at              DATETIME(3)     DEFAULT NULL COMMENT '整改期限',
    resolved_by         BIGINT          DEFAULT NULL COMMENT '处理人ID',
    resolved_at         DATETIME(3)     DEFAULT NULL COMMENT '处理时间',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_mdm_issue_entity (mdm_entity_id),
    KEY idx_mdm_issue_status (status),
    KEY idx_mdm_issue_assignee (assignee_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据质量整改工单';

CREATE TABLE mdm_model_drift (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    mdm_entity_id       BIGINT          NOT NULL COMMENT '主数据实体ID',
    meta_entity_id      BIGINT          NOT NULL COMMENT '来源 meta_entity.id',
    drift_type          VARCHAR(32)     NOT NULL COMMENT '漂移类型：FIELD_ADDED/FIELD_REMOVED/TYPE_CHANGED/NAME_CHANGED',
    field_code          VARCHAR(200)    DEFAULT NULL COMMENT '相关字段编码',
    old_value           VARCHAR(500)    DEFAULT NULL COMMENT '原值',
    new_value           VARCHAR(500)    DEFAULT NULL COMMENT '新值',
    destructive         TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否破坏性变更（破坏性须阻断并告警）',
    status              VARCHAR(32)     NOT NULL DEFAULT 'PENDING' COMMENT '处置：PENDING/SYNCED/IGNORED/BLOCKED',
    handled_by          BIGINT          DEFAULT NULL COMMENT '处置人ID',
    handled_at          DATETIME(3)     DEFAULT NULL COMMENT '处置时间',
    detected_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '发现时间',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_mdm_drift_entity (mdm_entity_id),
    KEY idx_mdm_drift_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='模型漂移（元数据↔主数据结构对账，禁止自动同步）';

CREATE TABLE mdm_feedback (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    mdm_entity_id       BIGINT          NOT NULL COMMENT '主数据实体ID',
    record_id           BIGINT          DEFAULT NULL COMMENT '关联记录ID（可空=新增申请）',
    app_id              BIGINT          DEFAULT NULL COMMENT '反馈来源应用ID',
    feedback_type       VARCHAR(32)     NOT NULL DEFAULT 'CORRECTION' COMMENT '类型：CORRECTION-修正 ADDITION-新增 DUPLICATE-重复',
    content             TEXT            NOT NULL COMMENT '反馈内容',
    suggested_data      JSON            DEFAULT NULL COMMENT '建议数据（JSON）',
    status              VARCHAR(32)     NOT NULL DEFAULT 'PENDING' COMMENT '状态：PENDING/ACCEPTED/REJECTED/DONE',
    assignee_id         BIGINT          DEFAULT NULL COMMENT '受理人ID（默认该域 Steward）',
    handled_by          BIGINT          DEFAULT NULL COMMENT '处理人ID',
    handled_result      TEXT            DEFAULT NULL COMMENT '处理结果',
    handled_at          DATETIME(3)     DEFAULT NULL COMMENT '处理时间',
    submitted_by        BIGINT          DEFAULT NULL COMMENT '提交人ID',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    version             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁',
    PRIMARY KEY (id),
    KEY idx_mdm_fb_entity (mdm_entity_id),
    KEY idx_mdm_fb_status (status),
    KEY idx_mdm_fb_assignee (assignee_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='下游数据问题反馈（反向闭环 UC-C4）';

-- ============================================================
-- 8.1 主数据运行时兼容表（bone-masterdata @Table md_*，收敛至 mdm_* 见详设）
-- ============================================================

DROP TABLE IF EXISTS md_record;
DROP TABLE IF EXISTS md_entity;
DROP TABLE IF EXISTS md_lineage;
DROP TABLE IF EXISTS md_standard;
DROP TABLE IF EXISTS ntf_message;

CREATE TABLE md_entity (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    meta_entity_id      BIGINT          DEFAULT NULL COMMENT '来源 meta_entity.id（ADR-0002）',
    name                VARCHAR(200)    NOT NULL COMMENT '实体名称',
    description         TEXT            DEFAULT NULL COMMENT '描述',
    category            VARCHAR(100)    DEFAULT NULL COMMENT '分类',
    status              VARCHAR(32)     NOT NULL DEFAULT 'DRAFT' COMMENT '状态',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_md_entity_tenant (tenant_id),
    UNIQUE KEY uk_md_entity_tenant_name (tenant_id, name),
    UNIQUE KEY uk_md_entity_meta (meta_entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据实体（运行时兼容）';

CREATE TABLE md_record (
    id                      BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id               BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    master_data_entity_id   BIGINT          NOT NULL COMMENT '主数据实体ID',
    data                    JSON            NOT NULL COMMENT '记录 JSON 数据',
    status                  VARCHAR(32)     NOT NULL DEFAULT 'DRAFT' COMMENT '状态',
    created_at              DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at              DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    publish_time            DATETIME(3)     DEFAULT NULL COMMENT '发布时间',
    PRIMARY KEY (id),
    KEY idx_md_record_tenant (tenant_id),
    KEY idx_md_record_entity (master_data_entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据记录（运行时兼容）';

CREATE TABLE IF NOT EXISTS md_field (
    id                      BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id               BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    master_data_entity_id   BIGINT          NOT NULL COMMENT '主数据实体ID',
    name                    VARCHAR(200)    NOT NULL COMMENT '字段名称',
    code                    VARCHAR(200)    NOT NULL COMMENT '字段编码',
    type                    VARCHAR(50)     NOT NULL COMMENT '字段类型',
    length                  INT             DEFAULT NULL COMMENT '字段长度',
    required                TINYINT(1)      DEFAULT 0 COMMENT '是否必填',
    default_value           VARCHAR(500)    DEFAULT NULL COMMENT '默认值',
    description             TEXT            DEFAULT NULL COMMENT '描述',
    sort_order              INT             DEFAULT 0 COMMENT '排序',
    created_at              DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    created_by              BIGINT          DEFAULT NULL COMMENT '创建人',
    updated_at              DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    updated_by              BIGINT          DEFAULT NULL COMMENT '修改人',
    deleted                 TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    KEY idx_md_field_tenant (tenant_id),
    UNIQUE KEY uk_md_field_tenant_entity_name (tenant_id, master_data_entity_id, name),
    KEY idx_md_field_entity (master_data_entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='主数据字段';

CREATE TABLE md_lineage (
    id                  BIGINT          NOT NULL COMMENT '血缘记录主键（分布式ID）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（SDK 自动过滤/回填）',
    source_entity       VARCHAR(200)    DEFAULT NULL COMMENT '来源实体',
    source_field        VARCHAR(200)    DEFAULT NULL COMMENT '来源字段',
    transform_type      VARCHAR(100)    DEFAULT NULL COMMENT '转换类型',
    target_entity       VARCHAR(200)    DEFAULT NULL COMMENT '目标实体',
    target_field        VARCHAR(200)    DEFAULT NULL COMMENT '目标字段',
    schema_name         VARCHAR(200)    DEFAULT NULL COMMENT 'Schema 名称',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_lineage_tenant (tenant_id),
    KEY idx_lineage_source (source_entity),
    KEY idx_lineage_target (target_entity)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='数据血缘记录';

CREATE TABLE md_standard (
    id                  BIGINT          NOT NULL COMMENT '数据标准主键（分布式ID）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    entity_code         VARCHAR(200)    DEFAULT NULL COMMENT '实体编码',
    field_code          VARCHAR(200)    DEFAULT NULL COMMENT '字段编码',
    rule_type           TINYINT         DEFAULT NULL COMMENT '规则类型（StandardRuleType.code，与 RuleSeverity 同口径）',
    pattern             VARCHAR(500)    DEFAULT NULL COMMENT '规则表达式/模式',
    ref_code            VARCHAR(200)    DEFAULT NULL COMMENT '引用编码',
    description         VARCHAR(500)    DEFAULT NULL COMMENT '描述',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_std_entity (entity_code),
    KEY idx_std_field (field_code),
    KEY idx_std_tenant (tenant_id),
    UNIQUE KEY uk_std_tenant_entity_field (tenant_id, entity_code, field_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='数据标准';

CREATE TABLE ntf_message (
    id                  BIGINT          NOT NULL COMMENT '站内信主键（分布式ID）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID（R9 隔离维度）',
    user_id             BIGINT          NOT NULL COMMENT '接收用户ID',
    title               VARCHAR(200)    DEFAULT NULL COMMENT '标题',
    content             TEXT            DEFAULT NULL COMMENT '内容',
    level               VARCHAR(20)     DEFAULT NULL COMMENT '级别（INFO/WARN/ERROR）',
    is_read             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否已读（0=未读 1=已读）',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_ntf_tenant_user (tenant_id, user_id),
    KEY idx_ntf_user_read (user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='站内信';

-- ============================================================
-- 增量迁移：修复实体与表结构不一致
-- ============================================================

-- sys_alert_event 的 rule_name 列与 status 默认值已在上面的 CREATE 段定义，
-- 全量重建场景下无需增量 ALTER（原 ADD COLUMN IF NOT EXISTS / ALTER COLUMN 为
-- 非 MySQL 语法且冗余，已移除）。

-- ============================================================
-- 9. 应用与模块（bone-platform/bone-application）
-- ============================================================

CREATE TABLE IF NOT EXISTS `bone_application` (
  `id` BIGINT NOT NULL COMMENT '主键',
  `tenant_id` BIGINT NOT NULL DEFAULT 0 COMMENT '租户ID',
  `name` VARCHAR(128) NOT NULL COMMENT '应用名称',
  `code` VARCHAR(64) NOT NULL COMMENT '应用编码',
  `description` VARCHAR(512) DEFAULT NULL COMMENT '描述',
  `icon` VARCHAR(64) DEFAULT 'appstore' COMMENT '图标',
  `status` TINYINT NOT NULL DEFAULT 0 COMMENT '0-启用 1-停用',
  `created_by` BIGINT DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_by` BIGINT DEFAULT NULL,
  `updated_at` DATETIME(3) DEFAULT NULL,
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `version` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_tenant_id` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='应用表';

CREATE TABLE IF NOT EXISTS `bone_module` (
  `id` BIGINT NOT NULL COMMENT '主键',
  `tenant_id` BIGINT NOT NULL DEFAULT 0 COMMENT '租户ID',
  `app_id` BIGINT NOT NULL COMMENT '所属应用ID',
  `name` VARCHAR(128) NOT NULL COMMENT '模块名称',
  `code` VARCHAR(64) NOT NULL COMMENT '模块编码',
  `description` VARCHAR(512) DEFAULT NULL COMMENT '描述',
  `status` TINYINT NOT NULL DEFAULT 0 COMMENT '0-启用 1-停用 2-归档',
  `sort_order` INT NOT NULL DEFAULT 0 COMMENT '排序号',
  `created_by` BIGINT DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_by` BIGINT DEFAULT NULL,
  `updated_at` DATETIME(3) DEFAULT NULL,
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `version` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_app_id` (`app_id`),
  KEY `idx_tenant_id` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='模块表';

CREATE TABLE IF NOT EXISTS `bone_app_permission` (
  `id` BIGINT NOT NULL COMMENT '主键',
  `tenant_id` BIGINT NOT NULL DEFAULT 0 COMMENT '租户ID',
  `app_id` BIGINT NOT NULL COMMENT '应用ID',
  `user_id` BIGINT NOT NULL COMMENT '用户ID',
  `role` VARCHAR(32) NOT NULL COMMENT '应用角色：ADMIN / DEVELOPER / VIEWER',
  `created_by` BIGINT DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_by` BIGINT DEFAULT NULL,
  `updated_at` DATETIME(3) DEFAULT NULL,
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `version` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_app_user` (`app_id`, `user_id`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_tenant_id` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='应用权限表';

-- ------------------------------------------------------------
-- 10. AI 证据链（bone-ai-trace）：LLM 调用留痕快照（输入哈希 + IR + 引擎版本三元组）
-- ------------------------------------------------------------
CREATE TABLE ai_trace_snapshot (
    id                  BIGINT          NOT NULL COMMENT '证据快照主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    trace_id            VARCHAR(64)     NOT NULL COMMENT 'LLM调用追踪ID（回放关联键）',
    evidence_type       VARCHAR(32)     NOT NULL COMMENT '证据类型（LLM_CALL）',
    input_hash          VARCHAR(64)     NOT NULL COMMENT '输入IR的SHA-256（防篡改校验）',
    engine_version      VARCHAR(128)    DEFAULT NULL COMMENT '引擎/模型版本（回放复现）',
    payload             MEDIUMTEXT      DEFAULT NULL COMMENT '证据IR（请求+响应JSON）',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '软删标记',
    created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_ai_trace_trace_id (trace_id),
    KEY idx_ai_trace_tenant_time (tenant_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI证据快照（LLM调用留痕）';

-- ------------------------------------------------------------
-- 10.1 规则资产（bone-ai-rules）：治理面（版本链 versions 暂 @Transient 不落库，批二 @Cascade 子表）
-- ------------------------------------------------------------
CREATE TABLE rule_asset (
    id                 VARCHAR(64)  NOT NULL COMMENT '规则ID（应用UUID）',
    tenant_id          BIGINT       NOT NULL DEFAULT 0 COMMENT '租户ID',
    code               VARCHAR(64)  NOT NULL COMMENT '业务编码（租户内唯一）',
    name               VARCHAR(128) DEFAULT NULL COMMENT '规则名',
    description        VARCHAR(512) DEFAULT NULL COMMENT '描述',
    status             VARCHAR(16)  NOT NULL DEFAULT 'DRAFT' COMMENT '状态（DRAFT/ACTIVE/DEPRECATED）',
    gray_percent       INT          NOT NULL DEFAULT 0 COMMENT '灰度0-100',
    hit_block          TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'RULE_HIT_BLOCK 命中短路',
    current_version_no INT          NOT NULL DEFAULT 0 COMMENT '当前生效版本号',
    expression         TEXT         DEFAULT NULL COMMENT '当前生效QLExpress表达式',
    deleted            TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '软删标记',
    created_at         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_rule_asset_tenant_code (tenant_id, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI规则资产';

-- ------------------------------------------------------------
-- 12.1 RAG 切片（bone-ai-rag）：受控检索最小存储单元（引用强制锚点 clause_ref / span_start~span_end）
-- ------------------------------------------------------------
CREATE TABLE ai_rag_chunk (
    id             BIGINT       NOT NULL COMMENT '切片主键（分布式ID）',
    tenant_id      BIGINT       NOT NULL DEFAULT 0 COMMENT '租户ID',
    doc_id         VARCHAR(128) DEFAULT NULL COMMENT '归属文档ID',
    doc_version    VARCHAR(64)  DEFAULT NULL COMMENT '文档版本（增量更新幂等批键：同版本不重复入库）',
    embedding_ver  VARCHAR(32)  DEFAULT NULL COMMENT '嵌入模型版本（换模型后按此灰度重建）',
    section_path   VARCHAR(512) DEFAULT NULL COMMENT '章节/条款面包屑路径',
    chunk_text     MEDIUMTEXT   DEFAULT NULL COMMENT '切片正文（受控检索文本）',
    embedding      TEXT         DEFAULT NULL COMMENT '过渡：CSV float 嵌入；终局改 MySQL JSON 列',
    clause_ref     VARCHAR(128) DEFAULT NULL COMMENT '引用强制锚点（clause_id）',
    span_start     INT          NOT NULL DEFAULT 0 COMMENT '条款内 span 起（字符偏移）',
    span_end       INT          NOT NULL DEFAULT 0 COMMENT '条款内 span 止',
    deleted        TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '软删标记',
    created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_ai_rag_chunk_tenant_doc (tenant_id, doc_id),
    KEY idx_ai_rag_chunk_clause (clause_ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI RAG 切片（受控检索最小存储单元，引用强制锚点）';

-- ------------------------------------------------------------
-- 12.2 评测集 / 评测运行（bone-ai 评测门禁资产：总案 §7 明列新 DDL；挂发布流水线，judge 走网关计量）
-- ------------------------------------------------------------
CREATE TABLE eval_case (
    id             BIGINT       NOT NULL COMMENT '评测用例主键（Snowflake）',
    tenant_id      BIGINT       NOT NULL DEFAULT 0 COMMENT '租户ID',
    scene          VARCHAR(64)  DEFAULT NULL COMMENT '场景',
    case_type      VARCHAR(32)  DEFAULT NULL COMMENT '用例类型（RAG/CLASSIFY/...）',
    input          MEDIUMTEXT   DEFAULT NULL COMMENT '输入（query/文档片段）',
    expected       MEDIUMTEXT   DEFAULT NULL COMMENT '期望输出/标注',
    expected_hit   TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否应被命中（正样本标记）',
    difficulty     INT          DEFAULT NULL COMMENT '难度（标注）',
    kappa          DECIMAL(4,3) DEFAULT NULL COMMENT '双人标注一致性（Kappa）',
    deleted        TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '软删标记',
    created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_eval_case_scene (tenant_id, scene, case_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI评测用例';

CREATE TABLE eval_run (
    id             BIGINT       NOT NULL COMMENT '评测运行主键（Snowflake）',
    tenant_id      BIGINT       NOT NULL DEFAULT 0 COMMENT '租户ID',
    gate           VARCHAR(32)  NOT NULL COMMENT '门禁名',
    case_id        BIGINT       DEFAULT NULL COMMENT '关联用例ID',
    predicted      MEDIUMTEXT   DEFAULT NULL COMMENT '模型/系统输出',
    expected       MEDIUMTEXT   DEFAULT NULL COMMENT '期望输出（从用例快照）',
    expected_hit   TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否应被命中',
    predicted_hit  TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '系统实际是否命中',
    cited_clause   VARCHAR(128) DEFAULT NULL COMMENT '引用条款（引用正确率计量；null=未引用）',
    judge_score    DECIMAL(5,4) DEFAULT NULL COMMENT 'LLM-as-Judge 评分（gateway 计量）',
    passed         TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '门禁是否通过',
    finished_at    DATETIME(3)  DEFAULT NULL COMMENT '完成时间',
    deleted        TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '软删标记',
    created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_eval_run_gate (tenant_id, gate, finished_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI评测运行';

-- ------------------------------------------------------------
-- 12.3 HITL 待裁决项 / 处置链（bone-ai-orchestration §3.3 五态人工终审）
--   hitl_item         待裁决项（AI 建议 + 置信度 + 五态）
--   hitl_disposition  处置链（谁在何时做了什么裁决——跨请求/重启可回放，合规留痕）
-- ------------------------------------------------------------
CREATE TABLE hitl_item (
    id              VARCHAR(64)  NOT NULL COMMENT '待裁决项ID（应用UUID）',
    tenant_id       BIGINT       NOT NULL DEFAULT 0 COMMENT '租户ID',
    trace_id        VARCHAR(64)  DEFAULT NULL COMMENT '关联证据链traceId（回放关联键）',
    scene           VARCHAR(64)  DEFAULT NULL COMMENT '场景（如 claim-<claimId>）',
    suggestion      VARCHAR(1024) DEFAULT NULL COMMENT 'AI建议内容（裁决人可见原文）',
    suggested_value TEXT         DEFAULT NULL COMMENT '建议值（JSON/文本；类型化约定由调用方）',
    risk_level      VARCHAR(16)  DEFAULT NULL COMMENT '风险等级 HIGH/MEDIUM/LOW',
    confidence      DECIMAL(4,3) NOT NULL DEFAULT 0 COMMENT '模型置信度0-1；<0.7强制人工',
    status          VARCHAR(16)  NOT NULL DEFAULT 'PENDING' COMMENT '五态 PENDING/CONFIRMED/REJECTED/MODIFIED/ESCALATED',
    reason_type     VARCHAR(32)  DEFAULT NULL COMMENT '裁决原因（reject/modify必带，受控字典）',
    acted_by        VARCHAR(64)  DEFAULT NULL COMMENT '最后裁决人',
    acted_at        DATETIME(3)  DEFAULT NULL COMMENT '最后裁决时刻',
    deleted         TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '软删标记',
    created_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_hitl_item_tenant_status (tenant_id, status, risk_level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI HITL待裁决项（五态人工终审）';

CREATE TABLE hitl_disposition (
    id          BIGINT       NOT NULL COMMENT '处置记录主键（分布式ID）',
    tenant_id   BIGINT       NOT NULL DEFAULT 0 COMMENT '租户ID',
    item_id     VARCHAR(64)  NOT NULL COMMENT '所属待裁决项ID',
    action      VARCHAR(16)  NOT NULL COMMENT '裁决动作 confirm/reject/modify/escalate',
    reason_type VARCHAR(32)  DEFAULT NULL COMMENT '回流原因（RULE_MISS/CONTEXT_MISS/SUGGESTION_WRONG/POLICY_CONFLICT）',
    value       TEXT         DEFAULT NULL COMMENT '改判值（modify 时携带）',
    comment     VARCHAR(512) DEFAULT NULL COMMENT '备注',
    acted_by    VARCHAR(64)  DEFAULT NULL COMMENT '裁决人',
    acted_at    DATETIME(3)  NOT NULL COMMENT '裁决时刻',
    deleted     TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '软删标记',
    created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_hitl_disposition_item (item_id, acted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI HITL处置链（可回放：谁在何时做了什么裁决、带什么原因）';

-- ------------------------------------------------------------
-- 12.4 规则资产版本链（bone-ai-rules §2.4：版本/灰度/命中标记的版本化记录）
--   不可变版本链：回放"当时生效的是哪条表达式、谁发布的"（合规审计）；回滚=发布新版本（不历史篡改）
-- ------------------------------------------------------------
CREATE TABLE rule_asset_version (
    id           VARCHAR(64)  NOT NULL COMMENT '版本ID（应用UUID，与 rule_asset 同款影子主键）',
    tenant_id    BIGINT       NOT NULL DEFAULT 0 COMMENT '租户ID',
    rule_id      VARCHAR(64)  NOT NULL COMMENT '规则资产ID',
    version_no   INT          NOT NULL COMMENT '版本号（从1递增）',
    expression   TEXT         DEFAULT NULL COMMENT '该版本QLExpress表达式',
    hit_block    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'RULE_HIT_BLOCK 命中短路',
    gray_percent INT          NOT NULL DEFAULT 0 COMMENT '灰度0-100',
    status       VARCHAR(16)  NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE/ROLLED_BACK',
    created_by   VARCHAR(64)  DEFAULT NULL COMMENT '发布人',
    deleted      TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '软删标记',
    created_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_rule_asset_version_rule (rule_id, version_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI规则资产版本链（回放：当时生效表达式）';

-- ------------------------------------------------------------
-- 9.1 应用 / 模块演示种子数据（MVP-08：元数据建模 UI 的「应用 → 模块」导航开箱即有内容）
--
-- 背景：bone_application / bone_module 此前零数据，前端「元数据 / 应用管理」空列表，
-- 联调脚本 Part C 的 `GET /api/v1/apps/{id}/modules` 取不到真实 id 而只能跳过。
-- 这三张表用 CREATE TABLE IF NOT EXISTS（不 DROP），故种子按主键幂等写入。
-- ------------------------------------------------------------
INSERT INTO `bone_application` (`id`, `tenant_id`, `name`, `code`, `description`, `icon`, `status`, `created_by`, `created_at`, `updated_by`, `updated_at`, `deleted`, `version`)
VALUES (1, 0, '默认应用', 'default', 'MVP 演示应用（承载元数据采集模块）', 'appstore', 0, 1, NOW(3), NULL, NULL, 0, 0)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `description` = VALUES(`description`);

INSERT INTO `bone_module` (`id`, `tenant_id`, `app_id`, `name`, `code`, `description`, `status`, `sort_order`, `created_by`, `created_at`, `updated_by`, `updated_at`, `deleted`, `version`)
VALUES (1, 0, 1, '基础模块', 'base', 'MVP 演示模块（实体建模挂在此模块下）', 0, 1, 1, NOW(3), NULL, NULL, 0, 0)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `description` = VALUES(`description`);

INSERT INTO `bone_app_permission` (`id`, `tenant_id`, `app_id`, `user_id`, `role`, `created_by`, `created_at`, `updated_by`, `updated_at`, `deleted`, `version`)
VALUES (1, 0, 1, 1, 'ADMIN', 1, NOW(3), NULL, NULL, 0, 0)
ON DUPLICATE KEY UPDATE `role` = VALUES(`role`);


-- ------------------------------------------------------------
-- 13 智能理赔域（synap-claim，:8087）：赔案全链路 13 表（2026-10-25 联调收尾补入）
--
-- 字段真源：doc/ai-product/synapClaim/《工程详细设计（落地版）》§9.3/§9.5
-- （_check_ddl.py 门禁同源；本段由模块库内迁移 V1-V5 合并，缺逗号/错索引列已修）。
-- 在途库增量迁移见 scripts/migration/0058_synap_claim_tables.sql（幂等，含原型残留清理）。
-- 权限码种子：iam_permission 114-119 + role 1 绑定（0059_synap_claim_permissions.sql，
-- 与 0045 runtime 授权修复同类——新装环境亦须补，见 §9.2）。
-- ------------------------------------------------------------
CREATE TABLE t_claim_report (
  id              BIGINT        NOT NULL COMMENT '主键(分布式ID)',
  report_no       VARCHAR(64)   NOT NULL COMMENT '报案号(RP+yyyyMMdd+13位Base32+校验位, 24字符, 全局唯一)',
  policy_no       VARCHAR(32)   NOT NULL COMMENT '保单号(事故归属, 追加赔案时继承)',
  plan_id         BIGINT        NOT NULL COMMENT '计划ID(理赔口径基线)',
  insured_id_hash CHAR(64)      NOT NULL COMMENT '假名化被保人(服务端 HMAC 计算, 不落明文)',
  claim_type      VARCHAR(32)   NOT NULL DEFAULT 'OUTPATIENT' COMMENT '险种(事故级属性, 继承给每个赔案)',
  out_insure_time DATETIME(3)   NOT NULL COMMENT '出险时间(事故告知事实)',
  -- plan_version 放在报案而不是赔案：计划版本在「受理」这一刻锁定。赔案各存一份会让
  -- 同一事故的多个赔案锁到不同版本，复算时分不清哪个才是当时的合同状态。
  plan_version    VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '受理时锁定的计划版本(全案复算确定性)',
  source_channel  VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '渠道',
  source_system   VARCHAR(32)   NOT NULL DEFAULT 'self' COMMENT '来源系统(self/pk_tpa)',
  -- 报案状态只表达「能否再追加赔案」，不表达赔付进度：进度是派生量（由同案赔案聚合），
  -- 落成初始态会让两套状态机互相漂移。
  status          VARCHAR(32)   NOT NULL DEFAULT 'REPORTED' COMMENT '报案状态(REPORTED可追加/CLOSED已关闭)',
  tenant_id       BIGINT        NOT NULL COMMENT '租户',
  created_by      BIGINT        DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by      BIGINT        DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)   NOT NULL COMMENT '更新时间',
  version         BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本(SDK @Version 维护)',
  deleted         TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  -- 与 t_claim_case.uk_claim_no 同口径：编号全局唯一（源自全局雪花 ID），而非租户内唯一
  UNIQUE KEY uk_report_no (report_no),
  KEY idx_tenant_report_status (tenant_id, status, created_at),
  KEY idx_tenant_report_policy (tenant_id, policy_no),
  -- 计划版本回溯按计划查报案（2026-11-28 EXPLAIN type=ALL）
  KEY idx_tenant_report_plan (tenant_id, plan_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '报案主表(FNOL, 1:0..N 的 1 侧)';

CREATE TABLE t_claim_case (
  id          BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  claim_no          VARCHAR(64)   NOT NULL COMMENT '赔案号(CL+yyyyMMdd+13位Base32+校验位, 24字符, 全局唯一)',
  -- 1:0..N 的 N 侧：赔案挂靠一个报案（单向引用，报案聚合不持有赔案子集合）。
  -- 事故维度上下文（保单/计划/被保人/出险时间/计划版本）一律从报案继承，赔案不重复持有口径，
  -- 否则同一事故的多个赔案会出现第二个来源。
  report_id         BIGINT        NOT NULL COMMENT '所属报案ID(t_claim_report.id, 1:0..N 的 N 侧)',
  idempotency_key   VARCHAR(64)   NOT NULL COMMENT '写接口幂等键(Idempotency-Key 请求头值)',
  policy_no         VARCHAR(32)   NOT NULL COMMENT '保单号',
  plan_id           BIGINT        NOT NULL COMMENT '计划ID',
  insured_id_hash   CHAR(64)      NOT NULL COMMENT '假名化被保人(服务端 HMAC 计算)',
  -- PIPL 同意留痕（第 29 条单独同意 / 第 15 条撤回同意，建自 0097）：
  -- 医疗数据属敏感个人信息，"已取得单独同意"必须有可回查的证据，不能只写在协议里。
  -- consent_record_id 指向**上游**同意流水（本系统不建同意台账）；NULL = 存量案件未登记。
  -- consent_withdrawn_flag=1 时处理类用例 fail-closed 拒绝（SC_CLAIM_CONSENT_WITHDRAWN），
  -- 关单/挂起等收尾动作不受限；默认 0 保证存量行行为不变。
  consent_record_id VARCHAR(64)  DEFAULT NULL COMMENT 'PIPL 单独同意记录号(外部同意流水引用; NULL=未登记)',
  consent_withdrawn_flag TINYINT NOT NULL DEFAULT 0 COMMENT '同意撤回标记(1=已撤回, 新处理链拒绝使用该主体数据)',
  claim_type        VARCHAR(32)   NOT NULL DEFAULT 'OUTPATIENT' COMMENT '险种(一期仅门诊)',
  status            VARCHAR(32)   NOT NULL COMMENT '状态码(枚举name; pk-tpa数字码见代码 ClaimStatus#code)',
  status_sub        VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '子状态(如录入中 22+sub 1普康/2外包)',
  stage             VARCHAR(32)   NOT NULL COMMENT '业务阶段码(8段, 与status正交)',
  hang_up_status    TINYINT       NOT NULL DEFAULT 0 COMMENT '0未挂起/1已挂起(正交机制,不改状态码)',
  hang_up_type      VARCHAR(32)   DEFAULT NULL COMMENT '挂起类型(EVIDENCE/INVESTIGATION/TIMEOUT/FRAUD)',
  invoice_code      VARCHAR(32)   DEFAULT NULL COMMENT '发票代码(草稿未附票为NULL，NULL不占用唯一键)',
  invoice_no        VARCHAR(64)   DEFAULT NULL COMMENT '发票号码(与代码组合防重复赔付，NULL不占用唯一键)',
  out_insure_time   DATETIME(3)   NOT NULL COMMENT '出险时间',
  source_channel    VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '渠道',
  source_system     VARCHAR(32)   NOT NULL DEFAULT 'self' COMMENT '来源系统(self/pk_tpa)',
  batch_no          VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '批次号(OSS 路径前缀 + 复制赔案分组, 不参与编号生成)',
  claim_amount      DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '申请金额',
  approved_amount   DECIMAL(12,2) DEFAULT NULL COMMENT '核定金额(理算后回填)',
  first_reviewer_id VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '第一审核人(核赔)',
  second_reviewer_id VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '第二复核人(大额>=1万双人复核)',
  reject_comment    VARCHAR(2000) NOT NULL DEFAULT '' COMMENT '拒赔五要素(REJECTED必填)',
  reject_type       VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '受控拒赔原因码(01-13+20/30/40)',
  plan_version      VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '受理时锁定的计划版本(复算确定性)',
  tenant_id         BIGINT        NOT NULL COMMENT '租户',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at        DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at        DATETIME(3)   NOT NULL COMMENT '更新时间',
  closed_at         DATETIME(3)   DEFAULT NULL COMMENT '进入终态时间(申诉48h时限起算点)',
  version           BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本(SDK @Version 维护)',
  deleted           TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  -- V10「次」分组维度（详见 scripts/migration/0079）：发票开票日期/医院编码/病种编码。
  -- 放在案件级而非明细级：赔案与发票 1:1（uk_tenant_invoice），一次就诊一个开票日期、一家医院、
  -- 一个主要诊断；放明细会引入「同案多开票日期」这种 schema 允许、业务非法的一致性裂缝。
  -- 历史案件为 NULL / 空串，不回填不猜测；缺失时能否降级由 OccurrenceGrouper#requireDimensions 决定。
  invoice_date      DATE          DEFAULT NULL COMMENT '发票开票日期(「次」分组维度；历史案件为 NULL，不得用出险时间顶替)',
  hospital_code     VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '医院编码(「次」分组维度；按编码比对，不按名称——名称可改，编码是身份)',
  diagnosis_code    VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '病种/诊断编码(「次」分组维度；一次就诊一个主要诊断)',
  -- 双码回填列（0102，主设计 §6.5）：raw 已有承载（hospital_code/diagnosis_code），
  -- std 侧解析成功才写；空串=未解析，消费方必须按维度缺失 fail-closed。
  std_hospital_code VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '标准医院码(映射解析回填;空串=未解析)',
  std_diagnosis_code VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '标准诊断码(ICD-10 医保版;映射解析回填;空串=未解析)',
  mapping_version   VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '命中的映射行版本号(回放/复算依据;空串=未解析)',
  manual_review_required TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'STP闸门标记(主设计§6.9):收单时该(保司×域)映射质量不达标强制转人工;0=可直通',
  PRIMARY KEY (id),
  UNIQUE KEY uk_claim_no (claim_no),
  UNIQUE KEY uk_tenant_idem (tenant_id, idempotency_key),
  -- 发票唯一性硬约束（R-FRAUD-07）：含 deleted，软删案件不永久占用发票键；
  -- 发票列为 NULL（草稿未附票）时按 SQL 唯一索引语义互不相等，多条草稿可共存
  UNIQUE KEY uk_tenant_invoice (tenant_id, invoice_code, invoice_no, deleted),
  KEY idx_tenant_status (tenant_id, status, created_at),
  KEY idx_tenant_insured (tenant_id, insured_id_hash),
  KEY idx_policy_no (policy_no),
  KEY idx_tenant_batch (tenant_id, batch_no),
  -- 「按报案查同案赔案」是读侧主路径（详情页同案清单、追加赔案前置校验）
  KEY idx_tenant_report (tenant_id, report_id),
  -- 按计划统计案件（2026-11-28 EXPLAIN type=ALL）
  KEY idx_tenant_plan (tenant_id, plan_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '赔案主表';

CREATE TABLE t_claim_item (
  id          BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  claim_id         BIGINT      NOT NULL COMMENT '案件ID',
  item_name        VARCHAR(128)  NOT NULL COMMENT '项目名称',
  item_code        VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '医保项目/药品编码(目录编码匹配唯一键)',
  category         VARCHAR(32)   NOT NULL COMMENT 'DRUG/SERVICE/EXAM/MATERIAL',
  -- 费用类别编码：责任「费用类别规则」的唯一判定维度（t_ref_fee_category.fee_code）。
  -- 与 category（四分类粗目）并存——粗目无法反推十类收费类别，归类事实只能由报案端提供，
  -- 缺失时引擎按责任统一比例算并落诊断，绝不按粗目猜类别。
  fee_code         VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '费用类别编码(责任费用规则判定维度; 空=未分类)',
  std_fee_code     VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '标准费用类别码(映射解析回填;空串=未解析,消费方须按维度缺失fail-closed)',
  mapping_version  VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '命中的映射行版本号(回放/复算依据;空串=未解析)',
  quantity         DECIMAL(10,2) NOT NULL DEFAULT 1 COMMENT '数量',
  unit_price       DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '单价',
  amount           DECIMAL(12,2) NOT NULL COMMENT '金额',
  social_flag      VARCHAR(16)   NOT NULL DEFAULT '' COMMENT 'IN/OUT/SELF 社保内外',
  medical_type     VARCHAR(16)   NOT NULL DEFAULT '' COMMENT '甲类/乙类/丙类',
  -- 医保三段拆分（R-DED-03 免赔口径 / R-RAT-01 赔付比例的唯一数据基础）
  pooling_amount   DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '统筹支付金额',
  self_pay_1       DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '自付一(医保内个人自付,计入免赔)',
  self_pay_2       DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '自付二(乙类先行自付)',
  self_pay_c       DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '丙类自费(目录外,赔付0)',
  third_party_paid DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '第三方已赔付',
  valid_amount     DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '合理费用(理算基准)',
  invalid_amount   DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '不合理费用',
  tenant_id        BIGINT        NOT NULL COMMENT '租户',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at       DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at       DATETIME(3)   NOT NULL COMMENT '更新时间',
  version          BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted          TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  -- V10「次」分组维度（详见 scripts/migration/0079）：就诊科室是**行级**事实
  -- （一张发票可跨科室，同日多科就诊合并结算），故必须落在明细上——它是「同院同科室」
  -- 这一档能把一次就诊拆成多「次」的唯一维度。
  department       VARCHAR(128)  NOT NULL DEFAULT '' COMMENT '就诊科室(行级「次」分组维度；一张发票可跨科室，故必须落在明细上)',
  PRIMARY KEY (id),
  KEY idx_claim (claim_id),
  KEY idx_item_code (tenant_id, item_code)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '费用明细项';

CREATE TABLE t_claim_evidence (
  id     BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  claim_id        BIGINT      NOT NULL COMMENT '案件ID',
  doc_type        VARCHAR(32)   NOT NULL COMMENT 'INVOICE/LIST/MEDICAL_RECORD/MEDICAL_SETTLEMENT/ID_CARD/BANK_CARD/PRESCRIPTION/POLICY/DISCHARGE_SUMMARY/SIGNATURE/OTHER',
  file_ref        VARCHAR(256)  NOT NULL COMMENT '附件引用(平台附件服务, STS 直传)',
  content_hash    CHAR(64)      NOT NULL COMMENT '文件内容SHA256(重复上传判定, §9.5)',
  ocr_status      VARCHAR(16)   NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/PARSING/DONE/FAILED/MANUAL',
  ocr_confidence  DECIMAL(6,4)  DEFAULT NULL COMMENT '解析置信度(<0.7 转人工补录)',
  verify_valid    VARCHAR(16)   NOT NULL DEFAULT 'UNKNOWN' COMMENT '票面验真(UNKNOWN/PASS/FAIL/UNVERIFIABLE)',
  clear_type      VARCHAR(16)   NOT NULL DEFAULT 'CLEAR' COMMENT '清晰度受控码(CLEAR/UNCLEAR/INCOMPLETE); 非CLEAR锁定证据集被阻断',
  extracted_json  VARCHAR(4000) NOT NULL DEFAULT '' COMMENT '解析结果(字段+置信度+证据坐标)',
  locked          TINYINT       NOT NULL DEFAULT 0 COMMENT '0未锁定/1已锁定(锁定后不可改)',
  locked_at       DATETIME(3)   DEFAULT NULL COMMENT '锁定时间',
  tenant_id       BIGINT        NOT NULL COMMENT '租户',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)   NOT NULL COMMENT '更新时间',
  version         BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted         TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_claim_content_hash (claim_id, content_hash),
  KEY idx_claim (claim_id),
  KEY idx_tenant_ocr (tenant_id, ocr_status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '证据材料';

-- A4 保险责任（版本化：同一 liability_uuid 多版本并存，已生效版本不可改）
CREATE TABLE t_adj_liability (
  id                BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  liability_uuid    VARCHAR(64)   NOT NULL COMMENT '责任UUID(版本化主键)',
  liability_version VARCHAR(32)   NOT NULL COMMENT '责任版本',
  plan_id           BIGINT        NOT NULL COMMENT '计划ID',
  coverage_id       BIGINT        DEFAULT NULL COMMENT '所属险种ID(NULL=未归类)',
  liability_code    VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '责任编码(R01...)',
  liability_type    VARCHAR(32)   NOT NULL DEFAULT 'REIMBURSEMENT' COMMENT 'REIMBURSEMENT/FIXED_AMOUNT/ALLOWANCE',
  pay_percent       DECIMAL(6,2)  NOT NULL DEFAULT 0 COMMENT '赔付比例(百分数; 缺省0, 禁隐式默认90%)',
  liability_deduct  DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '年度免赔额(R-DED-03)',
  liability_limit   DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '责任额度上限(R-CAP)',
  liability_rule_json JSON        DEFAULT NULL COMMENT '责任要素聚合列(9要素键+schemaVersion;NULL=历史行或未配置,读侧按键回落旧标量列)',
  invoice_deduct    DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '发票级免赔(GAP②，比例前): 0=不启用',
  adjust_deduct     DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '理算级免赔(GAP⑥，比例后): 0=不启用',
  daily_limit       DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '日赔付限额(Q-05): 同一业务日累计上限; 0=不启用',
  daily_limit_basis VARCHAR(24)   NOT NULL DEFAULT 'NONE' COMMENT '日窗口口径(Q-05): NONE/SAME_DAY_INVOICE/SAME_DAY_CLAIM',
  limit_mode        VARCHAR(16)   NOT NULL DEFAULT 'NONE' COMMENT '适用限定方式: NONE/WHITELIST/BLACKLIST',
  limit_hospital_codes VARCHAR(1024) NOT NULL DEFAULT '' COMMENT '适用限定-医院编码名单(分隔串): 空=不限定',
  limit_diagnosis_codes VARCHAR(512) NOT NULL DEFAULT '' COMMENT '适用限定-病种编码名单(分隔串): 空=不限定',
  catalog_policy    VARCHAR(16)   NOT NULL DEFAULT 'NONE' COMMENT '目录准入: NONE(不查目录)/MANDATORY(每条明细须有结论)',
  catalog_code      VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '目录编码(如 NATIONAL_2024); catalog_policy=NONE 时须为空',
  social_only       TINYINT       NOT NULL DEFAULT 1 COMMENT '1仅赔社保内(R-DIR-01)',
  waiting_period    INT           NOT NULL DEFAULT 0 COMMENT '等待期(天)',
  status            VARCHAR(16)   NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/GRAY/ACTIVE/RETIRED',
  shared_code       VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '共享保额共保代码(空=独立责任)',
  prior_liability_uuid VARCHAR(64) NOT NULL DEFAULT '' COMMENT '先赔后赔前序责任UUID(空=无)',
  tenant_id         BIGINT        NOT NULL COMMENT '租户',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at        DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at        DATETIME(3)   NOT NULL COMMENT '更新时间',
  deleted           TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  version         BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (id),
  UNIQUE KEY uk_uuid_ver (tenant_id, liability_uuid, liability_version),
  KEY idx_plan_status (tenant_id, plan_id, status),
  KEY idx_coverage (tenant_id, coverage_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '保险责任(版本化)';

-- A6 理算记录
CREATE TABLE t_adj_calculation (
  id    BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  claim_id          BIGINT      NOT NULL COMMENT '案件ID',
  liability_uuid    VARCHAR(64)   NOT NULL COMMENT '命中责任UUID',
  liability_version VARCHAR(32)   NOT NULL COMMENT '责任版本(复算锁定)',
  shared_code       VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '本案所属共享池代码(与 liability_uuid 同源, 结算选账户用)',
  rule_version      VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '规则版本',
  plan_version      VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '计划版本(与 claim_case.plan_version 一致, §9.4; 0100)',
  catalog_version   VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '目录版本(医保目录锁定值, §8.2/§9.4; 0100)',
  model_version     VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '模型版本(AI评估节点, 回放与复算必需, §9.4; 0100)',
  prompt_version    VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '提示词版本(AI评估节点, §9.4; 0100)',
  graph_version     VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '决策图版本(与 claim_decision_execution 一致, §9.4; 0100)',
  formula_snapshot  VARCHAR(4000) NOT NULL COMMENT '公式快照(物化责任参数, 可自包含复算)',
  formula_hash      CHAR(64)      NOT NULL COMMENT '快照哈希(同输入同输出校验)',
  total_amount      DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '理算合计',
  result_status     VARCHAR(16)   NOT NULL DEFAULT 'FROZEN' COMMENT 'FROZEN/CONFIRMED/UNFROZEN/ROLLBACKED',
  tenant_id         BIGINT        NOT NULL COMMENT '租户',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at        DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at        DATETIME(3)   NOT NULL COMMENT '更新时间',
  version           BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted       TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  PRIMARY KEY (id),
  KEY idx_claim (claim_id, created_at),
  KEY idx_tenant_status (tenant_id, result_status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '理算记录';

-- A6 理算明细（归因成分链，拒赔五要素「事实认定」的数据基础）
CREATE TABLE t_adj_calculation_line (
  id         BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  calculation_id  BIGINT      NOT NULL COMMENT '理算ID',
  liability_uuid  VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '责任UUID',
  line_type       VARCHAR(16)   NOT NULL DEFAULT 'OUTPUT' COMMENT 'INPUT/RULE/OUTPUT',
  input_snapshot  VARCHAR(2000) NOT NULL DEFAULT '' COMMENT '输入快照(明细与三段拆分)',
  fee_calculate   DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '计算基准',
  fee_deduct      DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '免赔扣减',
  ratio_payout    DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '按比例应付',
  fee_occupied    DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '占额',
  fee_payout      DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '实付',
  fee_remain      DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '剩余可用额度',
  zero_reason     VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '零赔付归因(ZERO_REASONABLE/DEDUCT/LIMIT/PERCENT)',
  reject_type     VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '受控拒赔原因码(§8.3)',
  formula_hash    CHAR(64)      NOT NULL DEFAULT '' COMMENT '逐行公式哈希',
  tenant_id       BIGINT        NOT NULL COMMENT '租户',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)   NOT NULL COMMENT '更新时间',
  version         BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本(实体未启用前恒为0; 0100)',
  deleted         TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  KEY idx_calculation (calculation_id),
  KEY idx_zero_reason (tenant_id, zero_reason)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '理算明细(归因成分链)';

-- A5 额度账户（三值模型）
-- 保单 / 计划 / 险种 / 额度保全记录（0085 迁移落地；设计文档 §9.3 口径）
CREATE TABLE t_claim_policy (
  id                  BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  policy_no           VARCHAR(32)   NOT NULL COMMENT '保单号(对外业务号)',
  insurer_policy_no   VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '保司侧保单号(§16-2 双保单号:policy_no 为平台号,本列为保司侧保单号)',
  policy_name         VARCHAR(128)  NOT NULL DEFAULT '' COMMENT '保单名称',
  insurer_name        VARCHAR(128)  NOT NULL DEFAULT '' COMMENT '保险公司',
  branch_name         VARCHAR(128)  NOT NULL DEFAULT '' COMMENT '保险分公司',
  insure_name         VARCHAR(128)  NOT NULL DEFAULT '' COMMENT '投保公司(企业客户)',
  biz_identity_code   VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '业务主体码(保司/分公司/投保公司/保单四级匹配,集成路由依据)',
  product_type        VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '产品类型(门诊等)',
  policy_type         VARCHAR(16)   DEFAULT NULL COMMENT '保单类型:GROUP团体/INDIVIDUAL个人(空视为团体)',
  effective_start     DATETIME(3)   NOT NULL COMMENT '生效起',
  effective_end       DATETIME(3)   NOT NULL COMMENT '生效止',
  waiting_period      INT           NOT NULL DEFAULT 0 COMMENT '等待期(天)',
  policy_version      VARCHAR(32)   NOT NULL DEFAULT 'v1' COMMENT '保单版本(配置变更即新增)',
  insured_snapshot    JSON         DEFAULT NULL COMMENT '被保人清单(假名化ID数组; 不存明文证件)',
  config_status       VARCHAR(16)   NOT NULL DEFAULT 'INACTIVE' COMMENT '规则开关: INACTIVE未启用/ACTIVE启用中/PAUSE停用中',
  doc_claim_apply     VARCHAR(16)   NOT NULL DEFAULT 'NEED' COMMENT '理赔申请书作业开关: NEED需生成/NOT_NEED无需生成(0094)',
  doc_claim_notice    VARCHAR(16)   NOT NULL DEFAULT 'NEED' COMMENT '理赔通知单作业开关: NEED需生成/NOT_NEED无需生成(0094)',
  stale_flag          TINYINT       NOT NULL DEFAULT 0 COMMENT '快照过期(1=拒新报案)',
  synced_at           DATETIME(3)   NOT NULL COMMENT '最近同步时间',
  tenant_id           BIGINT        NOT NULL COMMENT '租户',
  created_by          BIGINT        DEFAULT NULL COMMENT '创建人ID',
  created_at          DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by          BIGINT        DEFAULT NULL COMMENT '修改人ID',
  updated_at          DATETIME(3)   NOT NULL COMMENT '修改时间',
  version             BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted             TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_tenant_policy_no (tenant_id, policy_no),
  KEY idx_tenant_insurer_policy_no (tenant_id, insurer_policy_no),
  KEY idx_tenant_policy_status (tenant_id, config_status, effective_start)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '保单(被保人身份+承保期间+规则开关)';

CREATE TABLE t_claim_plan (
  id              BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  policy_no       VARCHAR(32)   NOT NULL COMMENT '所属保单号',
  plan_code       VARCHAR(32)   NOT NULL COMMENT '计划编码(保司侧产品编码)',
  plan_name       VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '计划名称',
  plan_limit      DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '计划额度上限(0=不限)',
  waiting_period  INT           NOT NULL DEFAULT 0 COMMENT '等待期(天)',
  version_no      VARCHAR(32)   NOT NULL DEFAULT 'v1' COMMENT '计划版本(配置变更即新增)',
  status          VARCHAR(16)   NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT草稿/ACTIVE已发布/RETIRED已下线',
  tenant_id       BIGINT        NOT NULL COMMENT '租户',
  created_by      BIGINT        DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by      BIGINT        DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)   NOT NULL COMMENT '修改时间',
  version         BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted         TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_tenant_plan_code (tenant_id, policy_no, plan_code),
  KEY idx_tenant_policy (tenant_id, policy_no)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '保障计划(保单下可多份, 版本化)';

CREATE TABLE t_claim_coverage (
  id              BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  plan_id         BIGINT        NOT NULL COMMENT '所属计划ID',
  coverage_code   VARCHAR(32)   NOT NULL COMMENT '险种编码',
  coverage_name   VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '险种名称',
  coverage_limit  DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '险种额度上限(0=不限)',
  liability_type  VARCHAR(32)   NOT NULL DEFAULT 'REIMBURSEMENT' COMMENT '责任形式: REIMBURSEMENT/FIXED_AMOUNT/ALLOWANCE',
  status          VARCHAR(16)   NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/ACTIVE/RETIRED',
  tenant_id       BIGINT        NOT NULL COMMENT '租户',
  created_by      BIGINT        DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by      BIGINT        DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)   NOT NULL COMMENT '修改时间',
  version         BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted         TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_tenant_plan_coverage (tenant_id, plan_id, coverage_code),
  KEY idx_tenant_plan (tenant_id, plan_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '保障项/险种(计划下)';

-- 13.1 基础目录库（租户级主数据，0094）：医院/疾病/药品/费用类别；
--      责任适用限定名单（t_adj_liability.limit_*_codes 分隔串）的编码来源即本目录。
CREATE TABLE t_ref_hospital (
  id              BIGINT       NOT NULL COMMENT '主键',
  hospital_code   VARCHAR(32)  NOT NULL COMMENT '医院编码(责任适用限定名单存此编码)',
  hospital_name   VARCHAR(128) NOT NULL COMMENT '医院名称',
  hospital_level  VARCHAR(16)  NOT NULL DEFAULT '' COMMENT '医院等级(三甲/三乙/二甲等)',
  social_flag     TINYINT      NOT NULL DEFAULT 1 COMMENT '医保定点(1是/0否)',
  province        VARCHAR(32)  NOT NULL DEFAULT '' COMMENT '省',
  city            VARCHAR(32)  NOT NULL DEFAULT '' COMMENT '市',
  tenant_id       BIGINT       NOT NULL COMMENT '租户',
  created_by      BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)  NOT NULL COMMENT '创建时间',
  updated_by      BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)  NOT NULL COMMENT '修改时间',
  version         BIGINT       NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted         TINYINT      NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_tenant_hospital_code (tenant_id, hospital_code),
  KEY idx_tenant_name (tenant_id, hospital_name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '基础目录-医院';

CREATE TABLE t_ref_disease (
  id              BIGINT       NOT NULL COMMENT '主键',
  disease_code    VARCHAR(32)  NOT NULL COMMENT '疾病编码(ICD-10, 责任适用限定名单存此编码)',
  disease_name    VARCHAR(128) NOT NULL COMMENT '疾病名称',
  icd_category    VARCHAR(16)  NOT NULL DEFAULT '' COMMENT 'ICD类目(如 循环系统I)',
  tenant_id       BIGINT       NOT NULL COMMENT '租户',
  created_by      BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)  NOT NULL COMMENT '创建时间',
  updated_by      BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)  NOT NULL COMMENT '修改时间',
  version         BIGINT       NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted         TINYINT      NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_tenant_disease_code (tenant_id, disease_code),
  KEY idx_tenant_name (tenant_id, disease_name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '基础目录-疾病';

CREATE TABLE t_ref_drug (
  id              BIGINT       NOT NULL COMMENT '主键',
  drug_code       VARCHAR(32)  NOT NULL COMMENT '药品编码',
  drug_name       VARCHAR(128) NOT NULL COMMENT '药品名称',
  social_flag     TINYINT      NOT NULL DEFAULT 1 COMMENT '社保内(1是/0否)',
  medical_type    VARCHAR(16)  NOT NULL DEFAULT '' COMMENT '医保分类(甲类/乙类/丙类)',
  tenant_id       BIGINT       NOT NULL COMMENT '租户',
  created_by      BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)  NOT NULL COMMENT '创建时间',
  updated_by      BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)  NOT NULL COMMENT '修改时间',
  version         BIGINT       NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted         TINYINT      NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_tenant_drug_code (tenant_id, drug_code),
  KEY idx_tenant_name (tenant_id, drug_name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '基础目录-药品';

CREATE TABLE t_ref_fee_category (
  id              BIGINT      NOT NULL COMMENT '主键',
  fee_code        VARCHAR(32) NOT NULL COMMENT '费用类别编码(费用明细归集口径)',
  fee_name        VARCHAR(64) NOT NULL COMMENT '费用类别名称',
  sort_no         INT         NOT NULL DEFAULT 0 COMMENT '排序号',
  tenant_id       BIGINT      NOT NULL COMMENT '租户',
  created_by      BIGINT      DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3) NOT NULL COMMENT '创建时间',
  updated_by      BIGINT      DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3) NOT NULL COMMENT '修改时间',
  version         BIGINT      NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted         TINYINT     NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_tenant_fee_code (tenant_id, fee_code),
  KEY idx_tenant_sort (tenant_id, sort_no)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '基础目录-费用类别';

-- 13.2 责任 × 费用类别 差异化规则（0094，配置态挂 liability_uuid；发布时随公式快照进理算）
CREATE TABLE t_adj_liability_fee_rule (
  id              BIGINT        NOT NULL COMMENT '主键',
  liability_uuid  VARCHAR(64)   NOT NULL COMMENT '责任UUID(配置态, 各版本共享)',
  fee_code        VARCHAR(32)   NOT NULL COMMENT '费用类别编码(须存在于 t_ref_fee_category)',
  fee_name        VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '费用类别名称(冗余, 免联表展示)',
  pay_percent     DECIMAL(6,2)  NOT NULL DEFAULT 100 COMMENT '赔付比例(百分数, 0-100)',
  limit_amount    DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '该类别单次限额(0=不限)',
  social_only     TINYINT       NOT NULL DEFAULT 1 COMMENT '仅赔社保内(1是/0否)',
  tenant_id       BIGINT        NOT NULL COMMENT '租户',
  created_by      BIGINT        DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by      BIGINT        DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)   NOT NULL COMMENT '修改时间',
  version         BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted         TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_tenant_uuid_fee (tenant_id, liability_uuid, fee_code),
  KEY idx_tenant_uuid (tenant_id, liability_uuid)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '责任费用类别规则(按类别差异化比例/限额)';

CREATE TABLE t_quota_change_log (
  id                BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  quota_account_id  BIGINT        NOT NULL COMMENT '额度账户ID',
  policy_no         VARCHAR(32)   NOT NULL COMMENT '保单号',
  insured_id_hash   CHAR(64)      NOT NULL COMMENT '假名化被保人',
  change_type       VARCHAR(16)   NOT NULL COMMENT 'INIT开户/ADJUST调额/REMOVE减人/RESTORE恢复',
  before_initial    DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '变更前初始额度',
  after_initial     DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '变更后初始额度',
  operator_id       VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '操作人ID',
  operator_name     VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '操作人姓名',
  remark            VARCHAR(500)  NOT NULL DEFAULT '' COMMENT '变更说明',
  occurred_at       DATETIME(3)   NOT NULL COMMENT '发生时间',
  tenant_id         BIGINT        NOT NULL COMMENT '租户',
  created_by        BIGINT        DEFAULT NULL COMMENT '创建人ID',
  created_at        DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by        BIGINT        DEFAULT NULL COMMENT '修改人ID',
  updated_at        DATETIME(3)   NOT NULL COMMENT '修改时间',
  deleted           TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  KEY idx_tenant_account (tenant_id, quota_account_id, id),
  KEY idx_tenant_policy (tenant_id, policy_no)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '额度保全记录(配置变更流水, 与理赔占用流水分表)';

-- A5 额度账户（三值模型）
CREATE TABLE t_quota_account (
  id BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  insured_id_hash  CHAR(64)      NOT NULL COMMENT '假名化被保人',
  policy_no        VARCHAR(32)   NOT NULL COMMENT '保单号',
  plan_id          BIGINT        NOT NULL COMMENT '计划ID',
  quota_year       INT           NOT NULL COMMENT '额度年度(按保单年度)',
  quota_type       VARCHAR(32)   NOT NULL DEFAULT 'PERSONAL' COMMENT 'PERSONAL/LIABILITY_CAP/LIABILITY_PERSONAL',
  liability_uuid   VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '责任UUID(LIABILITY_* 维度必填)',
  quota_initial    DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '初始额度',
  quota_claimed    DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '已扣减(理算已确认)',
  quota_frozen     DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '已冻结(理算未确认)',
  deductible_used  DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '年免赔已用(R-DED-03)',
  cap_used         DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '年封顶已用(R-CAP)',
  insured_state    TINYINT       NOT NULL DEFAULT 0 COMMENT '0正常/1减人',
  tenant_id        BIGINT        NOT NULL COMMENT '租户',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at       DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at       DATETIME(3)   NOT NULL COMMENT '更新时间',
  version          BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted          TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_quota (tenant_id, insured_id_hash, policy_no, plan_id, quota_year, quota_type, liability_uuid),
  KEY idx_insured (tenant_id, insured_id_hash)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '额度账户(三值模型)';

-- A5 额度流水（append-only：账户是投影，流水是事实，守恒校验依赖它）
CREATE TABLE t_quota_transaction (
  id           BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  quota_account_id BIGINT      NOT NULL COMMENT '账户ID',
  claim_id         BIGINT      NOT NULL COMMENT '案件ID',
  settlement_no    VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '结算单号',
  direction        VARCHAR(16)   NOT NULL COMMENT 'OCCUPY/ROLLBACK',
  txn_type         VARCHAR(16)   NOT NULL COMMENT 'SOFT/HARD/PAID/RELEASE/REFUND/DEDUCTIBLE/DAILY',
  amount           DECIMAL(12,2) NOT NULL COMMENT '金额',
  before_amount    DECIMAL(12,2) NOT NULL COMMENT '变动前',
  after_amount     DECIMAL(12,2) NOT NULL COMMENT '变动后',
  idempotency_key  VARCHAR(64)   NOT NULL COMMENT '幂等键 {claimNo}:{stage}:{attempt}',
  occurred_at      DATETIME(3)   NOT NULL COMMENT '发生时间',
  biz_date         DATE         DEFAULT NULL COMMENT '业务日(发票日期/赔案受理日): 日限额按此累计; NULL=不参与日累计',
  tenant_id        BIGINT        NOT NULL COMMENT '租户',
  created_at       DATETIME(3)   NOT NULL COMMENT '落库时间',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  updated_at    DATETIME(3)  NOT NULL          COMMENT '更新时间',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  deleted       TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  PRIMARY KEY (id),
  UNIQUE KEY uk_tenant_idem (tenant_id, idempotency_key),
  KEY idx_account (quota_account_id, id),
  -- 额度流水与理赔案件对账（2026-11-28 EXPLAIN type=ALL）
  KEY idx_tenant_quota_tx_claim (tenant_id, claim_id, occurred_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '额度流水(append-only)';

CREATE TABLE settle_order (
  id   BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  claim_id        BIGINT      NOT NULL COMMENT '案件ID',
  claim_no        VARCHAR(64)   NOT NULL COMMENT '案件号(幂等键组成)',
  settlement_no   VARCHAR(64)   NOT NULL COMMENT '结算单号(业务号, 与物理 id 分离)',
  amount          DECIMAL(12,2) NOT NULL COMMENT '结算金额',
  funding_stage   VARCHAR(16)   NOT NULL DEFAULT 'SOFT_RESERVED' COMMENT 'SOFT_RESERVED/HARD_RESERVED/REVIEW_FREEZE/PAID/RELEASED/FAILED/REFUNDED',
  account_type    VARCHAR(16)   NOT NULL DEFAULT 'NO_ACCOUNT' COMMENT 'NO_ACCOUNT/PUBLIC/PERSONAL(分账)',
  attempt         INT           NOT NULL DEFAULT 1 COMMENT '占额周期序号({claimNo}:{stage}:{attempt})',
  paid_at         DATETIME(3)   DEFAULT NULL COMMENT '支付时间',
  status          VARCHAR(16)   NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN/CLOSED',
  review_first_approver VARCHAR(64) DEFAULT NULL COMMENT '大额复核发起人(token userId)；复核须换人(§10.3)',
  payee_stakeholder_id BIGINT       DEFAULT NULL COMMENT '建单时决议出的干系人行ID; NULL=历史单或无可受领角色',
  payee_role      VARCHAR(16)   DEFAULT NULL COMMENT '命中角色受控码(PAYEE/BENEFICIARY/INSURED); NULL=未决议',
  payee_name      VARCHAR(128)  DEFAULT NULL COMMENT '收款人姓名快照(建单当时值, 不随干系人变更)',
  payee_collect_type VARCHAR(32) DEFAULT NULL COMMENT '领款类型快照(person/company); 空=未登记',
  payee_account_ref VARCHAR(128) DEFAULT NULL COMMENT '账户快照(开户行+尾号; 完整卡号已收敛为尾号); NULL=未登记',
  tenant_id       BIGINT        NOT NULL COMMENT '租户',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)   NOT NULL COMMENT '更新时间',
  version         BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted       TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  PRIMARY KEY (id),
  UNIQUE KEY uk_settlement_no (tenant_id, settlement_no),
  KEY idx_claim (claim_id, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '结算单';

-- A7 资金流水（追加式不可变，审计与三向对账事实源）
CREATE TABLE settle_funding_event (
  id        BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  settlement_id   BIGINT      NOT NULL COMMENT '结算单ID(级联外键)',
  claim_id        BIGINT      NOT NULL COMMENT '案件ID',
  settlement_no   VARCHAR(64)   NOT NULL COMMENT '结算单号',
  stage           VARCHAR(16)   NOT NULL COMMENT '资金状态',
  amount          DECIMAL(12,2) NOT NULL COMMENT '金额',
  operator        VARCHAR(64)   DEFAULT '' COMMENT '操作人',
  account_type    VARCHAR(16)   NOT NULL DEFAULT 'NO_ACCOUNT' COMMENT '账户类型',
  idempotency_key VARCHAR(64)   NOT NULL COMMENT '幂等键 {claimNo}:{stage}:{attempt}',
  event_time      DATETIME(3)   NOT NULL COMMENT '发生时间',
  tenant_id       BIGINT        NOT NULL COMMENT '租户',
  created_at      DATETIME(3)   NOT NULL COMMENT '落库时间',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  updated_at    DATETIME(3)  NOT NULL          COMMENT '更新时间',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  deleted       TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  PRIMARY KEY (id),
  UNIQUE KEY uk_tenant_idem (tenant_id, idempotency_key),
  KEY idx_settlement (settlement_id, id),
  -- 资金工作台按案件查资金流水（2026-11-28 EXPLAIN type=ALL）；带 tenant_id 前缀
  KEY idx_tenant_funding_claim (tenant_id, claim_id, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '资金流水(追加式)';

CREATE TABLE appeal_record (
  id       BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  appeal_no       VARCHAR(64)   NOT NULL COMMENT '申诉号',
  claim_id        BIGINT      NOT NULL COMMENT '案件ID',
  claim_no        VARCHAR(64)   NOT NULL COMMENT '案件号',
  original_status VARCHAR(32)   NOT NULL COMMENT '被申诉原终态: ClaimStatus 枚举名 CLOSED_REJECTED/FINISHED（与 t_claim_case.status 同口径）',
  status          VARCHAR(16)   NOT NULL DEFAULT 'SUBMITTED' COMMENT 'SUBMITTED/DECIDED',
  submitted_by    VARCHAR(64)   NOT NULL COMMENT '申诉人',
  submitted_at    DATETIME(3)   NOT NULL COMMENT '受理时间(48h 起算点=案件终态时间)',
  case_closed_at  DATETIME(3)   NOT NULL COMMENT '案件进入终态时间(申诉时限起算)',
  reviewed_by     VARCHAR(64)   DEFAULT NULL COMMENT '复议人',
  reviewed_at     DATETIME(3)   DEFAULT NULL COMMENT '复议时间',
  review_result   VARCHAR(16)   DEFAULT NULL COMMENT 'UPHELD维持/REOPEN推翻重启',
  review_reason   VARCHAR(512)  DEFAULT NULL COMMENT '复议理由(受控原因码, 禁自由文本)',
  tenant_id       BIGINT        NOT NULL COMMENT '租户',
  created_at      DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_at      DATETIME(3)   NOT NULL COMMENT '更新时间',
  version         BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  created_by    BIGINT       DEFAULT NULL COMMENT '创建人ID',
  updated_by    BIGINT       DEFAULT NULL COMMENT '修改人ID',
  deleted       TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  PRIMARY KEY (id),
  UNIQUE KEY uk_appeal_no (tenant_id, appeal_no),
  KEY idx_claim (claim_id, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '申诉记录';

CREATE TABLE claim_decision_execution (
  id                BIGINT        NOT NULL COMMENT '主键(分布式ID)',
  trace_id          VARCHAR(64)   NOT NULL COMMENT '追溯ID(一次执行一个; 回放键)',
  claim_id          BIGINT        NOT NULL COMMENT '案件ID',
  graph_version     VARCHAR(32)   NOT NULL COMMENT '决策图版本(拓扑变更须发版, 禁止热改)',
  rule_version      VARCHAR(32)   NOT NULL COMMENT '规则版本快照',
  model_version     VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '模型版本(AI节点, 回放与复算必需)',
  prompt_version    VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '提示词版本(AI节点)',
  catalog_version   VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '目录版本(核责节点)',
  status            VARCHAR(16)   NOT NULL DEFAULT 'RUNNING' COMMENT 'RUNNING/SUCCESS/FALLBACK/FAILED',
  active_flag       TINYINT(1)    DEFAULT NULL COMMENT '1=活跃执行; 完成后置NULL(唯一约束只约束非NULL)',
  decision_result   VARCHAR(32)   DEFAULT NULL COMMENT 'AUTO_APPROVE/SUGGEST_REJECT/MANUAL_REQUIRED/NEED_MORE_EVIDENCE',
  decision_tier     VARCHAR(16)   DEFAULT NULL COMMENT '内部分档 AUTO/REVIEW/MANUAL(不外露)',
  ai_confidence     DECIMAL(6,4)  DEFAULT NULL COMMENT '有效置信度(AI成功取AI置信度; LLM降级取规则路径置信度)',
  confidence_source VARCHAR(16)   DEFAULT NULL COMMENT '置信度来源受控码(MODEL模型自报/STUB桩常数/FALLBACK规则路径/UNKNOWN未产生); NULL=本列加入前的历史行或未落结论',
  started_at        DATETIME(3)   NOT NULL COMMENT '开始时间',
  finished_at       DATETIME(3)   DEFAULT NULL COMMENT '结束时间',
  duration_ms       INT           DEFAULT NULL COMMENT '耗时',
  triage_reason     VARCHAR(32)   DEFAULT NULL COMMENT '分诊受控原因码(RISK_HIT/AMOUNT_OVER_LIMIT/AI_CONFIDENCE_LOW/OCR_CONFIDENCE_LOW/FRAUD_GATE_NOT_PASSED/EVIDENCE_MISSING等); NULL=异常中止未经分诊或历史行无原因',
  consumption_reason VARCHAR(32)  DEFAULT NULL COMMENT '自动通过结论的消费结果(APPLIED/AUTO_APPROVE_DISABLED/CAP_EXCEEDED/ALREADY_SETTLED); NULL=结论非自动通过或尚未消费',
  consumed_at       DATETIME(3)   DEFAULT NULL COMMENT '结论消费(或受控跳过)的判定时间',
  tenant_id         BIGINT        NOT NULL COMMENT '租户',
  created_at        DATETIME(3)   NOT NULL COMMENT '创建时间',
  created_by        BIGINT        DEFAULT NULL COMMENT '创建人ID',
  updated_at        DATETIME(3)   NOT NULL COMMENT '更新时间',
  updated_by        BIGINT        DEFAULT NULL COMMENT '修改人ID',
  deleted           TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  version           BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (id),
  UNIQUE KEY uk_trace (tenant_id, trace_id),
  UNIQUE KEY uk_claim_active (claim_id, active_flag),
  KEY idx_claim (claim_id, started_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '决策执行记录';

-- 决策节点轨迹（append-only，不可更新不可删除）
CREATE TABLE claim_decision_trace (
  id                BIGINT        NOT NULL COMMENT '主键(分布式ID)',
  trace_id          VARCHAR(64)   NOT NULL COMMENT '追溯ID(与执行一致; 按此回放全链)',
  claim_id          BIGINT        NOT NULL COMMENT '案件ID',
  execution_id      BIGINT        NOT NULL COMMENT '执行ID(关联 claim_decision_execution.id)',
  node_seq          INT           NOT NULL COMMENT '节点序号(证据→解析→核责→理算→决策)',
  node_type         VARCHAR(16)   NOT NULL COMMENT 'OCR/RULE/LLM/DECISION(对外4类; 内部节点名见 node_name)',
  node_name         VARCHAR(64)   NOT NULL COMMENT '内部节点名 EvidenceLoad/RuleCheck/AiAssess/Adjust/Arbitrate',
  input_summary     VARCHAR(200)  NOT NULL DEFAULT '' COMMENT '输入摘要(≤200字; 禁落原始PII)',
  output            JSON          DEFAULT NULL COMMENT '节点完整输出',
  action_result     VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '节点结论(受控短码)',
  duration_ms       INT           NOT NULL DEFAULT 0 COMMENT '节点耗时',
  tenant_id         BIGINT        NOT NULL COMMENT '租户',
  created_at        DATETIME(3)   NOT NULL COMMENT '写入时间',
  created_by        BIGINT        DEFAULT NULL COMMENT '创建人ID',
  updated_at        DATETIME(3)   NOT NULL COMMENT '更新时间',
  updated_by        BIGINT        DEFAULT NULL COMMENT '修改人ID',
  deleted           TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  PRIMARY KEY (id),
  KEY idx_trace_seq (trace_id, node_seq),
  KEY idx_execution (execution_id),
  -- 案件 360 决策链回放按案件检索（2026-11-28 EXPLAIN type=ALL）
  KEY idx_tenant_trace_claim (tenant_id, claim_id, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '决策节点轨迹(append-only)';

-- 幂等快照（Idempotency-Key 落库；提交理赔同键同参返回首次结果，与 bp_idempotency_record 同构）
CREATE TABLE claim_idempotency_record (
    id                  BIGINT          NOT NULL COMMENT '主键（Snowflake）',
    tenant_id           BIGINT          NOT NULL DEFAULT 0 COMMENT '租户ID',
    scope_key           VARCHAR(255)    NOT NULL COMMENT '作用域键：租户|用户|幂等键|方法|路径',
    request_fingerprint VARCHAR(64)     NOT NULL COMMENT '请求载荷指纹（SHA-256）',
    snapshot_json       JSON            NOT NULL COMMENT '响应快照（状态码 / Location / 响应体）',
    expires_at          DATETIME(3)     NOT NULL COMMENT '过期时间（TTL 24h，过后同一键可复用）',
    created_by          BIGINT          DEFAULT NULL COMMENT '创建人ID',
    updated_by          BIGINT          DEFAULT NULL COMMENT '修改人ID',
    created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    deleted             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_claim_idem_tenant_scope (tenant_id, scope_key),
    KEY idx_claim_idem_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='理赔幂等请求快照（Idempotency-Key）';

-- ============================================================
-- 6. 迁移并入的结构（机器生成，勿手工编辑）
-- ============================================================


-- ===== 多保司主数据映射（V20 / 设计 §6.3）=====
-- 多保司主数据映射（设计真源：doc/ai-product/synapClaim/04-design/多保司保单配置面与主数据映射设计.md §6.3）
--
-- 三条与仓内既有建表习惯的**刻意差异**，每条都有 MySQL 8 实测依据（主设计 §6.3）：
--   1) 唯一键不含 deleted：deleted 进唯一键会让同一业务键"只能被软删一次"，
--      第二次停用直接 1062；而"保司改码 → 停用旧映射 → 建新映射"是常态操作。
--      列本身保留（SDK 的 SELECT 默认追加 `deleted = false`，缺列即 1054），只是不参与唯一性。
--   2) 标准基线用哨兵 '*' 而不是 NULL：唯一索引对 NULL 不判重，
--      用 NULL 表达"平台标准基线"会插进多条基线且条条生效，绑定结果变成随机的。
--   3) 映射的"当前有效"由 active_flag='Y' 表达（其余 NULL）：MySQL 唯一索引允许多个 NULL，
--      于是"同键任一时刻仅一条 ACTIVE"由数据库强制，历史行不占用唯一槽位，也不需要物理删除。

-- 承保主体主档：替代 insurer_name 自由文本；分公司用 parent_code 挂在同一张表
CREATE TABLE t_claim_insurer (
  id                 BIGINT       NOT NULL COMMENT '主键(分布式ID)',
  insurer_code       VARCHAR(64)  NOT NULL COMMENT '保司编码(唯一业务键,如 YCBX/PICC)',
  insurer_name       VARCHAR(128) NOT NULL COMMENT '保司全称',
  insurer_short_name VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '保司简称',
  insurer_type       VARCHAR(16)  NOT NULL DEFAULT 'DIRECT' COMMENT 'DIRECT直保/BROKER经纪/AGENT代理',
  credit_code        VARCHAR(32)  NOT NULL DEFAULT '' COMMENT '统一社会信用代码(外部桥锚点)',
  parent_code        VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '分公司指向法人主体;法人为空',
  status             VARCHAR(16)  NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE/DISABLED/TERMINATED',
  tenant_id          BIGINT       NOT NULL COMMENT '租户',
  created_by         BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at         DATETIME(3)  NOT NULL COMMENT '创建时间',
  updated_by         BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at         DATETIME(3)  NOT NULL COMMENT '更新时间',
  version            BIGINT       NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted            TINYINT      NOT NULL DEFAULT 0 COMMENT '软删标记(SDK 读取过滤;不参与唯一键)',
  PRIMARY KEY (id),
  UNIQUE KEY uk_insurer (tenant_id, insurer_code),
  KEY idx_credit (tenant_id, credit_code),
  KEY idx_parent (tenant_id, parent_code)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '承保主体主档';

-- 保司码表项：只承载"这家保司怎么叫"，不复制标准侧属性
CREATE TABLE t_claim_insurer_code_item (
  id              BIGINT       NOT NULL COMMENT '主键(分布式ID)',
  insurer_code    VARCHAR(64)  NOT NULL COMMENT '保司编码',
  domain          VARCHAR(32)  NOT NULL COMMENT 'HOSPITAL/DISEASE/DRUG/FEE_CATEGORY/CERT_TYPE',
  item_code       VARCHAR(64)  NOT NULL COMMENT '保司侧码值',
  item_name       VARCHAR(256) NOT NULL COMMENT '保司侧名称',
  name_normalized VARCHAR(256) NOT NULL COMMENT '归一化名称(去空格/全半角/括号),供候选匹配',
  extra_json      JSON         DEFAULT NULL COMMENT '保司侧附加属性(等级/规格/剂型)',
  status          VARCHAR(16)  NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE/DISABLED/RETIRED',
  source_batch_no VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '导入批次号',
  tenant_id       BIGINT       NOT NULL COMMENT '租户',
  created_by      BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)  NOT NULL COMMENT '创建时间',
  updated_by      BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3)  NOT NULL COMMENT '更新时间',
  version         BIGINT       NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted         TINYINT      NOT NULL DEFAULT 0 COMMENT '软删标记(同码复活走 UPDATE status,不插新行)',
  PRIMARY KEY (id),
  UNIQUE KEY uk_item (tenant_id, insurer_code, domain, item_code),
  KEY idx_norm (tenant_id, insurer_code, domain, name_normalized)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '保司码表项';

-- 映射：收单侧"保司码 → 标准码"
CREATE TABLE t_claim_code_mapping (
  id                  BIGINT        NOT NULL COMMENT '主键(分布式ID)',
  insurer_code        VARCHAR(64)   NOT NULL COMMENT '保司编码',
  domain              VARCHAR(32)   NOT NULL COMMENT '主数据域',
  insurer_item_code   VARCHAR(64)   NOT NULL COMMENT '保司侧码值',
  disambiguation_key  VARCHAR(64)   NOT NULL DEFAULT '' COMMENT '消歧键(无则空串);须由收单字段确定性算出',
  standard_code       VARCHAR(64)   NOT NULL COMMENT '标准码',
  mapping_type        VARCHAR(16)   NOT NULL COMMENT 'EXACT/SYNONYM/GROUP',
  match_rule          VARCHAR(32)   NOT NULL COMMENT 'CODE_EQUAL/CREDIT_CODE/NAME_NORM/FUZZY/MANUAL/AI_SUGGEST',
  match_score         DECIMAL(5, 2) DEFAULT NULL COMMENT '机器匹配得分;人工为 NULL',
  disambiguation_json JSON          DEFAULT NULL COMMENT '裁决属性原文(键序规范化后与 key 对齐)',
  source              VARCHAR(16)   NOT NULL COMMENT 'MANUAL/IMPORT/SUGGEST_CONFIRMED',
  reason_code         VARCHAR(32)   NOT NULL DEFAULT '' COMMENT '判定理由码',
  status              VARCHAR(16)   NOT NULL COMMENT 'DRAFT/ACTIVE/DISABLED/RETIRED',
  active_flag         CHAR(1)       DEFAULT NULL COMMENT 'ACTIVE=Y,其余 NULL(多 NULL 合法,Y 唯一)',
  effective_from      DATETIME(3)   NOT NULL COMMENT '业务生效起',
  effective_to        DATETIME(3)   NOT NULL DEFAULT '9999-12-31 23:59:59' COMMENT '业务生效止(闭合区间,不用 NULL)',
  superseded_by_id    BIGINT        DEFAULT NULL COMMENT '被哪条新行替代(回放链条)',
  version_no          VARCHAR(32)   NOT NULL COMMENT '发布批次(=release_no)',
  reviewed_by         BIGINT        DEFAULT NULL COMMENT '复核人',
  reviewed_at         DATETIME(3)   DEFAULT NULL COMMENT '复核时间',
  tenant_id           BIGINT        NOT NULL COMMENT '租户',
  created_by          BIGINT        DEFAULT NULL COMMENT '创建人ID',
  created_at          DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by          BIGINT        DEFAULT NULL COMMENT '修改人ID',
  updated_at          DATETIME(3)   NOT NULL COMMENT '更新时间',
  version             BIGINT        NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted             TINYINT       NOT NULL DEFAULT 0 COMMENT '软删标记(映射只关闭不删除,该列恒 0)',
  PRIMARY KEY (id),
  UNIQUE KEY uk_active (tenant_id, insurer_code, domain, insurer_item_code, disambiguation_key, active_flag),
  KEY idx_reverse (tenant_id, insurer_code, domain, standard_code, active_flag),
  KEY idx_std (tenant_id, domain, standard_code),
  KEY idx_release (tenant_id, version_no)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '保司码-标准码映射';

-- 字段 → 选项集绑定（值域型字段；'*' = 平台标准基线）
CREATE TABLE t_claim_field_binding (
  id           BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  field_code   VARCHAR(64) NOT NULL COMMENT '系统业务字段(如 certType/beneficiaryCertType)',
  insurer_code VARCHAR(64) NOT NULL DEFAULT '*' COMMENT '保司编码;*=平台标准基线',
  source_type  VARCHAR(16) NOT NULL COMMENT 'DICT/INSURER_SET/INLINE',
  ref_code     VARCHAR(64) NOT NULL COMMENT '引用编码(选项集编码或内联值集键)',
  version_no   VARCHAR(32) NOT NULL DEFAULT '' COMMENT '发布批次',
  tenant_id    BIGINT      NOT NULL COMMENT '租户',
  created_by   BIGINT      DEFAULT NULL COMMENT '创建人ID',
  created_at   DATETIME(3) NOT NULL COMMENT '创建时间',
  updated_by   BIGINT      DEFAULT NULL COMMENT '修改人ID',
  updated_at   DATETIME(3) NOT NULL COMMENT '更新时间',
  version      BIGINT      NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted      TINYINT     NOT NULL DEFAULT 0 COMMENT '软删标记(不参与唯一键)',
  PRIMARY KEY (id),
  UNIQUE KEY uk_binding (tenant_id, field_code, insurer_code)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '字段-选项集绑定';

-- 标准码变更 1:1（归并 / 更名）
CREATE TABLE t_claim_std_code_alias (
  id             BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  domain         VARCHAR(32) NOT NULL COMMENT '主数据域',
  alias_code     VARCHAR(64) NOT NULL COMMENT '旧码/被合并码',
  canonical_code VARCHAR(64) NOT NULL COMMENT '现行码',
  relation       VARCHAR(16) NOT NULL COMMENT 'MERGE归并/RENAME更名',
  effective_from DATETIME(3) NOT NULL COMMENT '业务生效起',
  effective_to   DATETIME(3) NOT NULL DEFAULT '9999-12-31 23:59:59' COMMENT '业务生效止',
  status         VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE/DISABLED',
  tenant_id      BIGINT      NOT NULL COMMENT '租户',
  created_by     BIGINT      DEFAULT NULL COMMENT '创建人ID',
  created_at     DATETIME(3) NOT NULL COMMENT '创建时间',
  updated_by     BIGINT      DEFAULT NULL COMMENT '修改人ID',
  updated_at     DATETIME(3) NOT NULL COMMENT '更新时间',
  version        BIGINT      NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted        TINYINT     NOT NULL DEFAULT 0 COMMENT '软删标记(不参与唯一键)',
  PRIMARY KEY (id),
  UNIQUE KEY uk_alias (tenant_id, domain, alias_code, status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '标准码别名(归并/更名)';

-- 标准码变更 1:N（拆分）：无单一目标，单独承载；命中即 fail-closed
CREATE TABLE t_claim_std_code_split (
  id              BIGINT      NOT NULL COMMENT '主键(分布式ID)',
  domain          VARCHAR(32) NOT NULL COMMENT '主数据域',
  parent_code     VARCHAR(64) NOT NULL COMMENT '被拆分码',
  child_code      VARCHAR(64) NOT NULL COMMENT '拆分后码',
  split_rule_json JSON        DEFAULT NULL COMMENT '分流依据(院区/剂型…),供人工裁决参考',
  effective_from  DATETIME(3) NOT NULL COMMENT '业务生效起',
  status          VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE/DISABLED',
  tenant_id       BIGINT      NOT NULL COMMENT '租户',
  created_by      BIGINT      DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3) NOT NULL COMMENT '创建时间',
  updated_by      BIGINT      DEFAULT NULL COMMENT '修改人ID',
  updated_at      DATETIME(3) NOT NULL COMMENT '更新时间',
  version         BIGINT      NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted         TINYINT     NOT NULL DEFAULT 0 COMMENT '软删标记(不参与唯一键)',
  PRIMARY KEY (id),
  UNIQUE KEY uk_split (tenant_id, domain, parent_code, child_code)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '标准码拆分(1:N)';

-- 收单未命中队列：一码一行、状态流转（唯一键不含 status，
-- 否则 OPEN/RESOLVED/IGNORED 各占一行后第三次未命中直接撞键，队列静默停摆）
CREATE TABLE t_claim_mapping_miss (
  id                  BIGINT       NOT NULL COMMENT '主键(分布式ID)',
  insurer_code        VARCHAR(64)  NOT NULL COMMENT '保司编码',
  domain              VARCHAR(32)  NOT NULL COMMENT '主数据域',
  raw_code            VARCHAR(64)  NOT NULL COMMENT '未命中的保司侧码值',
  raw_name            VARCHAR(256) NOT NULL DEFAULT '' COMMENT '未命中的保司侧名称',
  name_normalized     VARCHAR(256) NOT NULL DEFAULT '' COMMENT '归一化名称',
  occur_count         INT          NOT NULL DEFAULT 1 COMMENT '累计未命中次数',
  reopen_count        INT          NOT NULL DEFAULT 0 COMMENT '已解决后再次未命中次数(映射失效信号)',
  last_case_no        VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '最近一次命中的案件号',
  first_seen_at       DATETIME(3)  NOT NULL COMMENT '首次出现',
  last_seen_at        DATETIME(3)  NOT NULL COMMENT '最近出现',
  status              VARCHAR(16)  NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN/RESOLVED/IGNORED',
  ignore_reason       VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '忽略理由',
  resolved_mapping_id BIGINT       DEFAULT NULL COMMENT '解决该未命中的映射ID',
  resolved_by         VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '处置人(operatorId;系统恢复=SYSTEM)',
  tenant_id           BIGINT       NOT NULL COMMENT '租户',
  created_by          BIGINT       DEFAULT NULL COMMENT '创建人ID',
  created_at          DATETIME(3)  NOT NULL COMMENT '创建时间',
  updated_by          BIGINT       DEFAULT NULL COMMENT '修改人ID',
  updated_at          DATETIME(3)  NOT NULL COMMENT '更新时间',
  version             BIGINT       NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  deleted             TINYINT      NOT NULL DEFAULT 0 COMMENT '软删标记(不参与唯一键)',
  PRIMARY KEY (id),
  UNIQUE KEY uk_miss (tenant_id, insurer_code, domain, raw_code),
  KEY idx_open (tenant_id, status, last_seen_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT = '收单映射未命中队列';

-- 与生效通道 0112 / 参考态 V22 / 活库逐字一致：已发迁移按 sha256 记 journal 不可回改，
-- 故由全量基线向已部署形态收敛（否则新装环境得到 DATETIME(3)+BIGINT 审计列，与升级环境分叉）。
CREATE TABLE t_claim_coverage_override (
  -- 已知欠账：应用层 CoverageOverrideApplicationService.of(null, ...) 依赖自增回填 id；
  -- 去 AUTO_INCREMENT 须先改应用为 Snowflake 生成并双写过渡，属 L3 联动变更（HC-009 登记豁免）。
  id                BIGINT        NOT NULL AUTO_INCREMENT,
  tenant_id         BIGINT        NOT NULL COMMENT '租户ID',
  biz_identity_code VARCHAR(64)   NOT NULL COMMENT '业务主体编码（映射键，须为 ACTIVE 主体）',
  coverage_uuid     VARCHAR(64)   NOT NULL COMMENT '责任UUID（t_adj_liability.liability_uuid，各版本共享）',
  override_field    VARCHAR(128)  NOT NULL COMMENT '覆盖维度：LIMIT_HOSPITAL_CODES / LIMIT_DIAGNOSIS_CODES / FEE_RULE.<feeCode>',
  standard_value    TEXT          NOT NULL COMMENT '创建/发布时的标准值快照（留痕；合并永远取实时标准）',
  override_value    TEXT          NOT NULL COMMENT '覆盖值（名单=分隔串；费用规则=JSON）',
  status            VARCHAR(16)   NOT NULL DEFAULT 'DISABLED' COMMENT 'DISABLED(未生效)/ACTIVE(已发布)',
  origin            VARCHAR(16)   NOT NULL DEFAULT 'EXCLUSIVE' COMMENT '覆盖三态(INHERIT通用继承/EXCLUSIVE专属覆盖/MODIFIED专属·改)',
  last_sync_version VARCHAR(32)   DEFAULT NULL COMMENT '最近同步标准版本号(可回退追溯锚点)',
  created_by        BIGINT        DEFAULT NULL COMMENT '创建人ID',
  created_at        DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by        BIGINT        DEFAULT NULL COMMENT '更新人ID',
  updated_at        DATETIME(3)   NOT NULL COMMENT '更新时间',
  deleted           TINYINT       NOT NULL DEFAULT 0 COMMENT 'SDK 软删标记（本域恒 0，见 §6.8 偏离说明）',
  version           BIGINT        NOT NULL DEFAULT 0 COMMENT 'SDK 乐观锁版本',
  PRIMARY KEY (id),
  UNIQUE KEY uk_coverage_override (tenant_id, biz_identity_code, coverage_uuid, override_field),
  KEY idx_coverage_override_lookup (tenant_id, coverage_uuid, status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '责任配置保司覆盖项（两段式）';

-- >>> BEGIN managed: migration-merged
-- 本区块由 scripts/sync-init-from-live.py 从活库导出，禁止手工编辑（改了 --check 即红）。
-- 内容 = 迁移脚本建过、且已在活库落地的结构表；新环境只需灌本文件。
-- 唯一规范化：剥离 AUTO_INCREMENT=<n>（数据状态，非结构）。

-- ── column_allocation（建自 0013_blueprint_reserved_columns.sql） ──
DROP TABLE IF EXISTS `column_allocation`;
CREATE TABLE `column_allocation` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `app_code` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `biz_identity_code` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `entity_type` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
  `data_type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `column_name` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `column_index` int NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int NOT NULL DEFAULT '0' COMMENT '乐观锁版本号',
  `created_at` timestamp(3) NULL DEFAULT CURRENT_TIMESTAMP(3),
  `created_by` bigint DEFAULT NULL COMMENT '创建人',
  `updated_at` timestamp(3) NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `updated_by` bigint DEFAULT NULL COMMENT '更新人',
  `recycled_at` timestamp(3) NULL DEFAULT NULL COMMENT '回收时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_allocation` (`tenant_id`,`app_code`,`biz_identity_code`,`entity_type`,`data_type`,`column_index`),
  UNIQUE KEY `uq_column_name` (`tenant_id`,`app_code`,`biz_identity_code`,`entity_type`,`column_name`),
  CONSTRAINT `column_allocation_chk_1` CHECK ((`data_type` in (_utf8mb4'STRING',_utf8mb4'NUMBER',_utf8mb4'TEXT',_utf8mb4'DATE',_utf8mb4'BOOLEAN',_utf8mb4'INTEGER',_utf8mb4'JSON',_utf8mb4'XML',_utf8mb4'GEO'))),
  CONSTRAINT `column_allocation_chk_2` CHECK ((`status` in (_utf8mb4'AVAILABLE',_utf8mb4'IN_USE',_utf8mb4'RECYCLED')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='扩展列分配表（SDK ColumnAllocator 维护的预留列池状态）';

-- ── field_metadata（建自 0013_blueprint_reserved_columns.sql） ──
DROP TABLE IF EXISTS `field_metadata`;
CREATE TABLE `field_metadata` (
  `id` bigint NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `tenant_id` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '租户ID',
  `app_code` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '应用编码',
  `biz_identity_code` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '业务身份编码',
  `entity_type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '实体类型（物理表名）',
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '字段名称',
  `column_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '列名称（ext_*）',
  `data_type` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '数据类型',
  `is_primary_key` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否为主键',
  `is_nullable` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否可为空',
  `default_value` text COLLATE utf8mb4_unicode_ci COMMENT '默认值',
  `constraints` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '约束条件',
  `is_virtual` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否为虚拟字段',
  `is_extension` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否为扩展字段',
  `deleted` tinyint(1) DEFAULT '0' COMMENT '逻辑删除标识',
  `created_by` bigint DEFAULT NULL COMMENT '创建者ID',
  `updated_by` bigint DEFAULT NULL COMMENT '更新者ID',
  `created_at` timestamp(6) NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
  `updated_at` timestamp(6) NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_field_metadata` (`entity_type`,`name`),
  KEY `idx_field_data_type` (`data_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='字段元数据表，记录所有字段（含预留列分配）的结构化信息';

-- ── meta_entity_action_def（建自 0032_runtime_action_spi.sql） ──
DROP TABLE IF EXISTS `meta_entity_action_def`;
CREATE TABLE `meta_entity_action_def` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL DEFAULT '0',
  `entity_code` varchar(128) NOT NULL,
  `action_code` varchar(128) NOT NULL,
  `label` varchar(128) NOT NULL,
  `from_status` varchar(64) DEFAULT NULL,
  `to_status` varchar(64) DEFAULT NULL,
  `status_field` varchar(64) NOT NULL DEFAULT 'status',
  `is_escape` tinyint NOT NULL DEFAULT '0',
  `handler_bean` varchar(255) DEFAULT NULL,
  `params_schema` varchar(2048) DEFAULT NULL,
  `permission_code` varchar(128) DEFAULT NULL,
  `requires_idempotency` tinyint NOT NULL DEFAULT '0',
  `sort_order` int NOT NULL DEFAULT '0',
  `is_entry` tinyint NOT NULL DEFAULT '0',
  `created_at` datetime(3) DEFAULT NULL,
  `updated_at` datetime(3) DEFAULT NULL,
  `deleted` tinyint NOT NULL DEFAULT '0',
  `version` bigint NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_action_tenant_entity_code` (`tenant_id`,`entity_code`,`action_code`),
  KEY `idx_action_entity_from` (`tenant_id`,`entity_code`,`from_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='RUNTIME 实体状态机动作定义';

-- ── meta_entity_ui_schema（建自 0046_entity_ui_schema.sql） ──
DROP TABLE IF EXISTS `meta_entity_ui_schema`;
CREATE TABLE `meta_entity_ui_schema` (
  `id` bigint NOT NULL AUTO_INCREMENT COMMENT '自增ID（schema 为轻量团队资产，无需雪花业务语义）',
  `tenant_id` bigint NOT NULL COMMENT '租户（与 meta_entity 同链路）',
  `entity_id` bigint NOT NULL COMMENT 'meta_entity.id（逻辑外键，不建物理 FK，防删实体级联惊动）',
  `schema_json` mediumtext NOT NULL COMMENT 'BoneUiSchema 草稿（schemaVersion=1）',
  `schema_version` int NOT NULL DEFAULT '1' COMMENT '协议大版本（const 1）',
  `schema_minor` int NOT NULL DEFAULT '1' COMMENT '协议增量版本（版本协商：未知 minor 只告警不拒绝）',
  `published_schema_json` mediumtext COMMENT '随实体发布打的快照（§发布联动）',
  `published_version` int DEFAULT NULL COMMENT '快照时的实体 version（对账用）',
  `base_template_code` varchar(128) DEFAULT NULL COMMENT '实例化来源模板 code（base 指针）',
  `base_version` varchar(32) DEFAULT NULL COMMENT '实例化时的模板版本',
  `follow_mode` varchar(16) NOT NULL DEFAULT 'pinned' COMMENT 'pinned/notify（永不自动推送）',
  `lock_version` bigint NOT NULL DEFAULT '0' COMMENT 'SDK @Version 乐观锁（禁 FOR UPDATE，ADR-0031）',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `created_by` bigint DEFAULT NULL,
  `updated_by` bigint DEFAULT NULL,
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '0-在用 1-已删',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_uischema_tenant_entity` (`tenant_id`,`entity_id`),
  KEY `idx_uischema_entity` (`entity_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='业务对象界面 schema（团队级，协议驱动渲染）';

-- ── meta_model_template_action（建自 0040_template_action_state_machine.sql） ──
DROP TABLE IF EXISTS `meta_model_template_action`;
CREATE TABLE `meta_model_template_action` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL DEFAULT '0',
  `template_id` bigint NOT NULL,
  `action_code` varchar(128) NOT NULL,
  `label` varchar(128) NOT NULL,
  `from_status` varchar(64) NOT NULL,
  `to_status` varchar(64) NOT NULL,
  `status_field` varchar(64) NOT NULL DEFAULT 'status',
  `is_escape` tinyint NOT NULL DEFAULT '0',
  `handler_bean` varchar(255) DEFAULT NULL,
  `params_schema` varchar(2048) DEFAULT NULL,
  `requires_idempotency` tinyint NOT NULL DEFAULT '0',
  `sort_order` int NOT NULL DEFAULT '0',
  `is_entry` tinyint NOT NULL DEFAULT '0',
  `created_at` datetime(3) DEFAULT NULL,
  `updated_at` datetime(3) DEFAULT NULL,
  `deleted` tinyint NOT NULL DEFAULT '0',
  `version` bigint NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tpl_action_code` (`tenant_id`,`template_id`,`action_code`),
  KEY `idx_tpl_action_from` (`tenant_id`,`template_id`,`from_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='模型模板状态机动作定义（实例化时展开为 meta_entity_action_def）';

-- ── meta_model_template_ui_history（建自 0046_entity_ui_schema.sql） ──
DROP TABLE IF EXISTS `meta_model_template_ui_history`;
CREATE TABLE `meta_model_template_ui_history` (
  `id` bigint NOT NULL AUTO_INCREMENT COMMENT '自增ID',
  `tenant_id` bigint NOT NULL COMMENT '租户（平台模板为 0）',
  `template_code` varchar(128) NOT NULL COMMENT '模板 code',
  `version` varchar(32) NOT NULL COMMENT '模板界面版本',
  `schema_json` mediumtext NOT NULL COMMENT '该版本的 baseUiSchema 全量',
  `published_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '快照时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tmpl_ui_hist` (`tenant_id`,`template_code`,`version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='模板界面版本快照（归并基线）';

-- ── meta_runtime_action_execution（建自 0032_runtime_action_spi.sql） ──
DROP TABLE IF EXISTS `meta_runtime_action_execution`;
CREATE TABLE `meta_runtime_action_execution` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL DEFAULT '0',
  `entity_code` varchar(128) NOT NULL,
  `record_id` varchar(64) NOT NULL,
  `action_code` varchar(128) NOT NULL,
  `idempotency_key` varchar(255) DEFAULT NULL,
  `status` tinyint NOT NULL DEFAULT '1' COMMENT '1=成功(终态), 2=失败(终态), 3=pending(begin已写未定论), 4=orphaned(副作用成功但状态未流转,终态)',
  `result_json` varchar(2048) DEFAULT NULL,
  `operator_id` varchar(64) DEFAULT NULL,
  `created_at` datetime(3) DEFAULT NULL,
  `handler_bean` varchar(255) DEFAULT NULL COMMENT '逃逸处理器 bean 名（dispatch 前快照）',
  `is_escape` tinyint NOT NULL DEFAULT '0' COMMENT '是否逃逸动作（有无外部副作用）',
  `params_json` varchar(2048) DEFAULT NULL COMMENT '动作入参快照（对账复原现场用）',
  `pending_at` datetime(3) DEFAULT NULL COMMENT 'begin 落行时间',
  `settled_at` datetime(3) DEFAULT NULL COMMENT '终态落定时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_exec_tenant_entity_record_action_idem` (`tenant_id`,`entity_code`,`record_id`,`action_code`,`idempotency_key`),
  KEY `idx_exec_tenant_entity_record` (`tenant_id`,`entity_code`,`record_id`),
  KEY `idx_exec_pending` (`status`,`pending_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='RUNTIME 动作执行日志（幂等去重 + 记录级变更审计）';

-- ── meta_runtime_record_audit（建自 0033_runtime_data_safety.sql） ──
DROP TABLE IF EXISTS `meta_runtime_record_audit`;
CREATE TABLE `meta_runtime_record_audit` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL DEFAULT '0',
  `entity_code` varchar(128) NOT NULL,
  `record_id` varchar(64) NOT NULL,
  `field_code` varchar(128) NOT NULL,
  `from_value` varchar(512) DEFAULT NULL,
  `to_value` varchar(512) DEFAULT NULL,
  `operator_id` varchar(64) DEFAULT NULL,
  `reason` varchar(512) DEFAULT NULL,
  `source` varchar(32) NOT NULL DEFAULT 'action' COMMENT 'action|api|admin-fix|delete|restore',
  `action_code` varchar(128) DEFAULT NULL,
  `trace_id` varchar(64) DEFAULT NULL,
  `created_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_audit_tenant_entity_record` (`tenant_id`,`entity_code`,`record_id`),
  KEY `idx_audit_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='运行时记录级变更审计（RC-009，append-only）';

-- ── t_adj_fee_type（建自 0101_synap_claim_phase1_record_tables.sql） ──
DROP TABLE IF EXISTS `t_adj_fee_type`;
CREATE TABLE `t_adj_fee_type` (
  `id` bigint NOT NULL COMMENT '费用类型ID(分布式ID)',
  `fee_type_code` varchar(32) NOT NULL COMMENT '费用类型编码',
  `fee_type_name` varchar(64) NOT NULL COMMENT '费用类型名称',
  `source` varchar(16) NOT NULL COMMENT 'INPUT 录入项 / CALCULATE 计算项',
  `input_code` varchar(64) NOT NULL DEFAULT '' COMMENT 'source=INPUT 时的录入编码',
  `calculate_formula` varchar(256) NOT NULL DEFAULT '' COMMENT 'source=CALCULATE 时的计算式',
  `parent_code` varchar(32) NOT NULL DEFAULT '' COMMENT '父费用类型编码',
  `is_default` tinyint NOT NULL DEFAULT '0' COMMENT '是否默认适用全部责任',
  `sort_no` int NOT NULL DEFAULT '0' COMMENT '排序',
  `status` varchar(16) NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE/RETIRED',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `version` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁版本',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_fee_type_code` (`tenant_id`,`fee_type_code`),
  KEY `idx_parent` (`tenant_id`,`parent_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='费用类型字典(录入项/计算项)';

-- ── t_claim_ai_feedback_event（建自 0124_synap_claim_ai_feedback_event.sql） ──
DROP TABLE IF EXISTS `t_claim_ai_feedback_event`;
CREATE TABLE `t_claim_ai_feedback_event` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `event_id` varchar(64) NOT NULL COMMENT '客户端事件UUID(幂等键,租户内唯一)',
  `claim_id` bigint NOT NULL COMMENT '案件ID',
  `event_type` varchar(16) NOT NULL COMMENT 'IMPRESSION/DISPOSITION',
  `trace_id` varchar(128) NOT NULL DEFAULT '' COMMENT '决策轨迹ID',
  `involvement` varchar(32) NOT NULL COMMENT 'AI参与四态，DISPOSITION仅允许AI_ASSISTED',
  `disposition` varchar(16) DEFAULT NULL COMMENT 'ADOPT/REJECT/MODIFY',
  `reason_type` varchar(32) DEFAULT NULL COMMENT 'ReasonType四值，REJECT/MODIFY必填',
  `comment_text` varchar(200) DEFAULT NULL COMMENT '人工备注(不进结构化口径)',
  `modified_fields_json` varchar(512) DEFAULT NULL COMMENT '被改字段名白名单JSON(不含值)',
  `scene` varchar(32) NOT NULL DEFAULT 'case' COMMENT 'case/review，禁blind_label',
  `actor_id` varchar(64) NOT NULL DEFAULT '' COMMENT '操作人(取认证主体,不接受客户端声明)',
  `version` bigint NOT NULL DEFAULT '0' COMMENT 'SDK版本列',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '服务端接收时间(唯一时间真源)',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tenant_event` (`tenant_id`,`event_id`),
  KEY `idx_tenant_claim` (`tenant_id`,`claim_id`,`created_at`),
  KEY `idx_tenant_type` (`tenant_id`,`event_type`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='AI建议曝光与人工裁决回流(append-only,不碰金额与决策)';

-- ── t_claim_assign_rule（建自 0125_synap_claim_task.sql） ──
DROP TABLE IF EXISTS `t_claim_assign_rule`;
CREATE TABLE `t_claim_assign_rule` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `rule_name` varchar(64) NOT NULL COMMENT '规则名(运营可读)',
  `task_type` varchar(32) NOT NULL COMMENT '适用任务类型;* 表示全部类型',
  `claim_type` varchar(32) NOT NULL DEFAULT '' COMMENT '险种;空=不限制',
  `source_channel` varchar(32) NOT NULL DEFAULT '' COMMENT '渠道;空=不限制',
  `amount_min` decimal(12,2) DEFAULT NULL COMMENT '金额下限(含);NULL=不设下限',
  `amount_max` decimal(12,2) DEFAULT NULL COMMENT '金额上限(不含);NULL=不设上限',
  `assignee_type` varchar(16) NOT NULL COMMENT '目标类型 USER/DEPT/ROLE',
  `assignee_id` varchar(64) NOT NULL COMMENT '目标ID;空串=规则未配置完整(不可命中)',
  `assign_dept_id` varchar(64) DEFAULT NULL COMMENT '目标部门(部门池归属口径)',
  `priority` int NOT NULL DEFAULT '100' COMMENT '求解优先级(升序优先;同值按id升序定序)',
  `enabled` tinyint NOT NULL DEFAULT '1' COMMENT '是否启用',
  `remark` varchar(200) DEFAULT NULL COMMENT '备注',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `version` bigint NOT NULL DEFAULT '0' COMMENT 'SDK版本列',
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tenant_rule_match` (`tenant_id`,`task_type`,`claim_type`,`source_channel`,`assignee_type`,`assignee_id`),
  KEY `idx_tenant_match` (`tenant_id`,`enabled`,`task_type`,`priority`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='案件分配规则(固定求解顺序:priority升序+id升序)';

-- ── t_claim_blind_label_task（建自 0122_synap_claim_blind_label_task.sql） ──
DROP TABLE IF EXISTS `t_claim_blind_label_task`;
CREATE TABLE `t_claim_blind_label_task` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `task_no` varchar(64) NOT NULL COMMENT '盲标任务号(租户内唯一)',
  `claim_id` bigint NOT NULL COMMENT '案件ID',
  `assignee_id` varchar(64) NOT NULL COMMENT '标注人ID(与本案抽检质检人互斥,防既有印象污染)',
  `status` varchar(16) NOT NULL COMMENT 'PENDING/LABELED/UNBLINDED(终态不可变)',
  `label_payload_json` text NOT NULL COMMENT '标注载荷JSON(材料引用;键名过AI痕迹禁区扫描)',
  `payload_hash` char(64) NOT NULL COMMENT '载荷指纹(sha256;派发即冻结)',
  `label_result_json` varchar(2000) DEFAULT NULL COMMENT '人工盲标结论JSON(提交时一次写入,不可改)',
  `submitted_at` datetime(3) DEFAULT NULL COMMENT '盲标结论提交时间',
  `ai_suggestion_json` varchar(2000) DEFAULT NULL COMMENT 'AI建议快照(解盲时才从决策轨迹读入;提交前库内无AI数据=物理分离)',
  `agreement` varchar(16) DEFAULT NULL COMMENT '配对结果(PAIRED成对产出/AI_ABSENT AI未真实参与;一致率由评测侧离线判定)',
  `unblinded_at` datetime(3) DEFAULT NULL COMMENT '解盲时间',
  `version` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁版本(SDK @Version 维护)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tenant_task_no` (`tenant_id`,`task_no`),
  KEY `idx_tenant_claim` (`tenant_id`,`claim_id`,`status`),
  KEY `idx_tenant_assignee` (`tenant_id`,`assignee_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='独立盲标任务(G4-1防反馈环:派发脱敏+一次提交+解盲才配对)';

-- ── t_claim_case_sla（建自 0072_synap_claim_missing_tables.sql） ──
DROP TABLE IF EXISTS `t_claim_case_sla`;
CREATE TABLE `t_claim_case_sla` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `claim_id` bigint NOT NULL COMMENT '案件ID',
  `current_status` varchar(32) NOT NULL COMMENT '当前状态(枚举name)',
  `current_stage` varchar(32) NOT NULL COMMENT '当前阶段码',
  `stage_entered_at` datetime(3) NOT NULL COMMENT '进入当前阶段时间(track 末次跃迁)',
  `legal_due_at` datetime(3) DEFAULT NULL COMMENT '法定时限截止(自然日)',
  `sla_due_at` datetime(3) DEFAULT NULL COMMENT '内部作业SLA截止',
  `remaining_work_hours` decimal(12,2) NOT NULL DEFAULT '0.00' COMMENT '剩余工作小时(下限0)',
  `hang_accum_seconds` bigint NOT NULL DEFAULT '0' COMMENT '累计挂起秒数(工作日口径)',
  `last_refresh_at` datetime(3) NOT NULL COMMENT '最近物化时间',
  `version` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁版本(SDK @Version 维护)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tenant_claim` (`tenant_id`,`claim_id`),
  KEY `idx_tenant_sla_due` (`tenant_id`,`sla_due_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='案件SLA计时物化读模型';

-- ── t_claim_case_track（建自 0072_synap_claim_missing_tables.sql） ──
DROP TABLE IF EXISTS `t_claim_case_track`;
CREATE TABLE `t_claim_case_track` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `claim_id` bigint NOT NULL COMMENT '案件ID',
  `from_status` varchar(32) NOT NULL COMMENT '跃迁前状态(枚举name; 建案为DRAFT)',
  `to_status` varchar(32) NOT NULL COMMENT '跃迁后状态(枚举name)',
  `stage` varchar(32) NOT NULL COMMENT '业务阶段码(与status正交)',
  `action_code` varchar(32) NOT NULL COMMENT '动作码(ACCEPT/ALLOCATE/PRE_EXAM_START/...)',
  `operator_id` varchar(64) NOT NULL COMMENT '操作人ID(取自已验签token)',
  `operator_name` varchar(64) DEFAULT NULL COMMENT '操作人名称(展示用快照)',
  `remark` varchar(512) DEFAULT NULL COMMENT '备注',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '发生时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  KEY `idx_tenant_claim` (`tenant_id`,`claim_id`,`created_at`),
  KEY `idx_tenant_to_status` (`tenant_id`,`to_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='案件状态流转流水(append-only)';

-- ── t_claim_flow_config（建自 0099_synap_claim_flow_config_feature_toggle.sql） ──
DROP TABLE IF EXISTS `t_claim_flow_config`;
CREATE TABLE `t_claim_flow_config` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `flow_key` varchar(64) NOT NULL COMMENT '流程键(如 ADJUSTMENT_ORDER；生命周期引擎按此读取)',
  `config_version` int NOT NULL COMMENT '配置发版号(禁止热改线上运行配置)',
  `config_json` text COMMENT '流程/钩子配置 JSON(节点编排/跳转/条件)',
  `active_flag` int NOT NULL DEFAULT '1' COMMENT '生效标记(1=当前生效版本, 0=历史版本)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `version` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁版本',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '软删标记',
  `active_key` varchar(64) GENERATED ALWAYS AS (if(((`active_flag` = 1) and (`deleted` = 0)),`flow_key`,NULL)) VIRTUAL COMMENT '生效版本唯一键载体(active_flag=1 且未软删时等于 flow_key, 否则 NULL；MySQL 唯一索引不视 NULL 为重复)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tenant_flow_version` (`tenant_id`,`flow_key`,`config_version`),
  UNIQUE KEY `uk_tenant_flow_active` (`tenant_id`,`active_key`),
  KEY `idx_flow` (`tenant_id`,`flow_key`,`active_flag`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='租户级流程/钩子配置(版本化, 改配置不发版)';

-- ── t_claim_inspection（建自 0072_synap_claim_missing_tables.sql） ──
DROP TABLE IF EXISTS `t_claim_inspection`;
CREATE TABLE `t_claim_inspection` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `inspection_no` varchar(64) NOT NULL COMMENT '抽检单号(租户内唯一)',
  `claim_id` bigint NOT NULL COMMENT '案件ID',
  `claim_no` varchar(64) NOT NULL DEFAULT '' COMMENT '案件号(冗余快照，列表免联查)',
  `dimension` varchar(16) NOT NULL COMMENT '抽检维度(AMOUNT/DOCUMENT/MEDICAL/PROCESS)',
  `sample_stratum` varchar(64) NOT NULL DEFAULT '' COMMENT '分层抽样标识',
  `inspect_type` varchar(8) NOT NULL COMMENT '发起方式(AUTO/MANUAL)',
  `status` varchar(16) NOT NULL COMMENT 'PENDING/IN_PROGRESS/CONCLUDED',
  `inspector_id` varchar(64) NOT NULL DEFAULT '' COMMENT '质检人ID',
  `inspected_at` datetime(3) DEFAULT NULL COMMENT '结论时间',
  `result` varchar(8) NOT NULL DEFAULT '' COMMENT '结论(PASS/DIFF; 未结论为空)',
  `diff_type` varchar(32) NOT NULL DEFAULT 'NONE' COMMENT '差异类型(ADJUST_MISMATCH/RULE_MISS/AI_MISJUDGE/QUOTA_ABNORMAL/NONE)',
  `diff_detail` varchar(1000) DEFAULT NULL COMMENT '差异明细JSON(字段->本方值/复核值; DIFF必填)',
  `action_taken` varchar(16) NOT NULL DEFAULT 'NONE' COMMENT '处置意图(RECALCULATE/REVIEW/REFUND/CLOSE/NONE)',
  `target_status` varchar(32) NOT NULL DEFAULT '' COMMENT '处置目标状态(§6.2枚举名或质检段30/31/32; 一期只登记)',
  `version` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁版本(SDK @Version 维护)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tenant_inspection_no` (`tenant_id`,`inspection_no`),
  KEY `idx_tenant_claim` (`tenant_id`,`claim_id`,`created_at`),
  KEY `idx_tenant_status` (`tenant_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='后督抽检单(任务+结论同表)';

-- ── t_claim_inspection_action（建自 0126_synap_claim_inspection_handoff.sql） ──
DROP TABLE IF EXISTS `t_claim_inspection_action`;
CREATE TABLE `t_claim_inspection_action` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `claim_id` bigint NOT NULL COMMENT '被抽检案件ID',
  `task_id` bigint DEFAULT NULL COMMENT '关联的重办任务ID(打回且开关开时生成;只登记时NULL)',
  `inspector_id` varchar(64) NOT NULL COMMENT '抽检人ID(取认证主体,不接受客户端声明)',
  `decision` varchar(32) NOT NULL COMMENT 'PASS/REJECT/BACK(通过/驳回/打回重办)',
  `back_reason` varchar(512) DEFAULT NULL COMMENT '打回原因(BACK时必填)',
  `reversal_verified` tinyint NOT NULL DEFAULT '0' COMMENT '已支付打回的冲正前置是否已核验(1=已冲正;0=未冲正或非已支付)',
  `feature_enabled` tinyint NOT NULL DEFAULT '1' COMMENT '处置时INSPECTION_ACTION开关态(0=只登记不流转;留痕自证)',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '处置时间(事实发生时点)',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '逻辑删除',
  PRIMARY KEY (`id`),
  KEY `idx_tenant_claim` (`tenant_id`,`claim_id`,`created_at`),
  KEY `idx_tenant_inspector` (`tenant_id`,`inspector_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='抽检处置留痕(append-only事实:抽检人/结论/打回原因/关联任务,不可改写)';

-- ── t_claim_review_record（建自 0101_synap_claim_phase1_record_tables.sql） ──
DROP TABLE IF EXISTS `t_claim_review_record`;
CREATE TABLE `t_claim_review_record` (
  `id` bigint NOT NULL COMMENT '复核记录ID(分布式ID)',
  `claim_id` bigint NOT NULL COMMENT '案件ID',
  `settlement_no` varchar(64) NOT NULL DEFAULT '' COMMENT '结算单号(资金侧复核时填)',
  `role` varchar(24) NOT NULL COMMENT 'REVIEW 核赔 / SECOND_REVIEW 双人复核 / APPROVE 调账审批',
  `reviewer_id` varchar(64) NOT NULL COMMENT '复核人',
  `operator_id` varchar(64) NOT NULL DEFAULT '' COMMENT '发起人(校验 reviewer_id != operator_id, §11.10)',
  `amount` decimal(12,2) NOT NULL DEFAULT '0.00' COMMENT '本次复核金额',
  `decision` varchar(24) NOT NULL COMMENT 'APPROVED/REJECTED/REQUEST_MORE_EVIDENCE',
  `comment` varchar(2000) NOT NULL DEFAULT '' COMMENT '复核意见(拒赔五要素)',
  `created_at` datetime(3) NOT NULL COMMENT '复核时间',
  `tenant_id` bigint NOT NULL COMMENT '租户(安全隔离+按租户对账)',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间(随创建写一次，业务不再改)',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '软删标记(业务不删，列由框架注入)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_claim_role_reviewer` (`claim_id`,`role`,`reviewer_id`),
  KEY `idx_claim` (`claim_id`),
  KEY `idx_reviewer` (`tenant_id`,`reviewer_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='复核/审核留痕(append-only)';

-- ── t_claim_rule_hit（建自 0101_synap_claim_phase1_record_tables.sql） ──
DROP TABLE IF EXISTS `t_claim_rule_hit`;
CREATE TABLE `t_claim_rule_hit` (
  `id` bigint NOT NULL COMMENT '命中ID(分布式ID)',
  `claim_id` bigint NOT NULL COMMENT '案件ID',
  `execution_id` bigint NOT NULL COMMENT '决策执行ID',
  `rule_code` varchar(64) NOT NULL COMMENT '规则编码',
  `rule_version` varchar(32) NOT NULL COMMENT '规则版本',
  `rule_category` varchar(16) NOT NULL COMMENT 'R-AREA/R-DIR/R-DED/R-RAT/R-CAP/R-DEC/R-FAST/R-MAN/R-FRAUD',
  `priority` int NOT NULL DEFAULT '5' COMMENT '裁决优先级 P0-P5',
  `input_snapshot` json DEFAULT NULL COMMENT '命中时输入快照',
  `conclusion` varchar(512) NOT NULL DEFAULT '' COMMENT '规则结论',
  `hit_at` datetime(3) NOT NULL COMMENT '命中时间',
  `tenant_id` bigint NOT NULL COMMENT '租户(安全隔离+按租户对账)',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间(随创建写一次，业务不再改)',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '软删标记(业务不删，列由框架注入)',
  PRIMARY KEY (`id`),
  KEY `idx_tenant_claim` (`tenant_id`,`claim_id`),
  KEY `idx_rule` (`rule_code`,`rule_version`),
  KEY `idx_execution` (`execution_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='规则命中记录(append-only)';

-- ── t_claim_stakeholder（建自 0101_synap_claim_phase1_record_tables.sql） ──
DROP TABLE IF EXISTS `t_claim_stakeholder`;
CREATE TABLE `t_claim_stakeholder` (
  `id` bigint NOT NULL COMMENT '干系人ID(分布式ID)',
  `claim_id` bigint NOT NULL COMMENT '案件ID',
  `role` varchar(16) NOT NULL COMMENT 'REPORTER/INSURED/APPLICANT/PAYEE',
  `person_id_hash` char(64) NOT NULL COMMENT '假名化人员ID(PIPL 29 擦除锚点)',
  `name_masked` varchar(64) NOT NULL COMMENT '姓名(遮蔽)',
  `relation` varchar(32) NOT NULL DEFAULT '' COMMENT '与被保人关系',
  `relation_to_insured` varchar(32) NOT NULL DEFAULT '' COMMENT '与出险人关系(归一编码); 空=未登记',
  `relation_to_applicant` varchar(32) NOT NULL DEFAULT '' COMMENT '与主被保人/申请人关系(归一编码); 空=未登记',
  `relation_to_beneficiary` varchar(32) NOT NULL DEFAULT '' COMMENT '与受益人关系(归一编码); 空=未登记',
  `benefit_percentage` decimal(5,2) DEFAULT NULL COMMENT '受益份额百分比(0..100); NULL=未登记, 与0%严格区分',
  `related_benefit_id` bigint DEFAULT NULL COMMENT '关联受益行ID(同案另一受益人); NULL=不关联',
  `business_type` varchar(16) NOT NULL DEFAULT '' COMMENT '主体类型(person/company); 空=未登记; 与collect_type分工:主体身份vs账户形态',
  `business_name` varchar(128) NOT NULL DEFAULT '' COMMENT '对公主体企业名称; 对公必填',
  `business_license_no` varchar(64) NOT NULL DEFAULT '' COMMENT '统一社会信用代码; 对公必填; 公开工商登记信息',
  `business_legal_person` varchar(64) NOT NULL DEFAULT '' COMMENT '法定代表人姓名(公开工商登记信息); 对公可空',
  `phone_masked` varchar(32) NOT NULL DEFAULT '' COMMENT '手机号(前后4位)',
  `collect_type` varchar(32) NOT NULL DEFAULT '' COMMENT '领款人类型',
  `bank_ref` varchar(256) NOT NULL DEFAULT '' COMMENT '领款账户引用(加密)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `version` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁版本',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  KEY `idx_claim` (`claim_id`),
  KEY `idx_person` (`tenant_id`,`person_id_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='赔案干系人(报案人/被保人/申请人/领款人)';

-- ── t_claim_task（建自 0125_synap_claim_task.sql） ──
DROP TABLE IF EXISTS `t_claim_task`;
CREATE TABLE `t_claim_task` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `task_no` varchar(64) NOT NULL COMMENT '任务号(租户内唯一,外部引用键)',
  `claim_id` bigint NOT NULL COMMENT '案件ID(一案多任务,非唯一)',
  `task_type` varchar(32) NOT NULL COMMENT 'INITIAL_REVIEW/FIX_SUPPLEMENT/SECOND_REVIEW/INSPECTION',
  `status` varchar(32) NOT NULL COMMENT 'PENDING_CLAIM/ASSIGNED/PROCESSING/DONE/CANCELLED',
  `assignee_type` varchar(16) DEFAULT NULL COMMENT 'USER/DEPT/ROLE;NULL=入池未指派',
  `assignee_id` varchar(64) DEFAULT NULL COMMENT '归属主体ID(USER=用户ID DEPT=部门ID ROLE=角色码)',
  `assign_dept_id` varchar(64) DEFAULT NULL COMMENT '归属部门(部门池口径)',
  `assign_rule_id` bigint DEFAULT NULL COMMENT '命中的分配规则ID(可审计:为什么是这个归属)',
  `assign_reason` varchar(32) DEFAULT NULL COMMENT 'RULE_MATCH/NO_RULE/ALL_INELIGIBLE/BACKFILL',
  `priority` int NOT NULL DEFAULT '0' COMMENT '优先级(数值越小越先处理)',
  `claim_type` varchar(32) NOT NULL DEFAULT '' COMMENT '险种快照(规则匹配维度)',
  `source_channel` varchar(32) NOT NULL DEFAULT '' COMMENT '渠道快照(规则匹配维度)',
  `claim_amount` decimal(12,2) NOT NULL DEFAULT '0.00' COMMENT '申请金额快照(金额段匹配与审计)',
  `assigned_at` datetime(3) DEFAULT NULL COMMENT '指派时间(入池任务为NULL)',
  `claimed_at` datetime(3) DEFAULT NULL COMMENT '被领取时间',
  `finished_at` datetime(3) DEFAULT NULL COMMENT '进入终态(DONE/CANCELLED)时间',
  `due_at` datetime(3) DEFAULT NULL COMMENT '处理时限(批4超时回池用,本批只留位)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `version` bigint NOT NULL DEFAULT '0' COMMENT 'SDK版本列(乐观锁,并发自领互斥)',
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
  `active_key` varchar(64) GENERATED ALWAYS AS (if(((`status` in (_utf8mb4'PENDING_CLAIM',_utf8mb4'ASSIGNED',_utf8mb4'PROCESSING')) and (`deleted` = 0)),concat(`claim_id`,_utf8mb4':',`task_type`),NULL)) VIRTUAL COMMENT '生效任务唯一键载体(终态为NULL,不占唯一性;生成列不进实体)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tenant_task_no` (`tenant_id`,`task_no`),
  UNIQUE KEY `uk_tenant_active` (`tenant_id`,`active_key`),
  KEY `idx_tenant_assignee_status` (`tenant_id`,`assignee_id`,`status`,`priority`,`created_at`),
  KEY `idx_tenant_dept_status` (`tenant_id`,`assign_dept_id`,`status`,`created_at`),
  KEY `idx_tenant_claim_type` (`tenant_id`,`claim_id`,`task_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='案件任务(一案多任务:独立领取/独立状态/归属事实可审计)';

-- ── t_claim_task_transfer（建自 0126_synap_claim_inspection_handoff.sql） ──
DROP TABLE IF EXISTS `t_claim_task_transfer`;
CREATE TABLE `t_claim_task_transfer` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `task_id` bigint NOT NULL COMMENT '被转交任务ID',
  `claim_id` bigint NOT NULL COMMENT '案件ID(便于追溯)',
  `from_assignee_id` varchar(64) DEFAULT NULL COMMENT '转出人ID(入池任务可为空)',
  `to_assignee_id` varchar(64) NOT NULL COMMENT '转入人ID',
  `reason` varchar(512) DEFAULT NULL COMMENT '转交原因',
  `transferred_by` varchar(64) NOT NULL COMMENT '操作人ID(取认证主体)',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '转交时间(事实发生时点,不可改写)',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '逻辑删除',
  PRIMARY KEY (`id`),
  KEY `idx_tenant_task` (`tenant_id`,`task_id`,`created_at`),
  KEY `idx_tenant_claim` (`tenant_id`,`claim_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='任务转交留痕(append-only事实:转出/转入/原因/时间,历史不可更新)';

-- ── t_claim_user_agent（建自 0126_synap_claim_inspection_handoff.sql） ──
DROP TABLE IF EXISTS `t_claim_user_agent`;
CREATE TABLE `t_claim_user_agent` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `principal_id` varchar(64) NOT NULL COMMENT '被代理人ID(请假/缺席方)',
  `agent_id` varchar(64) NOT NULL COMMENT '代理人ID',
  `valid_from` datetime(3) NOT NULL COMMENT '生效起(含)',
  `valid_to` datetime(3) DEFAULT NULL COMMENT '生效止(不含);NULL=长期有效',
  `state` varchar(16) NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE/INACTIVE(应用层按区间维护;生成列唯一性口径)',
  `reason` varchar(200) DEFAULT NULL COMMENT '代理事由(可审计)',
  `created_by` bigint DEFAULT NULL COMMENT '登记人ID',
  `created_at` datetime(3) NOT NULL COMMENT '登记时间',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '逻辑删除',
  `active_key` varchar(64) GENERATED ALWAYS AS (if((`state` = _utf8mb4'ACTIVE'),`principal_id`,NULL)) VIRTUAL COMMENT '生效代理唯一键载体(非ACTIVE为NULL不占唯一性;生成列不进实体)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tenant_active_agent` (`tenant_id`,`active_key`),
  KEY `idx_tenant_principal` (`tenant_id`,`principal_id`,`valid_from`,`valid_to`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='代理区间(append-only事实:同一被代理人同一时段至多一条生效代理)';

-- ── t_domain_event_outbox（建自 0072_synap_claim_missing_tables.sql） ──
DROP TABLE IF EXISTS `t_domain_event_outbox`;
CREATE TABLE `t_domain_event_outbox` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `aggregate` varchar(64) NOT NULL COMMENT '聚合类型(ClaimCase/Evidence/...)',
  `aggregate_id` bigint NOT NULL COMMENT '聚合ID',
  `event_type` varchar(128) NOT NULL COMMENT '事件类型(全限定类名或短名)',
  `payload` text NOT NULL COMMENT '事件载荷(JSON)',
  `status` varchar(16) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/SENT/FAILED',
  `retry_count` int NOT NULL DEFAULT '0' COMMENT '重试次数',
  `next_retry_at` datetime(3) DEFAULT NULL COMMENT '下次重试时间(退避)',
  `version` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁版本(SDK @Version 维护)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  KEY `idx_tenant_status_retry` (`tenant_id`,`status`,`next_retry_at`),
  KEY `idx_tenant_aggregate` (`tenant_id`,`aggregate`,`aggregate_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='领域事件出箱(Outbox)';

-- ── t_expense_category（建自 0037_runtime_expense_l1_relations.sql） ──
DROP TABLE IF EXISTS `t_expense_category`;
CREATE TABLE `t_expense_category` (
  `id` bigint NOT NULL COMMENT '主键（Snowflake）',
  `tenant_id` bigint NOT NULL DEFAULT '0' COMMENT '租户ID',
  `code` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '类别编码',
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '类别名称（REFERENCE labelField）',
  `enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否启用',
  `sort_order` int NOT NULL DEFAULT '0' COMMENT '排序',
  `version` int NOT NULL DEFAULT '0' COMMENT '乐观锁',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '逻辑删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_expense_category_tenant_code` (`tenant_id`,`code`,`deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='费用报销类别主数据（REFERENCE 目标实体）';

-- ── t_expense_reimbursement（建自 0037_runtime_expense_l1_relations.sql） ──
DROP TABLE IF EXISTS `t_expense_reimbursement`;
CREATE TABLE `t_expense_reimbursement` (
  `id` bigint NOT NULL COMMENT '主键（Snowflake）',
  `tenant_id` bigint NOT NULL DEFAULT '0' COMMENT '租户ID',
  `claim_no` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '报销单号（L0 模板同构）',
  `title` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '报销事由',
  `amount` decimal(20,6) NOT NULL COMMENT '报销金额（G20 精度路线未动，演示口径诚实化注记）',
  `category_id` bigint DEFAULT NULL COMMENT '消费类别（REFERENCE → t_expense_category，L1 演进替代 ENUM 码表）',
  `expense_date` date DEFAULT NULL COMMENT '消费日期',
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'DRAFT' COMMENT '状态机（meta_entity_action_def 的 from/to_status 驱动）',
  `applicant` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '申请人',
  `remark` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '备注',
  `cost_center` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '成本中心',
  `attachment` text COLLATE utf8mb4_unicode_ci COMMENT '附件清单（ATTACHMENT 关系，JSON 数组串：[{"name","url","size"}]）',
  `version` int NOT NULL DEFAULT '0' COMMENT '乐观锁',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '逻辑删除',
  `ext_str_01` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_expense_reimbursement_tenant_no` (`tenant_id`,`claim_no`,`deleted`),
  KEY `idx_expense_reimbursement_tenant_status` (`tenant_id`,`status`),
  KEY `idx_expense_reimbursement_tenant_category` (`tenant_id`,`category_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='费用报销单（L1：头，1—N 明细，REFERENCE 类别，ATTACHMENT 附件）';

-- ── t_expense_reimbursement_item（建自 0037_runtime_expense_l1_relations.sql） ──
DROP TABLE IF EXISTS `t_expense_reimbursement_item`;
CREATE TABLE `t_expense_reimbursement_item` (
  `id` bigint NOT NULL,
  `tenant_id` bigint NOT NULL,
  `amount` decimal(20,6) DEFAULT NULL,
  `category_id` varchar(255) DEFAULT NULL,
  `claim_id` bigint DEFAULT NULL,
  `expense_date` varchar(255) DEFAULT NULL,
  `remark` varchar(255) DEFAULT NULL,
  `sort_order` int DEFAULT NULL,
  `version` int NOT NULL DEFAULT '0',
  `deleted` smallint NOT NULL DEFAULT '0',
  `created_at` datetime DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `created_by` varchar(64) DEFAULT NULL,
  `updated_by` varchar(64) DEFAULT NULL,
  `ext_str_01` varchar(255) DEFAULT NULL,
  `ext_str_02` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ── t_feature_toggle（建自 0099_synap_claim_flow_config_feature_toggle.sql） ──
DROP TABLE IF EXISTS `t_feature_toggle`;
CREATE TABLE `t_feature_toggle` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `feature_key` varchar(64) NOT NULL COMMENT '特性键(如 AUTO_APPROVE)',
  `state` varchar(16) NOT NULL COMMENT 'ENABLED/DISABLED(三态: 无记录=继承全局开关)',
  `rollout_pct` int NOT NULL DEFAULT '0' COMMENT '灰度比例 0-100(按租户哈希命中)',
  `remark` varchar(255) NOT NULL DEFAULT '' COMMENT '备注/变更原因',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `version` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁版本',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '软删标记',
  `config_json` text COMMENT '开关附带参数(JSON：阈值/灰度细分；NULL=沿用代码常量)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tenant_feature` (`tenant_id`,`feature_key`),
  KEY `idx_key` (`feature_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='租户级特性开关与灰度比例(三态)';

-- ── t_reconciliation_action（建自 0089_synap_claim_reconciliation_action.sql） ──
DROP TABLE IF EXISTS `t_reconciliation_action`;
CREATE TABLE `t_reconciliation_action` (
  `id` bigint NOT NULL COMMENT '处置动作ID(分布式ID)',
  `target_type` varchar(24) NOT NULL COMMENT '目标类型(DIFF=对账差异/QUOTA_ACCOUNT=额度账户)',
  `target_id` bigint NOT NULL COMMENT '目标ID(差异ID 或 额度账户ID)',
  `action_type` varchar(32) NOT NULL COMMENT '动作类型(DIFF_RESOLVE=差异处置/PROJECTION_REBUILD=按流水重建投影)',
  `resolution` varchar(16) NOT NULL DEFAULT '' COMMENT '处置结论(仅 DIFF_RESOLVE: RESOLVED/ADJUSTED/WAIVED)',
  `detail` varchar(512) NOT NULL DEFAULT '' COMMENT '处置说明/重算逐列 before->after',
  `operator_id` varchar(64) NOT NULL COMMENT '操作人(取自鉴权身份，不接受请求体自报)',
  `occurred_at` datetime(3) NOT NULL COMMENT '动作发生时间',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间(随创建写一次，业务不再改)',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '逻辑删除(业务不删，列由框架注入)',
  PRIMARY KEY (`id`),
  KEY `idx_target` (`tenant_id`,`target_type`,`target_id`,`occurred_at`),
  KEY `idx_action` (`tenant_id`,`action_type`,`occurred_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='资金对账处置流水(append-only)';

-- ── t_reconciliation_diff（建自 0072_synap_claim_missing_tables.sql） ──
DROP TABLE IF EXISTS `t_reconciliation_diff`;
CREATE TABLE `t_reconciliation_diff` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `report_id` bigint NOT NULL COMMENT '报表ID',
  `claim_no` varchar(64) NOT NULL COMMENT '案件号',
  `settlement_no` varchar(64) NOT NULL COMMENT '结算单号',
  `diff_type` varchar(32) NOT NULL COMMENT '差异类型(AMOUNT_MISMATCH/STATUS_MISMATCH/ONLY_LOCAL/ONLY_REMOTE)',
  `local_amount` decimal(12,2) DEFAULT NULL COMMENT '本方金额',
  `remote_amount` decimal(12,2) DEFAULT NULL COMMENT '对方金额',
  `local_stage` varchar(32) NOT NULL COMMENT '本方资金阶段',
  `remote_status` varchar(32) NOT NULL COMMENT '对方状态',
  `resolution` varchar(16) NOT NULL COMMENT '处理状态(PENDING/...)',
  `resolved_by` varchar(64) NOT NULL DEFAULT '' COMMENT '处理人',
  `version` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁版本(SDK @Version 维护; 并发处置后写者须失败)',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  KEY `idx_report` (`report_id`),
  KEY `idx_tenant_resolution` (`tenant_id`,`resolution`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='对账差异明细';

-- ── t_reconciliation_report（建自 0072_synap_claim_missing_tables.sql） ──
DROP TABLE IF EXISTS `t_reconciliation_report`;
CREATE TABLE `t_reconciliation_report` (
  `id` bigint NOT NULL COMMENT '主键(分布式ID)',
  `biz_date` date NOT NULL COMMENT '业务日期',
  `channel` varchar(32) NOT NULL COMMENT '对账渠道(QUOTA 等)',
  `total_count` int NOT NULL DEFAULT '0' COMMENT '总笔数',
  `balanced_count` int NOT NULL DEFAULT '0' COMMENT '平账笔数',
  `diff_count` int NOT NULL DEFAULT '0' COMMENT '差异笔数',
  `total_amount` decimal(12,2) NOT NULL DEFAULT '0.00' COMMENT '本方总金额',
  `counter_amount` decimal(12,2) NOT NULL DEFAULT '0.00' COMMENT '对方总金额',
  `status` varchar(16) NOT NULL COMMENT '报表状态',
  `checked_at` datetime(3) NOT NULL COMMENT '对账执行时间',
  `tenant_id` bigint NOT NULL COMMENT '租户',
  `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tenant_date_channel` (`tenant_id`,`biz_date`,`channel`),
  KEY `idx_tenant_checked` (`tenant_id`,`checked_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='对账报表';

-- ── wf_active_instance（建自 0056_wf_workflow_tables.sql） ──
DROP TABLE IF EXISTS `wf_active_instance`;
CREATE TABLE `wf_active_instance` (
  `tenant_id` bigint NOT NULL,
  `entity_code` varchar(128) NOT NULL,
  `record_id` varchar(128) NOT NULL,
  `instance_id` varchar(64) NOT NULL,
  `created_at` timestamp NOT NULL,
  `updated_at` timestamp NOT NULL,
  `deleted` bit(1) NOT NULL DEFAULT b'0',
  PRIMARY KEY (`tenant_id`,`entity_code`,`record_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='一单据一活动实例指针（start 同事务插撞 PK ⇒ 幂等复用）';

-- ── wf_binding（建自 0056_wf_workflow_tables.sql） ──
DROP TABLE IF EXISTS `wf_binding`;
CREATE TABLE `wf_binding` (
  `id` varchar(64) NOT NULL,
  `tenant_id` bigint NOT NULL,
  `entity_code` varchar(128) NOT NULL,
  `def_key` varchar(128) NOT NULL,
  `start_action` varchar(64) NOT NULL DEFAULT 'submit',
  `enabled` bit(1) NOT NULL DEFAULT b'1',
  `created_by` varchar(64) NOT NULL,
  `created_at` timestamp NOT NULL,
  `updated_by` varchar(64) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted` bit(1) NOT NULL DEFAULT b'0',
  `version` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_binding` (`tenant_id`,`entity_code`,`deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='实体 → 流程定义绑定（v1 handler 硬编码 def_key，本表为运营侧真源预告）';

-- ── wf_instance（建自 0056_wf_workflow_tables.sql） ──
DROP TABLE IF EXISTS `wf_instance`;
CREATE TABLE `wf_instance` (
  `id` varchar(64) NOT NULL,
  `tenant_id` bigint NOT NULL,
  `entity_code` varchar(128) NOT NULL,
  `record_id` varchar(128) NOT NULL,
  `def_key` varchar(128) NOT NULL,
  `def_version` int NOT NULL,
  `current_node_code` varchar(128) NOT NULL,
  `phase` varchar(32) NOT NULL,
  `started_by` varchar(64) NOT NULL,
  `started_at` timestamp NOT NULL,
  `node_round` int NOT NULL DEFAULT '0' COMMENT '节点轮次（每次推进自增，会签判据按轮次过滤）',
  `node_entered_at` datetime(3) NOT NULL COMMENT '进入当前节点的时刻（SLA / 卡死看门狗依据，不参与推进判据）',
  `reject_rounds` int NOT NULL DEFAULT '0' COMMENT '累计驳回退回次数（循环防护计数，一次退回=一轮）',
  `finished_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NOT NULL,
  `created_by` varchar(64) NOT NULL,
  `created_at` timestamp NOT NULL,
  `updated_by` varchar(64) DEFAULT NULL,
  `deleted` bit(1) NOT NULL DEFAULT b'0',
  `version` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_entity_record` (`tenant_id`,`entity_code`,`record_id`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='审批流实例（phase 是流程进度权威；业务 status 是对外投影）';

-- ── wf_notification（建自 0056_wf_workflow_tables.sql） ──
DROP TABLE IF EXISTS `wf_notification`;
CREATE TABLE `wf_notification` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '通知主键（平台分布式ID）',
  `tenant_id` bigint NOT NULL DEFAULT '0' COMMENT '租户ID',
  `recipient_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '接收人账户ID（办理人 / 管理员）',
  `type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '通知类型（TASK_CREATED/URGED/REASSIGNED/SUSPENDED/TERMINATED）',
  `instance_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '关联流程实例',
  `entity_code` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '业务实体编码',
  `record_id` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '业务单据记录ID',
  `node_code` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '关联节点编码',
  `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '通知标题',
  `body` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '通知正文',
  `read_flag` tinyint(1) NOT NULL DEFAULT '0' COMMENT '已读标记（0未读/1已读）',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
  `created_by` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '创建人（通知发起方账户ID）',
  `updated_by` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '更新人',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '软删标记',
  `version` int NOT NULL DEFAULT '0' COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  KEY `idx_wf_notification_inbox` (`tenant_id`,`recipient_id`,`read_flag`,`deleted`),
  KEY `idx_wf_notification_instance` (`tenant_id`,`instance_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='工作流站内信通知';

-- ── wf_process_def（建自 0056_wf_workflow_tables.sql） ──
DROP TABLE IF EXISTS `wf_process_def`;
CREATE TABLE `wf_process_def` (
  `id` varchar(64) NOT NULL,
  `tenant_id` bigint NOT NULL,
  `def_key` varchar(128) NOT NULL,
  `def_name` varchar(255) NOT NULL,
  `def_version` int NOT NULL,
  `status` varchar(32) NOT NULL,
  `enabled` bit(1) NOT NULL DEFAULT b'1',
  `definition_json` mediumtext NOT NULL,
  `created_by` varchar(64) NOT NULL,
  `created_at` timestamp NOT NULL,
  `updated_by` varchar(64) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted` bit(1) NOT NULL DEFAULT b'0',
  `version` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_def_key_version` (`tenant_id`,`def_key`,`def_version`,`deleted`),
  UNIQUE KEY `uk_wf_def_ver` (`tenant_id`,`def_key`,`def_version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='审批流流程定义（整图 JSON 快照，不拆节点表）';

-- ── wf_process_draft（建自 0065_wf_process_draft.sql） ──
DROP TABLE IF EXISTS `wf_process_draft`;
CREATE TABLE `wf_process_draft` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '草稿主键',
  `tenant_id` bigint NOT NULL DEFAULT '0' COMMENT '租户ID',
  `def_key` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '流程定义KEY（一 key 一稿）',
  `def_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '流程名称',
  `definition_json` json NOT NULL COMMENT '流程定义JSON原文（含引擎不读的 ui 段：画布坐标）',
  `revision` int NOT NULL DEFAULT '0' COMMENT '乐观锁（前端读到的值作下一次覆盖的谓词）',
  `created_by` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '创建人',
  `created_at` datetime(3) NOT NULL COMMENT '创建时间',
  `updated_by` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '更新人',
  `updated_at` datetime(3) DEFAULT NULL COMMENT '更新时间',
  `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '软删标记（实际丢弃走物理删除，见仓储注释）',
  `version` int NOT NULL DEFAULT '0' COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_wf_draft_key` (`tenant_id`,`def_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='工作流流程定义草稿（设计态，可变）';

-- ── wf_status_outbox（建自 0056_wf_workflow_tables.sql） ──
DROP TABLE IF EXISTS `wf_status_outbox`;
CREATE TABLE `wf_status_outbox` (
  `id` varchar(64) NOT NULL,
  `tenant_id` bigint NOT NULL,
  `instance_id` varchar(64) NOT NULL,
  `entity_code` varchar(128) NOT NULL,
  `record_id` varchar(128) NOT NULL,
  `operator_id` varchar(64) DEFAULT NULL COMMENT '真实操作人（决策人）；对账补投的行为 NULL',
  `intent` varchar(32) NOT NULL,
  `action_code` varchar(64) DEFAULT NULL,
  `params_json` text,
  `state` varchar(16) NOT NULL,
  `retry_count` int NOT NULL DEFAULT '0',
  `next_retry_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL,
  `updated_at` timestamp NOT NULL,
  `deleted` bit(1) NOT NULL DEFAULT b'0',
  PRIMARY KEY (`id`),
  KEY `idx_poll` (`state`,`next_retry_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='状态投影发件箱（引擎意图 → 中继落地；多副本 CLAIMED 原子抢占）';

-- ── wf_task（建自 0056_wf_workflow_tables.sql） ──
DROP TABLE IF EXISTS `wf_task`;
CREATE TABLE `wf_task` (
  `id` varchar(64) NOT NULL,
  `tenant_id` bigint NOT NULL,
  `instance_id` varchar(64) NOT NULL,
  `node_code` varchar(128) NOT NULL,
  `assignee_id` varchar(64) NOT NULL,
  `status` varchar(32) NOT NULL,
  `decision` varchar(32) DEFAULT NULL,
  `comment` varchar(1024) DEFAULT NULL,
  `due_at` timestamp NULL DEFAULT NULL,
  `node_round` int NOT NULL DEFAULT '0' COMMENT '所属节点轮次（写入时取自 wf_instance.node_round）',
  `decided_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL,
  `updated_at` timestamp NOT NULL,
  `created_by` varchar(64) NOT NULL,
  `updated_by` varchar(64) DEFAULT NULL,
  `deleted` bit(1) NOT NULL DEFAULT b'0',
  `version` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_assignee_status` (`tenant_id`,`assignee_id`,`status`,`deleted`),
  KEY `idx_instance` (`tenant_id`,`instance_id`,`deleted`),
  KEY `idx_wf_task_node_round` (`tenant_id`,`instance_id`,`node_code`,`node_round`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='审批任务（办理人在节点进入时一次性解析并冻结）';

-- <<< END managed: migration-merged

-- ── 采购交易（procurement-transaction-pr-po-slice，2026-11-17 首次引入 t_proc_*） ──
-- 金额 DECIMAL(19,4) + currency CHAR(3)，数量 DECIMAL(19,6)，禁用 float/double。
-- 审计四列 DATETIME(3) UTC + tenant_id + deleted + version 齐全（DDL ↔ @Column 对账测试守护）。
DROP TABLE IF EXISTS `t_proc_requisition`;
CREATE TABLE `t_proc_requisition` (
  `id`                  BIGINT          NOT NULL COMMENT '请购单主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `pr_no`               VARCHAR(64)     NOT NULL COMMENT '请购单号 PR-{yyyy}-{6位}',
  `org_id`              BIGINT          NOT NULL COMMENT '组织ID',
  `legal_entity_id`     BIGINT          DEFAULT NULL COMMENT '法人实体ID（目录来源自动下单必需；为空则保持 APPROVED 人工转单）',
  `requester_id`        BIGINT          NOT NULL COMMENT '请购人ID',
  `approved_by`         BIGINT          DEFAULT NULL COMMENT '审批人ID（四眼原则：不得等于请购人）',
  `approved_at`         DATETIME(3)     DEFAULT NULL COMMENT '审批时间',
  `purpose`             VARCHAR(512)    DEFAULT NULL COMMENT '采购用途/申请说明',
  `asset_flag`          TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否资产类（资产类必须指定收货人与地址）',
  `delivery_address`    VARCHAR(512)    DEFAULT NULL COMMENT '收货地址',
  `asset_receiver_id`   BIGINT          DEFAULT NULL COMMENT '资产管理员/收货人（资产类必填）',
  `original_pr_no`      VARCHAR(64)     DEFAULT NULL COMMENT '补提关联的原请购单号',
  `acceptance_criteria` VARCHAR(512)    DEFAULT NULL COMMENT '验收标准（收货核对依据）',
  `buyer_id`            BIGINT          DEFAULT NULL COMMENT '采购员（需求池分配/转移责任人）',
  `category_id`         VARCHAR(64)     DEFAULT NULL COMMENT '采购类别（需求池分类维度）',
  `status`              VARCHAR(32)     NOT NULL COMMENT '状态：DRAFT/SUBMITTED/APPROVED/CONVERTED/CANCELLED',
  `total_amount`        DECIMAL(19,4)   NOT NULL COMMENT '请购总额（分位与行合计一致）',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `budget_ref`          VARCHAR(128)    DEFAULT NULL COMMENT '预算引用（占位，L19 待决，不做真实占用）',
  `requisition_type`    VARCHAR(16)     NOT NULL DEFAULT 'STANDARD' COMMENT '请购类型：STANDARD/PROJECT/MANUAL',
  `project_ref`         VARCHAR(128)    DEFAULT NULL COMMENT '项目编号（PROJECT类型必填，受项目预算约束）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_requisition_no` (`tenant_id`,`pr_no`),
  KEY `idx_proc_requisition_org_status` (`tenant_id`,`org_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='请购单主表（采购交易 PR+PO 切片）';

DROP TABLE IF EXISTS `t_proc_po`;
CREATE TABLE `t_proc_po` (
  `id`                  BIGINT          NOT NULL COMMENT '采购订单主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `po_no`               VARCHAR(64)     NOT NULL COMMENT '订单号 PO-{yyyy}-{6位}',
  `pr_no`               VARCHAR(64)     DEFAULT NULL COMMENT '来源请购单号（直接建单为 NULL）',
  `contract_no`         VARCHAR(64)     DEFAULT NULL COMMENT '履行合同号（合同下单必填；直接建单为 NULL）',
  `source_type`         VARCHAR(32)     NOT NULL DEFAULT 'DIRECT' COMMENT '来源：PR_CONVERT/CONTRACT/DIRECT',
  `org_id`              BIGINT          NOT NULL COMMENT '采购组织ID',
  `vendor_party_id`     VARCHAR(64)     NOT NULL COMMENT '供应商 partyId（经 VendorQueryPort 校验）',
  `legal_entity_id`     BIGINT          NOT NULL COMMENT '采购方法人实体ID（跨法人隔离比对）',
  `status`              VARCHAR(32)     NOT NULL COMMENT '状态：DRAFT/SUBMITTED/APPROVED/SENT/CANCELLED/ACKNOWLEDGED/PARTIAL_RECEIVED/FULLY_RECEIVED/CLOSED',
  `po_amount`           DECIMAL(19,4)   NOT NULL COMMENT '订单总额 = Σ line_amount（强一致不变量）',
  `original_amount`     DECIMAL(19,4)   NOT NULL DEFAULT 0 COMMENT '原始订单金额（改单只能低于此值）',
  `received_amount`     DECIMAL(19,4)   NOT NULL DEFAULT 0 COMMENT '累计收货金额（收货-退货，履约回写）',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `tax_amount`          DECIMAL(19,4)   NOT NULL DEFAULT 0 COMMENT '税额合计',
  `fx_rate`             DECIMAL(19,8)   DEFAULT NULL COMMENT '汇率（下达时冻结；本币为 NULL）',
  `fx_as_of`            DATETIME(3)     DEFAULT NULL COMMENT '汇率取数时点 UTC',
  `fx_source`           VARCHAR(64)     DEFAULT NULL COMMENT '汇率来源（本期占位）',
  `tax_code_version`    VARCHAR(64)     DEFAULT NULL COMMENT '税码版本（快照哈希输入）',
  `budget_ref`          VARCHAR(128)    DEFAULT NULL COMMENT '预算引用（占位，L19 待决）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本（快照 po_version 取此值）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_po_no` (`tenant_id`,`po_no`),
  KEY `idx_proc_po_vendor_status` (`tenant_id`,`vendor_party_id`,`status`),
  KEY `idx_proc_po_org_status` (`tenant_id`,`org_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='采购订单主表（主表仅按单号唯一，不带 po_version）';

DROP TABLE IF EXISTS `t_proc_po_line`;
CREATE TABLE `t_proc_po_line` (
  `id`                  BIGINT          NOT NULL COMMENT '订单行主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `po_id`               BIGINT          NOT NULL COMMENT '订单主表ID',
  `line_no`             INT             NOT NULL COMMENT '行号（单内唯一，从 1 起）',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `item_name`           VARCHAR(256)    DEFAULT NULL COMMENT '物料名称（冗余展示，非 PII）',
  `quantity`            DECIMAL(19,6)   NOT NULL COMMENT '数量',
  `unit`                VARCHAR(16)     DEFAULT NULL COMMENT '计量单位',
  `net_price`           DECIMAL(19,4)   NOT NULL COMMENT '净价（本期直接取订单行输入，不经条件引擎）',
  `tax_rate`            DECIMAL(19,6)   NOT NULL DEFAULT 0 COMMENT '税率',
  `line_amount`         DECIMAL(19,4)   NOT NULL COMMENT '行金额 = round(net_price × quantity × (1 + tax_rate), 4)，逐行舍入',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_po_line` (`tenant_id`,`po_id`,`line_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='采购订单行（逐行快照，先舍入再汇总）';

DROP TABLE IF EXISTS `t_proc_price_snapshot`;
CREATE TABLE `t_proc_price_snapshot` (
  `id`                  BIGINT          NOT NULL COMMENT '快照主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `po_no`               VARCHAR(64)     NOT NULL COMMENT '订单号',
  `po_version`          INT             NOT NULL COMMENT '下达时 t_proc_po.version 的值（非独立业务修订列）',
  `lines_json`          TEXT            NOT NULL COMMENT '逐行净价结果 JSON（itemId/qty/netPrice/lineAmount）',
  `tax_amount`          DECIMAL(19,4)   NOT NULL COMMENT '税额合计',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `fx_rate`             DECIMAL(19,8)   DEFAULT NULL COMMENT '汇率',
  `fx_as_of`            DATETIME(3)     DEFAULT NULL COMMENT '汇率取数时点 UTC',
  `fx_source`           VARCHAR(64)     DEFAULT NULL COMMENT '汇率来源',
  `rounding_mode`       VARCHAR(32)     NOT NULL DEFAULT 'HALF_UP' COMMENT '舍入口径',
  `tax_code_version`    VARCHAR(64)     DEFAULT NULL COMMENT '税码版本',
  `computed_hash`       VARCHAR(64)     NOT NULL COMMENT 'SHA-256 规范化哈希（可复现断言）',
  `computed_at`         DATETIME(3)     NOT NULL COMMENT '计算时点 UTC',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_price_snapshot` (`tenant_id`,`po_no`,`po_version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='价格快照（只追加不可变，无 update/delete 入口）';

-- ── 采购履约（procurement-fulfillment-collaboration-slice，2026-11-17 首次引入；LLD 05 卷 §4） ──
DROP TABLE IF EXISTS `t_proc_po_ack`;
CREATE TABLE `t_proc_po_ack` (
  `id`                  BIGINT          NOT NULL COMMENT 'PO确认主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `po_no`               VARCHAR(64)     NOT NULL COMMENT '订单号',
  `po_version`          INT             NOT NULL COMMENT '确认时 PO 版本（幂等键）',
  `vendor_party_id`     VARCHAR(64)     NOT NULL COMMENT '确认供应商 partyId（身份绑定）',
  `ack_type`            VARCHAR(16)     NOT NULL COMMENT 'FULL/PARTIAL/REJECT',
  `ack_lines_json`      TEXT            DEFAULT NULL COMMENT '行级确认结果 JSON',
  `ack_at`              DATETIME(3)     NOT NULL COMMENT '确认时点 UTC',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_po_ack` (`tenant_id`,`po_no`,`po_version`,`vendor_party_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='PO行级确认（855类比；po_no+po_version+vendor 幂等）';

DROP TABLE IF EXISTS `t_proc_asn`;
CREATE TABLE `t_proc_asn` (
  `id`                  BIGINT          NOT NULL COMMENT 'ASN主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `asn_no`              VARCHAR(64)     NOT NULL COMMENT '发货通知号（业务唯一键）',
  `po_no`               VARCHAR(64)     NOT NULL COMMENT '订单号（引用已确认PO）',
  `vendor_party_id`     VARCHAR(64)     NOT NULL COMMENT '供应商 partyId',
  `ship_date`           DATE            DEFAULT NULL COMMENT '发货日期',
  `carrier`             VARCHAR(64)     DEFAULT NULL COMMENT '承运商',
  `tracking_no`         VARCHAR(128)    DEFAULT NULL COMMENT '物流追踪号',
  `sscc_json`           TEXT            DEFAULT NULL COMMENT 'SSCC-18 包装标识 JSON',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'CREATED/TRANSMITTED/RECEIVING_MATCHED/RECONCILED/CANCELLED',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_asn` (`tenant_id`,`asn_no`),
  KEY `idx_proc_asn_po` (`tenant_id`,`po_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='发货通知（856类比；asn_no 唯一，按 po_no 保序）';

DROP TABLE IF EXISTS `t_proc_asn_line`;
CREATE TABLE `t_proc_asn_line` (
  `id`                  BIGINT          NOT NULL COMMENT 'ASN行主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `asn_id`              BIGINT          NOT NULL COMMENT 'ASN主键',
  `line_no`             INT             NOT NULL COMMENT '行号（单内唯一，从 1 起）',
  `po_line_no`          INT             NOT NULL COMMENT '引用 PO 行号',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `qty`                 DECIMAL(19,6)   NOT NULL COMMENT '发货数量',
  `uom`                 VARCHAR(16)     DEFAULT NULL COMMENT '计量单位',
  `pack_ref`            VARCHAR(64)     DEFAULT NULL COMMENT '包装层级引用（SSCC）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_asn_line` (`tenant_id`,`asn_id`,`line_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='发货通知行（随 ASN 根，数量 DECIMAL(19,6)）';

DROP TABLE IF EXISTS `t_proc_invoice_submission`;
CREATE TABLE `t_proc_invoice_submission` (
  `id`                  BIGINT          NOT NULL COMMENT '发票提交主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `invoice_no`          VARCHAR(64)     NOT NULL COMMENT '发票号',
  `vendor_party_id`     VARCHAR(64)     NOT NULL COMMENT '供应商 partyId（去重键组成）',
  `po_no`               VARCHAR(64)     DEFAULT NULL COMMENT '引用订单号',
  `invoice_type`        VARCHAR(32)     NOT NULL DEFAULT 'POST_PAYMENT' COMMENT '开票类型：POST_PAYMENT/MILESTONE/SETTLEMENT',
  `milestone_ref`       VARCHAR(128)    DEFAULT NULL COMMENT '里程碑编号（MILESTONE 必填）',
  `settlement_period`   VARCHAR(16)     DEFAULT NULL COMMENT '结算周期 yyyy-MM（SETTLEMENT 必填）',
  `amount`              DECIMAL(19,4)   NOT NULL COMMENT '发票金额（TDS）',
  `tax`                 DECIMAL(19,4)   NOT NULL DEFAULT 0 COMMENT '税额',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `lines_json`          TEXT            DEFAULT NULL COMMENT '行项目 JSON（逐行金额，TDS=ΣIT1±SAC）',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'DRAFT/SUBMITTED/MATCH_PENDING/MATCHED/BLOCKED/REJECTED',
  `submitted_at`        DATETIME(3)     DEFAULT NULL COMMENT '提交时点 UTC',
  `finance_event_id`    VARCHAR(64)     DEFAULT NULL COMMENT 'Finance 匹配回写事件ID（只回写标识，非空即已回写）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_invoice_dedup` (`tenant_id`,`invoice_no`,`vendor_party_id`),
  KEY `idx_proc_invoice_po_status` (`tenant_id`,`po_no`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='供应商自助开票（810类比；只提交不裁决，金额 DECIMAL(19,4)）';

DROP TABLE IF EXISTS `t_proc_ir_exception`;
CREATE TABLE `t_proc_ir_exception` (
  `id`                  BIGINT          NOT NULL COMMENT '发票例外主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `exception_no`        VARCHAR(64)     NOT NULL COMMENT '例外单号（业务唯一键）',
  `invoice_no`          VARCHAR(64)     NOT NULL COMMENT '关联发票号',
  `exception_code`      VARCHAR(64)     NOT NULL COMMENT '例外码（同发票内幂等键）',
  `match_status`        VARCHAR(32)     DEFAULT NULL COMMENT 'Finance 回传匹配状态 MATCHED/EXCEPTION/REVIEW',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'OPEN/SUPPLEMENTED/UNDER_REVIEW/RESOLVED/REJECTED',
  `supplement_ref`      VARCHAR(256)    DEFAULT NULL COMMENT '补料引用（不放行）',
  `finance_event_id`    VARCHAR(64)     DEFAULT NULL COMMENT 'Finance 回写事件ID（RESOLVED 唯一来源）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_ir_exception_no` (`tenant_id`,`exception_no`),
  UNIQUE KEY `uk_proc_ir_exception_dedup` (`tenant_id`,`invoice_no`,`exception_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='发票例外台账（状态只由 Finance 事件回写，采购域无放行入口）';

-- P2P 全链路补齐（PR 行 / 合同履行 / 收货退货 / 付款请求）
DROP TABLE IF EXISTS `t_proc_requisition_line`;
CREATE TABLE `t_proc_requisition_line` (
  `id`                  BIGINT          NOT NULL COMMENT '请购行主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `requisition_id`      BIGINT          NOT NULL COMMENT '请购单主键',
  `line_no`             INT             NOT NULL COMMENT '行号（单内唯一）',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `item_name`           VARCHAR(256)    DEFAULT NULL COMMENT '物料名称',
  `category_id`         VARCHAR(64)     DEFAULT NULL COMMENT '采购品类ID（品类归集/寻源分组/跨品类认证）',
  `vendor_party_id`     VARCHAR(64)     DEFAULT NULL COMMENT '行级供应商（目录来源，自动下单判定）',
  `quantity`            DECIMAL(19,6)   NOT NULL COMMENT '数量',
  `converted_qty`       DECIMAL(19,6)   NOT NULL DEFAULT 0 COMMENT '已转单数量（部分转单累加）',
  `unit`                VARCHAR(16)     DEFAULT NULL COMMENT '计量单位',
  `net_price`           DECIMAL(19,4)   NOT NULL COMMENT '净价',
  `tax_rate`            DECIMAL(19,6)   NOT NULL DEFAULT 0 COMMENT '税率',
  `line_amount`         DECIMAL(19,4)   NOT NULL COMMENT '行金额 = round(net_price × quantity × (1 + tax_rate), 4)',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_requisition_line` (`tenant_id`,`requisition_id`,`line_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='请购行（PR 金额与数量来源）';

DROP TABLE IF EXISTS `t_proc_contract`;
CREATE TABLE `t_proc_contract` (
  `id`                  BIGINT          NOT NULL COMMENT '合同主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `contract_no`         VARCHAR(64)     NOT NULL COMMENT '合同号 CT-{yyyy}-{6位}',
  `contract_type`       VARCHAR(32)     NOT NULL COMMENT 'FRAMEWORK/SINGLE_PROJECT',
  `vendor_party_id`     VARCHAR(64)     NOT NULL COMMENT '供应商 partyId',
  `legal_entity_id`     BIGINT          DEFAULT NULL COMMENT '采购方法人实体ID',
  `org_id`              BIGINT          NOT NULL COMMENT '采购组织ID',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `total_amount`        DECIMAL(19,4)   NOT NULL COMMENT '合同总额',
  `consumed_amount`     DECIMAL(19,4)   NOT NULL DEFAULT 0 COMMENT '已承诺金额（PO 占用，取消释放）',
  `valid_from`          DATETIME(3)     DEFAULT NULL COMMENT '合同生效起',
  `valid_to`            DATETIME(3)     DEFAULT NULL COMMENT '合同生效止',
  `source_no`           VARCHAR(64)     DEFAULT NULL COMMENT '来源单号（寻源项目/RFx/中标记录）',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'DRAFT/ACTIVE/CLOSED',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本（额度占用 CAS）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_contract_no` (`tenant_id`,`contract_no`),
  KEY `idx_proc_contract_vendor_status` (`tenant_id`,`vendor_party_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='合同履行（价格来源与额度控制）';

DROP TABLE IF EXISTS `t_proc_contract_price_item`;
CREATE TABLE `t_proc_contract_price_item` (
  `id`                  BIGINT          NOT NULL COMMENT '价格条目主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `contract_id`         BIGINT          NOT NULL COMMENT '合同主键',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `item_name`           VARCHAR(256)    DEFAULT NULL COMMENT '物料名称',
  `unit`                VARCHAR(16)     DEFAULT NULL COMMENT '计量单位',
  `unit_price`          DECIMAL(19,4)   NOT NULL COMMENT '合同单价',
  `tax_rate`            DECIMAL(19,6)   NOT NULL DEFAULT 0 COMMENT '税率',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `valid_from`          DATETIME(3)     DEFAULT NULL COMMENT '价格生效起',
  `valid_to`            DATETIME(3)     DEFAULT NULL COMMENT '价格生效止',
  `min_qty`             DECIMAL(19,6)   DEFAULT NULL COMMENT '最小起订量',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  KEY `idx_proc_contract_item` (`tenant_id`,`contract_id`,`item_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='合同价格清单（多版本、带有效期）';

DROP TABLE IF EXISTS `t_proc_goods_receipt`;
CREATE TABLE `t_proc_goods_receipt` (
  `id`                  BIGINT          NOT NULL COMMENT '收货单主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `receipt_no`          VARCHAR(64)     NOT NULL COMMENT '收货单号（租户内唯一，幂等键）',
  `po_no`               VARCHAR(64)     NOT NULL COMMENT '订单号',
  `received_by`         VARCHAR(64)     NOT NULL COMMENT '收货人（需求方/资产管理员）',
  `receipt_date`        DATETIME(3)     DEFAULT NULL COMMENT '收货日期',
  `total_amount`        DECIMAL(19,4)   NOT NULL DEFAULT 0 COMMENT '本次收货金额（含税）',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'CONFIRMED',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_goods_receipt_no` (`tenant_id`,`receipt_no`),
  KEY `idx_proc_goods_receipt_po` (`tenant_id`,`po_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='收货确认单（GR）';

DROP TABLE IF EXISTS `t_proc_goods_receipt_line`;
CREATE TABLE `t_proc_goods_receipt_line` (
  `id`                  BIGINT          NOT NULL COMMENT '收货行主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `receipt_id`          BIGINT          NOT NULL COMMENT '收货单主键',
  `line_no`             INT             NOT NULL COMMENT '行号',
  `po_line_no`          INT             NOT NULL COMMENT 'PO 行号',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `qty`                 DECIMAL(19,6)   NOT NULL COMMENT '收货数量',
  `amount`              DECIMAL(19,4)   NOT NULL COMMENT '收货金额（含税）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_goods_receipt_line` (`tenant_id`,`receipt_id`,`line_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='收货行（数量 DECIMAL(19,6)）';

DROP TABLE IF EXISTS `t_proc_goods_return`;
CREATE TABLE `t_proc_goods_return` (
  `id`                  BIGINT          NOT NULL COMMENT '退货主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `return_no`           VARCHAR(64)     NOT NULL COMMENT '退货单号（租户内唯一）',
  `po_no`               VARCHAR(64)     NOT NULL COMMENT '订单号',
  `receipt_no`          VARCHAR(64)     NOT NULL COMMENT '原收货单号',
  `po_line_no`          INT             NOT NULL COMMENT 'PO 行号',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `qty`                 DECIMAL(19,6)   NOT NULL COMMENT '退货数量',
  `amount`              DECIMAL(19,4)   NOT NULL COMMENT '退货金额（含税）',
  `reason`              VARCHAR(512)    DEFAULT NULL COMMENT '退货原因',
  `returned_by`         VARCHAR(64)     NOT NULL COMMENT '退货发起人（收货人）',
  `returned_at`         DATETIME(3)     DEFAULT NULL COMMENT '退货时间',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'CONFIRMED',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_goods_return_no` (`tenant_id`,`return_no`),
  KEY `idx_proc_goods_return_po` (`tenant_id`,`po_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='退接收（由收货人发起）';

DROP TABLE IF EXISTS `t_proc_payment_request`;
CREATE TABLE `t_proc_payment_request` (
  `id`                  BIGINT          NOT NULL COMMENT '付款请求主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `request_no`          VARCHAR(64)     NOT NULL COMMENT '付款请求号',
  `invoice_no`          VARCHAR(64)     NOT NULL COMMENT '发票号（一票一请求）',
  `po_no`               VARCHAR(64)     DEFAULT NULL COMMENT '订单号',
  `amount`              DECIMAL(19,4)   NOT NULL COMMENT '请求付款金额',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'REQUESTED/PAID',
  `finance_event_id`    VARCHAR(64)     DEFAULT NULL COMMENT 'Finance 付款回传事件ID',
  `requested_at`        DATETIME(3)     DEFAULT NULL COMMENT '请求时点',
  `paid_at`             DATETIME(3)     DEFAULT NULL COMMENT '付款完成时点',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_payment_request_no` (`tenant_id`,`request_no`),
  UNIQUE KEY `uk_proc_payment_request_invoice` (`tenant_id`,`invoice_no`),
  KEY `idx_proc_payment_request_po` (`tenant_id`,`po_no`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='付款请求（采购域只发请求，不裁决付款）';


-- ============================================================
-- 采购业务模块骨架（procuraAI 批次4）：寻源 / 准入 / 风险绩效 6 张核心表
-- 业务列真源：detailed-design/02-寻源与准入模块详细设计.md §4、
--             detailed-design/03-合同风险绩效与AI模块详细设计.md §4
-- init-only（与既有 9 张 t_proc_* 表一致，不建增量迁移脚本）；
-- 必备列（id/tenant_id/created_by/updated_by/created_at/updated_at/deleted/version）齐全。
-- 合规：证照号/背调结论为 PII，只存脱敏与引用，AI 入参不传原文（监管 §24）。
-- ============================================================

DROP TABLE IF EXISTS `t_proc_sourcing_project`;
CREATE TABLE `t_proc_sourcing_project` (
  `id`                  BIGINT          NOT NULL COMMENT '寻源项目主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `project_no`          VARCHAR(64)     NOT NULL COMMENT '项目编号（业务唯一键）',
  `pr_no`               VARCHAR(64)     DEFAULT NULL COMMENT '来源请购单号（PR→寻源可追溯键；独立寻源为 NULL）',
  `category_id`         VARCHAR(64)     NOT NULL COMMENT '品类ID',
  `budget_amount`       DECIMAL(19,4)   NOT NULL COMMENT '预算金额（TDS）',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `strategy`            VARCHAR(32)     NOT NULL COMMENT '寻源策略 SINGLE/COMPETITIVE/AUCTION',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'DRAFT/PUBLISHED/BIDDING_CLOSED/AWARDED/CLOSED/CANCELLED',
  `owner_id`            VARCHAR(64)     DEFAULT NULL COMMENT '项目负责人',
  `window_start`        DATETIME(3)     DEFAULT NULL COMMENT '寻源窗口起 UTC',
  `window_end`          DATETIME(3)     DEFAULT NULL COMMENT '寻源窗口止 UTC（截止后禁止收标）',
  `comparison_approved_by` VARCHAR(64) DEFAULT NULL COMMENT '比价审批人（过程留痕）',
  `comparison_approved_at` DATETIME(3) DEFAULT NULL COMMENT '比价审批时间 UTC',
  `cancel_reason`       VARCHAR(512)    DEFAULT NULL COMMENT '作废原因（撤回/作废回需求池）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本（PUBLISHED 后关键字段冻结 CAS）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_sourcing_project_no` (`tenant_id`,`project_no`),
  KEY `idx_proc_sourcing_project_cat_status` (`tenant_id`,`category_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='寻源项目头（关键字段 PUBLISHED 后冻结，@Version CAS）';

DROP TABLE IF EXISTS `t_proc_rfx`;
CREATE TABLE `t_proc_rfx` (
  `id`                  BIGINT          NOT NULL COMMENT 'RFx 主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `project_id`          BIGINT          NOT NULL COMMENT '所属寻源项目ID',
  `rfx_no`              VARCHAR(64)     NOT NULL COMMENT 'RFx 编号（业务唯一键）',
  `rfx_type`            VARCHAR(16)     NOT NULL COMMENT 'RFI/RFP/RFQ',
  `publish_at`          DATETIME(3)     DEFAULT NULL COMMENT '发布时间 UTC',
  `due_at`              DATETIME(3)     NOT NULL COMMENT '截止时间 UTC（到期后写报 31201）',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'DRAFT/PUBLISHED/CLOSED/CANCELLED',
  `sealed`              TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '密封标志：开标前报价不可读（含管理员）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_rfx_no` (`tenant_id`,`rfx_no`),
  KEY `idx_proc_rfx_project_due` (`tenant_id`,`project_id`,`due_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='RFx 头（截止时间单调；密封报价不在本表，投标切片后续落库）';

DROP TABLE IF EXISTS `t_proc_qualification`;
CREATE TABLE `t_proc_qualification` (
  `id`                  BIGINT          NOT NULL COMMENT '证照主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `supplier_id`         VARCHAR(64)     NOT NULL COMMENT '供应商 partyId',
  `cert_type`           VARCHAR(64)     NOT NULL COMMENT '证照类型',
  `cert_no`             VARCHAR(256)    NOT NULL COMMENT '证照号（加密/脱敏存储，PII 禁入 AI 入参）',
  `issued_at`           DATETIME(3)     DEFAULT NULL COMMENT '发证日 UTC',
  `expires_at`          DATETIME(3)     DEFAULT NULL COMMENT '到期日 UTC（到期巡检；EXPIRED 不得作准入依据）',
  `verify_status`       VARCHAR(32)     NOT NULL COMMENT 'PENDING/VERIFIED/REJECTED/EXPIRED',
  `attachment_ref`      VARCHAR(256)    DEFAULT NULL COMMENT '附件引用（不放行原文）',
  `ocr_result_json`     TEXT            DEFAULT NULL COMMENT 'OCR 结构化结果（须人工复核才生效）',
  `reviewed_by`         VARCHAR(64)     DEFAULT NULL COMMENT '人工复核人（具名，OCR 不得自证）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_qualification_dedup` (`tenant_id`,`supplier_id`,`cert_type`,`cert_no`),
  KEY `idx_proc_qualification_expires` (`tenant_id`,`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='供应商证照（到期巡检；OCR 结论须人工复核才生效）';

DROP TABLE IF EXISTS `t_proc_onboarding`;
CREATE TABLE `t_proc_onboarding` (
  `id`                  BIGINT          NOT NULL COMMENT '准入单主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `supplier_id`         VARCHAR(64)     NOT NULL COMMENT '供应商 partyId',
  `onboarding_no`       VARCHAR(64)     NOT NULL COMMENT '准入单号（业务唯一键）',
  `background_ref`      VARCHAR(256)    DEFAULT NULL COMMENT '背调报告引用（只存引用与哈希，不回传 PII 原文）',
  `score`               DECIMAL(9,4)    DEFAULT NULL COMMENT '准入评分（AI 仅建议，终决必须人工）',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'DRAFT/IN_REVIEW/APPROVED/REJECTED',
  `workflow_instance_id` VARCHAR(64)    DEFAULT NULL COMMENT 'WF 流程实例ID（状态由 WF 回写）',
  `approved_by`         VARCHAR(64)     DEFAULT NULL COMMENT '人工终决人（具名；AI 不得置 APPROVED）',
  `in_review_key`       VARCHAR(64)     GENERATED ALWAYS AS (IF(`status` = 'IN_REVIEW', `supplier_id`, NULL)) STORED COMMENT 'IN_REVIEW 条件唯一键（生成列实现部分唯一，防并发重复准入）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_onboarding_no` (`tenant_id`,`onboarding_no`),
  UNIQUE KEY `uk_proc_onboarding_in_review` (`tenant_id`,`in_review_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='供应商准入单（一个供应商同时仅一个 IN_REVIEW；APPROVED 必须人工终决）';

DROP TABLE IF EXISTS `t_proc_permission_exam`;
CREATE TABLE `t_proc_permission_exam` (
  `id`                  BIGINT          NOT NULL COMMENT '考试主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `exam_no`             VARCHAR(64)     NOT NULL COMMENT '考试编号（业务唯一键）',
  `role_key`            VARCHAR(64)     NOT NULL COMMENT '适用角色：buyer/finance/legal/demand',
  `category_id`         VARCHAR(64)     DEFAULT NULL COMMENT '适用品类（空表示角色通用考试）',
  `title`               VARCHAR(256)    NOT NULL COMMENT '考试标题',
  `questions_json`      MEDIUMTEXT      NOT NULL COMMENT '题目 JSON：[{question,options:[],correctIndex}]',
  `pass_score`          INT             NOT NULL DEFAULT 60 COMMENT '及格分（0-100）',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'DRAFT/PUBLISHED/ARCHIVED',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_permission_exam_no` (`tenant_id`,`exam_no`),
  KEY `idx_proc_permission_exam_role` (`tenant_id`,`role_key`,`category_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='角色权限考试（承担某角色/品类前必须通过）';

DROP TABLE IF EXISTS `t_proc_exam_attempt`;
CREATE TABLE `t_proc_exam_attempt` (
  `id`                  BIGINT          NOT NULL COMMENT '答题记录主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `attempt_no`          VARCHAR(64)     NOT NULL COMMENT '答题流水号（业务唯一键）',
  `exam_no`             VARCHAR(64)     NOT NULL COMMENT '考试编号',
  `user_id`             BIGINT          NOT NULL COMMENT '答题人ID',
  `answers_json`        TEXT            NOT NULL COMMENT '答题 JSON：[selectedIndex,...]，长度与题目数一致',
  `score`               INT             NOT NULL DEFAULT 0 COMMENT '得分（0-100，自动阅卷）',
  `passed`              TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否及格',
  `attempted_at`        DATETIME(3)     NOT NULL COMMENT '答题时间 UTC',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_exam_attempt_no` (`tenant_id`,`attempt_no`),
  KEY `idx_proc_exam_attempt_user` (`tenant_id`,`user_id`,`exam_no`),
  KEY `idx_proc_exam_attempt_exam` (`tenant_id`,`exam_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='考试答题记录（自动阅卷，及格即获得该角色/品类资格）';

DROP TABLE IF EXISTS `t_proc_supplier_category_cert`;
CREATE TABLE `t_proc_supplier_category_cert` (
  `id`                  BIGINT          NOT NULL COMMENT '供应商品类认证主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `supplier_id`         VARCHAR(64)     NOT NULL COMMENT '供应商 partyId',
  `category_id`         VARCHAR(64)     NOT NULL COMMENT '供货品类ID',
  `cert_no`             VARCHAR(128)    DEFAULT NULL COMMENT '认证编号/资质证明号',
  `issued_at`           DATETIME(3)     DEFAULT NULL COMMENT '发证日 UTC',
  `expires_at`          DATETIME(3)     DEFAULT NULL COMMENT '到期日 UTC（过期不得供货）',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'ACTIVE/EXPIRED',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_supplier_category_cert` (`tenant_id`,`supplier_id`,`category_id`),
  KEY `idx_proc_supplier_category_cert_cat` (`tenant_id`,`category_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='供应商跨品类供货认证（寻源/下单准入校验依据）';

DROP TABLE IF EXISTS `t_proc_evaluation_reminder`;
CREATE TABLE `t_proc_evaluation_reminder` (
  `id`                  BIGINT          NOT NULL COMMENT '催评记录主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `reminder_no`         VARCHAR(128)    NOT NULL COMMENT '催评流水号（业务唯一键）',
  `rfx_no`              VARCHAR(64)     NOT NULL COMMENT 'RFx 编号',
  `pending_count`       INT             NOT NULL COMMENT '催评时待技术评审的报价数量（0 表示无待评）',
  `reminded_by`         VARCHAR(128)    NOT NULL COMMENT '催评人（登录态操作人）',
  `reminded_at`         DATETIME(3)     NOT NULL COMMENT '催评时间 UTC',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_evaluation_reminder_no` (`tenant_id`,`reminder_no`),
  KEY `idx_proc_evaluation_reminder_rfx` (`tenant_id`,`rfx_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='寻源催评留痕（催评人/时间/待评数量，供过程审计）';

DROP TABLE IF EXISTS `t_proc_risk_alert`;
CREATE TABLE `t_proc_risk_alert` (
  `id`                  BIGINT          NOT NULL COMMENT '风险预警主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `supplier_id`         VARCHAR(64)     NOT NULL COMMENT '供应商 partyId',
  `source`              VARCHAR(64)     NOT NULL COMMENT '预警来源（外部征信/履约/合规/AI 建议）',
  `source_ref`          VARCHAR(128)    NOT NULL COMMENT '来源事件引用（与 source 组成幂等键）',
  `severity`            VARCHAR(32)     NOT NULL COMMENT 'HIGH/MEDIUM/LOW/UNKNOWN（UNKNOWN fail-closed 转人工）',
  `alert_type`          VARCHAR(64)     NOT NULL COMMENT '预警类型',
  `status`              VARCHAR(32)     NOT NULL COMMENT 'OPEN/ACKNOWLEDGED/RESOLVED/DISMISSED',
  `evidence_ref`        VARCHAR(256)    DEFAULT NULL COMMENT '证据引用（不回传 PII 原文）',
  `detected_at`         DATETIME(3)     DEFAULT NULL COMMENT '检出时点 UTC',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_risk_alert_dedup` (`tenant_id`,`supplier_id`,`source`,`source_ref`),
  KEY `idx_proc_risk_alert_status` (`tenant_id`,`status`,`detected_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='风险预警台账（来源幂等；AI 仅辅助登记，不自动裁决供应商）';

DROP TABLE IF EXISTS `t_proc_performance_score`;
CREATE TABLE `t_proc_performance_score` (
  `id`                  BIGINT          NOT NULL COMMENT '绩效评分主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `supplier_id`         VARCHAR(64)     NOT NULL COMMENT '供应商 partyId',
  `period`              VARCHAR(32)     NOT NULL COMMENT '评分周期 YYYY-MM 或 YYYY-Qn',
  `delivery_score`      DECIMAL(9,4)    DEFAULT NULL COMMENT '交付得分',
  `quality_score`       DECIMAL(9,4)    DEFAULT NULL COMMENT '质量得分',
  `cost_score`          DECIMAL(9,4)    DEFAULT NULL COMMENT '成本得分',
  `compliance_score`    DECIMAL(9,4)    DEFAULT NULL COMMENT '合规得分',
  `total_score`         DECIMAL(9,4)    DEFAULT NULL COMMENT '综合得分（权重规则由 owner 冻结，当前不自动授信）',
  `evidence_ref`        VARCHAR(256)    DEFAULT NULL COMMENT '证据引用（可复核）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本（只追加修正版本）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_performance_score_dedup` (`tenant_id`,`supplier_id`,`period`),
  KEY `idx_proc_performance_score_period` (`tenant_id`,`period`,`total_score`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='供应商绩效评分（只读投影；权重与自动授信属 owner 红线，未开放）';


-- 理算责任因子矩阵（版本化，按 row_key/col_key 合并保留已填值；迁移 0135 同批）
CREATE TABLE IF NOT EXISTS t_claim_factor_matrix (
  id              BIGINT        NOT NULL COMMENT '主键(分布式ID)',
  tenant_id       BIGINT        NOT NULL COMMENT '租户ID',
  liability_id    BIGINT        NOT NULL COMMENT '责任ID(t_adj_liability.id)',
  liability_uuid  VARCHAR(64)   NOT NULL COMMENT '责任UUID(各版本共享)',
  dimension_set   VARCHAR(64)   NOT NULL COMMENT '因子有序组合码(HOSPITAL_LEVEL|MEDICAL_INSURANCE)',
  row_key         VARCHAR(255)  NOT NULL COMMENT '行键(HOSPITAL_LEVEL=一级;MEDICAL_INSURANCE=社保)',
  col_key         VARCHAR(64)   NOT NULL DEFAULT 'DEFAULT' COMMENT '列值(单列矩阵=DEFAULT)',
  cell_value      DECIMAL(12,4) NOT NULL COMMENT '格值(赔付比例/免赔/限额)',
  version         INT           NOT NULL DEFAULT 1 COMMENT '矩阵版本号(已发布不可改)',
  status          VARCHAR(16)   NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/PUBLISHED',
  created_by      BIGINT        DEFAULT NULL COMMENT '创建人ID',
  created_at      DATETIME(3)   NOT NULL COMMENT '创建时间',
  updated_by      BIGINT        DEFAULT NULL COMMENT '更新人ID',
  updated_at      DATETIME(3)   NOT NULL COMMENT '更新时间',
  deleted         TINYINT       NOT NULL DEFAULT 0 COMMENT 'SDK软删标记',
  PRIMARY KEY (id),
  UNIQUE KEY uk_factor_matrix_cell (tenant_id, liability_id, dimension_set, row_key, col_key, version),
  KEY idx_factor_matrix_lookup (tenant_id, liability_uuid, dimension_set, version)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '理算责任因子矩阵(版本化,按row_key/col_key合并保留已填值)';
-- ============================================================
-- procuraAI 生产强化（contract / ai-governance 域持久化，6 张 init-only 表）
-- 与既有 15 张 t_proc_* 同口径：审计八列 + tenant_id + deleted + version 齐全；
-- 全部唯一键以 tenant_id 打头；无增量迁移脚本。
-- 合规：模型 output 原文、合同正文、身份证/银行账号禁止落库；复杂事实用 JSON 摘要或 hash 表达。
-- ============================================================

DROP TABLE IF EXISTS `t_proc_contract_review`;
CREATE TABLE `t_proc_contract_review` (
  `id`                  BIGINT          NOT NULL COMMENT '审查主键（Snowflake）',
  `tenant_id`           VARCHAR(64)     NOT NULL COMMENT '租户ID（登录态注入，禁自报）',
  `review_id`           VARCHAR(64)     NOT NULL COMMENT '审查业务ID（跨租户唯一）',
  `contract_no`         VARCHAR(64)     NOT NULL COMMENT '合同编号（非正文）',
  `idempotency_key`     VARCHAR(128)    NOT NULL COMMENT '投递幂等键；重复投递返回原 review_id',
  `status`              VARCHAR(32)     NOT NULL COMMENT '审查状态 PENDING/PARSED/FAILED/IN_REVIEW/HUMAN_REVIEW/SNAPSHOTTED',
  `ai_participation`    VARCHAR(32)     NOT NULL DEFAULT 'UNKNOWN' COMMENT 'AI 参与披露态（UNKNOWN fail-closed）',
  `risk_level`          VARCHAR(32)     NOT NULL DEFAULT 'UNKNOWN' COMMENT '终决风险等级（人工可推翻）',
  `risk_items_json`     TEXT            DEFAULT NULL COMMENT '风险项结构化摘要 JSON（basis 经 PII 扫描后落库，不存 output 原文）',
  `ai_confidence`       DOUBLE          NOT NULL DEFAULT 0 COMMENT 'AI 置信度（仅建议输入）',
  `model_version`       VARCHAR(128)    DEFAULT NULL COMMENT '模型版本快照（不构成 AI 参与证据）',
  `human_reason`        VARCHAR(512)    DEFAULT NULL COMMENT '人工路由理由（注入扫描后落库）',
  `failure_reason`      VARCHAR(512)    DEFAULT NULL COMMENT '解析失败理由（注入扫描后落库）',
  `overrides_json`      TEXT            DEFAULT NULL COMMENT '人工推翻结构化留痕 JSON',
  `snapshot_ref`        VARCHAR(256)    DEFAULT NULL COMMENT '审查快照引用（只存引用，禁合同正文）',
  `human_finalized`     TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否完成人工终决',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人（登录态）',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人（登录态）',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_contract_review_review` (`tenant_id`,`review_id`),
  UNIQUE KEY `uk_proc_contract_review_idem` (`tenant_id`,`idempotency_key`),
  KEY `idx_proc_contract_review_status` (`tenant_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='合同审查聚合（幂等双唯一键；人工闸门不可绕过；禁原文落库）';

DROP TABLE IF EXISTS `t_proc_review_trace`;
CREATE TABLE `t_proc_review_trace` (
  `id`                  BIGINT          NOT NULL COMMENT '追溯条目主键（Snowflake）',
  `tenant_id`           VARCHAR(64)     NOT NULL COMMENT '租户ID',
  `review_id`           VARCHAR(64)     NOT NULL COMMENT '审查业务ID',
  `event_type`          VARCHAR(64)     NOT NULL COMMENT '事件类型 DEGRADED/PII_REJECTED/HUMAN_OVERRIDE 等',
  `detail`              VARCHAR(512)    DEFAULT NULL COMMENT '结构化摘要（PII/注入扫描后落库）',
  `occurred_at`         DATETIME(3)     NOT NULL COMMENT '发生时间 UTC',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人（登录态）',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人（登录态）',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_review_trace` (`tenant_id`,`review_id`,`event_type`,`occurred_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='审查追溯链（只追加不改写；快照不可变）';

DROP TABLE IF EXISTS `t_proc_ai_capability`;
CREATE TABLE `t_proc_ai_capability` (
  `id`                  BIGINT          NOT NULL COMMENT '能力登记主键（Snowflake）',
  `tenant_id`           VARCHAR(64)     NOT NULL COMMENT '租户ID',
  `code`                VARCHAR(64)     NOT NULL COMMENT '能力码（业务唯一键）',
  `display_name`        VARCHAR(128)    NOT NULL COMMENT '能力显示名',
  `state`               VARCHAR(32)     NOT NULL COMMENT '能力状态 AVAILABLE/DISABLED/DEGRADED/UNKNOWN/UNDETERMINED',
  `owner_user_id`       VARCHAR(64)     NOT NULL COMMENT '具名责任人userId',
  `owner_display_name`  VARCHAR(128)    DEFAULT NULL COMMENT '责任人展示名',
  `trace_json`          TEXT            DEFAULT NULL COMMENT '状态变更追溯结构化摘要 JSON（不存模型输出）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人（登录态）',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人（登录态）',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_ai_capability_code` (`tenant_id`,`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='AI 能力登记（缺省 UNKNOWN fail-closed；状态变更留痕）';

DROP TABLE IF EXISTS `t_proc_human_decision`;
CREATE TABLE `t_proc_human_decision` (
  `id`                  BIGINT          NOT NULL COMMENT '人工终决主键（Snowflake）',
  `tenant_id`           VARCHAR(64)     NOT NULL COMMENT '租户ID',
  `decision_id`         VARCHAR(64)     NOT NULL COMMENT '终决业务ID（幂等键）',
  `capability_code`     VARCHAR(64)     NOT NULL COMMENT '能力码',
  `subject_ref`         VARCHAR(128)    NOT NULL COMMENT '主体引用（只存引用，不存 PII 原文）',
  `ai_conclusion`       VARCHAR(256)    DEFAULT NULL COMMENT 'AI 结论摘要（禁 output 原文）',
  `ai_confidence`       DOUBLE          NOT NULL DEFAULT 0 COMMENT 'AI 置信度',
  `final_conclusion`    VARCHAR(256)    NOT NULL COMMENT '人工终决结论摘要',
  `reviewer`            VARCHAR(64)     NOT NULL COMMENT '具名复核人（登录态注入）',
  `reason`              VARCHAR(512)    DEFAULT NULL COMMENT '终决理由摘要（PII 扫描后落库）',
  `review_duration_ms`  BIGINT          NOT NULL DEFAULT 0 COMMENT '复核耗时（有意义监督要件）',
  `override_accepted`   TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '推翻是否被接受',
  `evaluation_feedback` TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否触发评测增补标记',
  `decided_at`          DATETIME(3)     NOT NULL COMMENT '终决时点 UTC',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人（登录态）',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人（登录态）',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_human_decision` (`tenant_id`,`decision_id`),
  KEY `idx_proc_human_decision_subject` (`tenant_id`,`subject_ref`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='人工终决台账（AI 仅建议；终决权在人工；禁 output/PII 原文）';

DROP TABLE IF EXISTS `t_proc_global_kill_switch`;
CREATE TABLE `t_proc_global_kill_switch` (
  `id`                  BIGINT          NOT NULL COMMENT '总闸主键（Snowflake）',
  `tenant_id`           VARCHAR(64)     NOT NULL COMMENT '租户ID',
  `switch_key`          VARCHAR(32)     NOT NULL DEFAULT 'GLOBAL' COMMENT '单例键 GLOBAL',
  `mode`                VARCHAR(32)     NOT NULL COMMENT 'STANDBY/ENGAGED/DISENGAGED',
  `operator`            VARCHAR(64)     NOT NULL COMMENT '操作人（登录态注入，缺失 fail-closed）',
  `reason`              VARCHAR(512)    DEFAULT NULL COMMENT '切换理由摘要',
  `changed_at`          DATETIME(3)     NOT NULL COMMENT '切换时点 UTC',
  `drill_ref`           VARCHAR(64)     DEFAULT NULL COMMENT '停机演练引用',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人（登录态）',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人（登录态）',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_global_kill_switch` (`tenant_id`,`switch_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='全域 AI 一键停用总闸（每次裁决读最新行，无缓存；缺省全停）';

DROP TABLE IF EXISTS `t_proc_governance_trace`;
CREATE TABLE `t_proc_governance_trace` (
  `id`                  BIGINT          NOT NULL COMMENT '治理追溯主键（Snowflake）',
  `tenant_id`           VARCHAR(64)     NOT NULL COMMENT '租户ID',
  `capability_code`     VARCHAR(64)     NOT NULL COMMENT '能力码（GLOBAL 表示全域）',
  `event_type`          VARCHAR(64)     NOT NULL COMMENT '事件类型 REGISTERED/ENABLED/DISABLED/KILL_SWITCH_ENGAGED 等',
  `detail`              VARCHAR(512)    DEFAULT NULL COMMENT '结构化摘要（PII/注入扫描后落库）',
  `occurred_at`         DATETIME(3)     NOT NULL COMMENT '发生时间 UTC',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人（登录态）',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人（登录态）',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_governance_trace` (`tenant_id`,`capability_code`,`event_type`,`occurred_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='治理追溯链（停机演练/状态变更/人工终决均留痕，只追加）';

-- ============================================================
-- ContractReviewed 持久化事件闭环（本地 walking skeleton；不接生产 MQ）
-- 三表均以 (tenant_id, review_id) 为业务唯一键：Outbox 存 7 字段 payload 快照（禁 PII/正文），
-- Inbox 存结论去重态（条件插入裁决"只消费一次"），DLQ 存失败原因与重放状态。
-- 与既有 t_proc_* 同口径：审计八列 + tenant_id + deleted + version；唯一键以 tenant_id 打头。
-- 仅为 init-only 基线，本地显式驱动模拟投递，生产 MQ listener 仍属 L3。
-- ============================================================

DROP TABLE IF EXISTS `t_proc_contract_outbox`;
CREATE TABLE `t_proc_contract_outbox` (
  `id`                  BIGINT          NOT NULL COMMENT 'Outbox 主键（Snowflake）',
  `tenant_id`           VARCHAR(64)     NOT NULL COMMENT '租户ID（登录态注入，禁事件自报）',
  `review_id`           VARCHAR(64)     NOT NULL COMMENT '审查业务ID（幂等键）',
  `payload_json`        TEXT            NOT NULL COMMENT 'ContractReviewed 7 字段快照 JSON（禁 output 原文/PII/正文）',
  `delivery_status`     VARCHAR(16)     NOT NULL DEFAULT 'PENDING' COMMENT '投递状态 PENDING/DELIVERED/FAILED',
  `delivered_at`        DATETIME(3)     DEFAULT NULL COMMENT '成功投递时点 UTC',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人（登录态）',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人（登录态）',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_contract_outbox` (`tenant_id`,`review_id`),
  KEY `idx_proc_contract_outbox_status` (`tenant_id`,`delivery_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='ContractReviewed Outbox（事务性发布；待投递由显式驱动扫描，不接生产 MQ）';

DROP TABLE IF EXISTS `t_proc_contract_inbox`;
CREATE TABLE `t_proc_contract_inbox` (
  `id`                  BIGINT          NOT NULL COMMENT 'Inbox 主键（Snowflake）',
  `tenant_id`           VARCHAR(64)     NOT NULL COMMENT '消费方租户ID（TenantContext 权威，禁事件覆盖）',
  `review_id`           VARCHAR(64)     NOT NULL COMMENT '审查业务ID（幂等键）',
  `risk_level`          VARCHAR(32)     NOT NULL COMMENT '消费结论风险等级（UNKNOWN 隔离转人工）',
  `ai_participation`    VARCHAR(32)     NOT NULL COMMENT 'AI 参与披露三态（UNKNOWN/AVAILABLE/CANNOT_CONFIRM）',
  `review_snapshot_ref` VARCHAR(256)    DEFAULT NULL COMMENT '审查快照引用（只存引用，快照不可变）',
  `quarantined`         TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否因 UNKNOWN 隔离转人工',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人（登录态）',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人（登录态）',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_contract_inbox` (`tenant_id`,`review_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='ContractReviewed Inbox（结论去重态；唯一键裁决只消费一次，重启可恢复）';

DROP TABLE IF EXISTS `t_proc_contract_dlq`;
CREATE TABLE `t_proc_contract_dlq` (
  `id`                  BIGINT          NOT NULL COMMENT 'DLQ 主键（Snowflake）',
  `tenant_id`           VARCHAR(64)     NOT NULL COMMENT '消费方租户ID',
  `review_id`           VARCHAR(64)     NOT NULL COMMENT '审查业务ID（按此重放）',
  `failure_reason`      VARCHAR(512)    NOT NULL COMMENT '失败原因摘要（禁 output 原文/PII）',
  `outbox_ref`          VARCHAR(256)    NOT NULL COMMENT '原始 payload 引用（Outbox tenant_id+review_id）',
  `resolved`            TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '是否已重放成功',
  `occurred_at`         DATETIME(3)     NOT NULL COMMENT '失败时点 UTC',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人（登录态）',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人（登录态）',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_contract_dlq` (`tenant_id`,`review_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='ContractReviewed 死信队列（失败隔离与按 review_id 重放；不成半条结论）';

-- =====================================================-- procuraAI 持久业务聚合（B 方案，L3 授权 2026-11-26）：
-- 新增 Bid / Quotation / Award / CAPA 四类事实表，均以 tenant_id 锚定业务唯一键。
-- 审计八列齐全；AI 评分/推荐只存建议字段，不存模型 output 原文；
-- 人工终决必须具名，授标与 CAPA 关闭为终态，DDL + Adapter 双层拒绝回写。
-- 对应增量迁移 0142_procura_business_aggregates.sql，不执行生产库。
-- ============================================================

DROP TABLE IF EXISTS `t_proc_bid`;
CREATE TABLE `t_proc_bid` (
  `id`                  BIGINT          NOT NULL COMMENT '投标主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `bid_id`              VARCHAR(64)     NOT NULL COMMENT '投标业务ID',
  `rfx_no`              VARCHAR(64)     NOT NULL COMMENT 'RFx编号',
  `supplier_id`         VARCHAR(64)     NOT NULL COMMENT '供应商 partyId',
  `source_ref`          VARCHAR(128)    DEFAULT NULL COMMENT '来源幂等引用',
  `due_at`              DATETIME(3)     NOT NULL COMMENT 'RFx截止时间 UTC',
  `status`              VARCHAR(32)     NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/SUBMITTED/WITHDRAWN/REJECTED',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_bid` (`tenant_id`,`bid_id`),
  UNIQUE KEY `uk_proc_bid_supplier` (`tenant_id`,`rfx_no`,`supplier_id`),
  UNIQUE KEY `uk_proc_bid_source` (`tenant_id`,`source_ref`),
  KEY `idx_proc_bid_rfx` (`tenant_id`,`rfx_no`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='投标事实（到期拒收，来源幂等，撤回终态）';

DROP TABLE IF EXISTS `t_proc_quotation`;
CREATE TABLE `t_proc_quotation` (
  `id`                  BIGINT          NOT NULL COMMENT '报价主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `quote_id`            VARCHAR(64)     NOT NULL COMMENT '报价业务ID',
  `rfx_no`              VARCHAR(64)     NOT NULL COMMENT 'RFx编号',
  `supplier_id`         VARCHAR(64)     NOT NULL COMMENT '供应商 partyId',
  `amount`              DECIMAL(19,4)   NOT NULL COMMENT '报价金额',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `valid_until`         DATETIME(3)     NOT NULL COMMENT '报价有效期止 UTC',
  `ai_score`            DECIMAL(9,6)    DEFAULT NULL COMMENT 'AI建议评分，不产生授标结论',
  `ai_recommendation`   VARCHAR(64)     DEFAULT NULL COMMENT 'AI建议排序引用，不存模型 output 原文',
  `technical_status`    VARCHAR(32)     NOT NULL DEFAULT 'PENDING' COMMENT '技术评审结论：PENDING/PASSED/FAILED',
  `technical_score`     DECIMAL(6,2)    DEFAULT NULL COMMENT '技术评分 0-100',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_quotation` (`tenant_id`,`quote_id`),
  KEY `idx_proc_quotation_rfx` (`tenant_id`,`rfx_no`,`currency`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='报价事实（比价只读，过期与币种不一致不可比）';

DROP TABLE IF EXISTS `t_proc_award`;
CREATE TABLE `t_proc_award` (
  `id`                  BIGINT          NOT NULL COMMENT '授标主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `award_id`            VARCHAR(128)    NOT NULL COMMENT '授标业务ID',
  `rfx_no`              VARCHAR(64)     NOT NULL COMMENT 'RFx编号',
  `supplier_id`         VARCHAR(64)     NOT NULL COMMENT '中标供应商 partyId',
  `confirmed_by`        VARCHAR(64)     NOT NULL COMMENT '登录态具名确认人，AI不得置位',
  `confirmed_at`        DATETIME(3)     NOT NULL COMMENT '人工确认时间 UTC',
  `reason`              VARCHAR(512)    NOT NULL COMMENT '非空授标理由',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_award` (`tenant_id`,`award_id`),
  UNIQUE KEY `uk_proc_award_rfx` (`tenant_id`,`rfx_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='授标事实（具名人工终决，终态不可回写）';

DROP TABLE IF EXISTS `t_proc_capa`;
CREATE TABLE `t_proc_capa` (
  `id`                  BIGINT          NOT NULL COMMENT 'CAPA主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `capa_no`             VARCHAR(64)     NOT NULL COMMENT 'CAPA业务编号',
  `supplier_id`         VARCHAR(64)     NOT NULL COMMENT '供应商 partyId',
  `issue_description`   VARCHAR(512)    NOT NULL COMMENT '问题描述，禁 PII 原文',
  `owner_id`            VARCHAR(64)     NOT NULL COMMENT '责任人，立项必填',
  `due_at`              DATETIME(3)     NOT NULL COMMENT '整改期限 UTC，超期不得自动放宽',
  `status`              VARCHAR(32)     NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN/OVERDUE/CLOSED',
  `follow_up_required`  TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '超期转人工跟进标记',
  `closed_by`           VARCHAR(64)     DEFAULT NULL COMMENT '具名关闭人',
  `closed_at`           DATETIME(3)     DEFAULT NULL COMMENT '关闭时间 UTC',
  `evidence_ref`        VARCHAR(256)    DEFAULT NULL COMMENT '关闭证据引用，不存 PII 原文',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_capa` (`tenant_id`,`capa_no`),
  KEY `idx_proc_capa_status_due` (`tenant_id`,`status`,`due_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='CAPA事实（超期转人工，关闭需具名与证据，不自动改变供应商状态）';

-- 目录化自助采购（0171_procurement_catalog_item）：协议价目录项，价格服务端唯一来源。
DROP TABLE IF EXISTS `t_proc_catalog_item`;
CREATE TABLE `t_proc_catalog_item` (
  `id`                  BIGINT          NOT NULL COMMENT '目录项主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `catalog_id`          VARCHAR(64)     NOT NULL COMMENT '目录ID（协议目录/场景套餐）',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `item_name`           VARCHAR(256)    DEFAULT NULL COMMENT '物料名称',
  `unit`                VARCHAR(16)     DEFAULT NULL COMMENT '计量单位',
  `unit_price`          DECIMAL(19,4)   NOT NULL COMMENT '目录价（未税净价，服务端计价唯一来源）',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `vendor_party_id`     VARCHAR(64)     DEFAULT NULL COMMENT '协议供应商 partyId',
  `contract_no`         VARCHAR(64)     DEFAULT NULL COMMENT '框架合同号',
  `category_id`         VARCHAR(64)     DEFAULT NULL COMMENT '采购品类ID',
  `effective_from`      DATETIME(3)     NOT NULL COMMENT '生效开始',
  `effective_to`        DATETIME(3)     DEFAULT NULL COMMENT '生效截止，NULL=长期有效',
  `active`              TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用（停用不物理删除）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_catalog_item` (`tenant_id`,`catalog_id`,`item_id`),
  KEY `idx_proc_catalog_item_available` (`tenant_id`,`active`,`effective_from`,`effective_to`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='目录化自助采购项（目录价服务端唯一来源，停用不物理删除）';

-- 场景套餐（0174_seed_procurement_catalog_bundle）：套餐只打包目录项与每套数量，不持有套餐价。
DROP TABLE IF EXISTS `t_proc_catalog_bundle`;
CREATE TABLE `t_proc_catalog_bundle` (
  `id`                  BIGINT          NOT NULL COMMENT '套餐主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `bundle_id`           VARCHAR(64)     NOT NULL COMMENT '套餐编号（租户内唯一）',
  `bundle_name`         VARCHAR(256)    DEFAULT NULL COMMENT '套餐名称',
  `category_id`         VARCHAR(64)     DEFAULT NULL COMMENT '适用品类ID',
  `effective_from`      DATETIME(3)     NOT NULL COMMENT '生效开始',
  `effective_to`        DATETIME(3)     DEFAULT NULL COMMENT '生效截止，NULL=长期有效',
  `active`              TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用（停用不物理删除）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_catalog_bundle` (`tenant_id`,`bundle_id`),
  KEY `idx_proc_catalog_bundle_available` (`tenant_id`,`active`,`effective_from`,`effective_to`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='场景套餐（只打包目录项与数量，不持有套餐价）';

DROP TABLE IF EXISTS `t_proc_catalog_bundle_item`;
CREATE TABLE `t_proc_catalog_bundle_item` (
  `id`                  BIGINT          NOT NULL COMMENT '套餐组成行主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `bundle_id`           VARCHAR(64)     NOT NULL COMMENT '套餐编号',
  `catalog_id`          VARCHAR(64)     NOT NULL COMMENT '目录ID',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `quantity`            DECIMAL(19,6)   NOT NULL COMMENT '每套数量（下单时乘以套数）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_catalog_bundle_item` (`tenant_id`,`bundle_id`,`catalog_id`,`item_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='场景套餐组成（目录项 + 每套数量）';

DROP TABLE IF EXISTS `t_proc_po_amendment`;
CREATE TABLE `t_proc_po_amendment` (
  `id`                  BIGINT          NOT NULL COMMENT '改单留痕主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `po_id`               BIGINT          NOT NULL COMMENT '采购订单主表ID',
  `po_no`               VARCHAR(64)     NOT NULL COMMENT '订单号（冗余便于按单号查询）',
  `amendment_no`        INT             NOT NULL COMMENT '改单序号（同一PO内从1递增）',
  `amended_by`          BIGINT          NOT NULL COMMENT '改单人ID（登录态，不接受客户端自报）',
  `amended_at`          DATETIME(3)     NOT NULL COMMENT '改单时间',
  `before_amount`       DECIMAL(19,4)   NOT NULL COMMENT '改单前订单总额',
  `after_amount`        DECIMAL(19,4)   NOT NULL COMMENT '改单后订单总额',
  `before_line_count`   INT             NOT NULL COMMENT '改单前行数',
  `after_line_count`    INT             NOT NULL COMMENT '改单后行数',
  `reason`              VARCHAR(512)    NOT NULL COMMENT '改单审批依据（必填）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_po_amendment_no` (`tenant_id`,`po_id`,`amendment_no`),
  KEY `idx_proc_po_amendment_po` (`tenant_id`,`po_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='采购订单改单审批留痕（改单前后金额与改单人，不可变）';

-- 案件签收三表（0142_claim_secure_signing）：批次/明细/轨迹
--   · 幂等：CREATE TABLE IF NOT EXISTS；终态断言失败用存储过程 SIGNAL（PREPARE 不支持 SIGNAL）；
--   · 本脚本为本地/部署迁移，不在本机会话对共享生产库执行 DDL。
-- ============================================================

CREATE TABLE `t_claim_sign_batch` (
  `id`              BIGINT       NOT NULL,
  `tenant_id`       BIGINT       NOT NULL,
  `batch_no`        VARCHAR(64)  NOT NULL,
  `source`          VARCHAR(16)  NOT NULL,
  `sign_type`       VARCHAR(16)  NOT NULL,
  `sign_channel`    VARCHAR(32)  NOT NULL,
  `insurance_company` VARCHAR(128) DEFAULT NULL,
  `insurance_subsidiary` VARCHAR(128) DEFAULT NULL,
  `insuring_agency` VARCHAR(128) DEFAULT NULL,
  `sign_status`     VARCHAR(32)  NOT NULL DEFAULT 'WAIT_FOR_PARTICIPANT',
  `business_key`    VARCHAR(64)  DEFAULT NULL,
  `claim_count`     INT          NOT NULL DEFAULT 0,
  `emergency`       VARCHAR(32)  DEFAULT NULL,
  `image_ready_count` INT        NOT NULL DEFAULT 0,
  `express_company` VARCHAR(64)  DEFAULT NULL,
  `express_no`      VARCHAR(64)  DEFAULT NULL,
  `sender`          VARCHAR(64)  DEFAULT NULL,
  `arrive_time`     DATETIME(3)  DEFAULT NULL,
  `sign_institution` VARCHAR(128) DEFAULT NULL,
  `sign_operator`   VARCHAR(64)  DEFAULT NULL,
  `sign_time`       DATETIME(3)  DEFAULT NULL,
  `sign_remark`     VARCHAR(256) DEFAULT NULL,
  `version`         INT          NOT NULL DEFAULT 0,
  `created_by`      BIGINT       DEFAULT NULL,
  `updated_by`      BIGINT       DEFAULT NULL,
  `created_at`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`         TINYINT(1)   NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_claim_sign_batch_no` (`batch_no`),
  KEY `idx_claim_sign_batch_tenant_status` (`tenant_id`,`sign_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='签收批次（线上自动+线下人工）';

CREATE TABLE `t_claim_sign_batch_item` (
  `id`         BIGINT       NOT NULL,
  `tenant_id`  BIGINT       NOT NULL,
  `batch_id`   BIGINT       NOT NULL,
  `claim_id`   BIGINT       DEFAULT NULL,
  `claim_no`   VARCHAR(64)  DEFAULT NULL,
  `image_ready` TINYINT(1)  NOT NULL DEFAULT 0,
  `policy_no`  VARCHAR(64)  DEFAULT NULL,
  `plan_id`    BIGINT       DEFAULT NULL,
  `insured_name` VARCHAR(128) DEFAULT NULL,
  `insured_id_no` VARCHAR(64) DEFAULT NULL,
  `identity_type` VARCHAR(32) DEFAULT NULL,
  `counting_result` INT DEFAULT NULL,
  `image_count` INT DEFAULT NULL,
  `image_upload_count` INT DEFAULT NULL,
  `image_upload_time` DATETIME(3) DEFAULT NULL,
  `image_uploader` VARCHAR(64) DEFAULT NULL,
  `out_insure_time` DATETIME(3) DEFAULT NULL,
  `claim_type` VARCHAR(32) DEFAULT NULL,
  `source_channel` VARCHAR(64) DEFAULT NULL,
  `claim_amount` DECIMAL(12,2) DEFAULT NULL,
  `business_key` VARCHAR(128) DEFAULT NULL,
  `case_status` VARCHAR(32) DEFAULT 'PENDING',
  `created_case_id` BIGINT DEFAULT NULL,
  `created_by` BIGINT       DEFAULT NULL,
  `updated_by` BIGINT       DEFAULT NULL,
  `created_at` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`    TINYINT(1)   NOT NULL DEFAULT 0,
  `version`    INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_claim_sign_batch_item` (`batch_id`,`claim_id`),
  UNIQUE KEY `uk_sign_item_business_key` (`tenant_id`,`business_key`),
  KEY `idx_claim_sign_batch_item_claim` (`claim_id`),
  -- 从案件反查签收明细（created_case_id 由签收建案回填，2026-11-28 EXPLAIN type=ALL）
  KEY `idx_sign_item_created_case` (`tenant_id`,`created_case_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='签收批次明细';

CREATE TABLE `t_claim_sign_track` (
  `id`          BIGINT       NOT NULL,
  `tenant_id`   BIGINT       NOT NULL,
  `batch_id`    BIGINT       NOT NULL,
  `claim_id`    BIGINT       DEFAULT NULL,
  `sign_status` VARCHAR(32)  DEFAULT NULL,
  `action_type` VARCHAR(32)  NOT NULL,
  `message`     VARCHAR(256) DEFAULT NULL,
  `remark`      VARCHAR(256) DEFAULT NULL,
  `operator`    VARCHAR(64)  DEFAULT NULL,
  `occurred_at` DATETIME(3)  NOT NULL,
  `created_by`  BIGINT       DEFAULT NULL,
  `updated_by`  BIGINT       DEFAULT NULL,
  `created_at`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`     TINYINT(1)   NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_claim_sign_track_batch` (`batch_id`,`occurred_at`),
  -- 签收轨迹按案件检索（2026-11-28 EXPLAIN type=ALL）
  KEY `idx_claim_sign_track_claim` (`tenant_id`,`claim_id`,`occurred_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='签收轨迹（append-only，无version列）';


-- 审核缺口处置留痕（append-only）：对应迁移 0163。
-- 为什么独立建表而不复用 t_claim_task：任务受 active_key=claim_id:task_type 唯一约束，
-- 同案多个缺口会互相阻塞；任务枚举只有初审/补件/复审/抽检四类，无法表达
-- 「PIPL 同意记录缺失」「影像未核验」这类细粒度缺口来源。
CREATE TABLE `t_claim_gap_disposition` (
  `id`           BIGINT       NOT NULL,
  `tenant_id`    BIGINT       NOT NULL,
  `claim_id`     BIGINT       NOT NULL,
  `gap_key`      VARCHAR(128) NOT NULL,
  `gap_source`   VARCHAR(64)  NOT NULL,
  `disposition`  VARCHAR(16)  NOT NULL,
  `handler_id`   VARCHAR(64)  NOT NULL,
  `handler_role` VARCHAR(32)  DEFAULT NULL,
  `note`         VARCHAR(512) DEFAULT NULL,
  `created_by`   BIGINT       DEFAULT NULL,
  `updated_by`   BIGINT       DEFAULT NULL,
  `created_at`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`      TINYINT(1)   NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  -- 取某缺口最新处置（gap_key + created_at 倒序）
  KEY `idx_gap_claim_key` (`tenant_id`,`claim_id`,`gap_key`,`created_at`),
  -- 案件内全部处置按时间回放（交接/质检）
  KEY `idx_gap_claim_time` (`tenant_id`,`claim_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='审核缺口处置留痕(append-only)';
