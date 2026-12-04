-- ============================================================
-- 0175_procurement_po_amendment.sql
--
-- 一句话：采购订单改单审批留痕表，记录每次改单的前后金额、行数与改单人。
--
-- 变更：
--   1) 建 t_proc_po_amendment：与 PO 主表同事务写入，留痕不可变；
--   2) amendment_no 在同一 PO 内从 1 递增，与 PO 主表 version 对齐；
--   3) 改单人 amended_by 取自登录态，不接受客户端自报；
--   4) before/after_amount 与 before/after_line_count 承载改单审批的核心依据。
--
-- 口径：DDL 与 bone-init.sql 同步；建表幂等；终态断言防假成功。
-- ============================================================

USE bone;

CREATE TABLE IF NOT EXISTS `t_proc_po_amendment` (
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

DROP PROCEDURE IF EXISTS sp_verify_0175;
DELIMITER $$
CREATE PROCEDURE sp_verify_0175()
BEGIN
    DECLARE v_cols INT DEFAULT 0;
    DECLARE v_uk INT DEFAULT 0;
    SELECT COUNT(*) INTO v_cols FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_po_amendment';
    SELECT COUNT(DISTINCT index_name) INTO v_uk FROM information_schema.statistics
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_po_amendment'
       AND index_name = 'uk_proc_po_amendment_no';
    IF v_cols <> 18 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0175 校验失败：t_proc_po_amendment 列数不符（期望 18 列）';
    END IF;
    IF v_uk <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0175 校验失败：缺少唯一键 uk_proc_po_amendment_no';
    END IF;
    SELECT v_cols AS columns_count, v_uk AS unique_key_count;
END$$
DELIMITER ;
CALL sp_verify_0175();
DROP PROCEDURE IF EXISTS sp_verify_0175;
