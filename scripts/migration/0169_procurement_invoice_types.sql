-- ============================================================
-- 0169_procurement_invoice_types.sql
--
-- 一句话：发票提交增加开票类型（后付/里程碑/结算）及各自业务引用，支撑开票号三型。
--
-- 变更：
--   1) t_proc_invoice_submission 增加 invoice_type / milestone_ref / settlement_period；
--   2) 存量发票一律视为 POST_PAYMENT（后付型），保留既有收货门禁语义。
--
-- 口径：DDL 与 bone-init.sql 同步；逐列幂等；终态断言防假成功。
-- ============================================================

USE bone;

SET @has_invoice_type := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 't_proc_invoice_submission'
     AND column_name = 'invoice_type'
);
SET @ddl_invoice_type := IF(
  @has_invoice_type = 0,
  'ALTER TABLE `t_proc_invoice_submission` ADD COLUMN `invoice_type` VARCHAR(32) NOT NULL DEFAULT ''POST_PAYMENT'' COMMENT ''开票类型：POST_PAYMENT/MILESTONE/SETTLEMENT'' AFTER `po_no`',
  'SELECT 1'
);
PREPARE stmt_invoice_type FROM @ddl_invoice_type;
EXECUTE stmt_invoice_type;
DEALLOCATE PREPARE stmt_invoice_type;

SET @has_milestone_ref := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 't_proc_invoice_submission'
     AND column_name = 'milestone_ref'
);
SET @ddl_milestone_ref := IF(
  @has_milestone_ref = 0,
  'ALTER TABLE `t_proc_invoice_submission` ADD COLUMN `milestone_ref` VARCHAR(128) DEFAULT NULL COMMENT ''里程碑编号（MILESTONE 必填）'' AFTER `invoice_type`',
  'SELECT 1'
);
PREPARE stmt_milestone_ref FROM @ddl_milestone_ref;
EXECUTE stmt_milestone_ref;
DEALLOCATE PREPARE stmt_milestone_ref;

SET @has_settlement_period := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 't_proc_invoice_submission'
     AND column_name = 'settlement_period'
);
SET @ddl_settlement_period := IF(
  @has_settlement_period = 0,
  'ALTER TABLE `t_proc_invoice_submission` ADD COLUMN `settlement_period` VARCHAR(16) DEFAULT NULL COMMENT ''结算周期 yyyy-MM（SETTLEMENT 必填）'' AFTER `milestone_ref`',
  'SELECT 1'
);
PREPARE stmt_settlement_period FROM @ddl_settlement_period;
EXECUTE stmt_settlement_period;
DEALLOCATE PREPARE stmt_settlement_period;

DROP PROCEDURE IF EXISTS sp_verify_0169;
DELIMITER $$
CREATE PROCEDURE sp_verify_0169()
BEGIN
    DECLARE v_cols INT DEFAULT 0;
    SELECT COUNT(*) INTO v_cols FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_invoice_submission'
       AND column_name IN ('invoice_type','milestone_ref','settlement_period');
    IF v_cols <> 3 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0169 校验失败：发票开票类型列缺失（期望 3 列）';
    END IF;
    SELECT v_cols AS added_columns;
END$$
DELIMITER ;
CALL sp_verify_0169();
DROP PROCEDURE IF EXISTS sp_verify_0169;
