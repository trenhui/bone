-- P1 平台通用能力：角色权限考试 + 供应商跨品类认证
-- 角色权限考试：内部用户（采购员/财务/法务）在承担某角色或某品类职责前必须通过对应考试；
-- 供应商跨品类认证：供应商在某品类下的供货资格，作为寻源/下单准入校验依据。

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
