-- P1 寻源过程控制：催评留痕
-- 截止后开标即进入评审期；催评记录“谁在什么时候催了多少份待评审报价”，作为过程审计证据。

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
