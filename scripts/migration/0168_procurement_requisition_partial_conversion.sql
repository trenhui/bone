-- ============================================================
-- 0168_procurement_requisition_partial_conversion.sql
--
-- 一句话：请购行增加「已转单数量」，支撑需求池按行部分转单与剩余量追踪。
--
-- 变更：
--   1) t_proc_requisition_line 增加 converted_qty（默认 0）；
--   2) 存量单据视为未转单（0），不改写历史状态。
--
-- 口径：DDL 与 bone-init.sql 同步；ALTER 幂等；终态断言防假成功。
-- ============================================================

USE bone;

SET @has_converted_qty := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 't_proc_requisition_line'
     AND column_name = 'converted_qty'
);
SET @ddl_converted_qty := IF(
  @has_converted_qty = 0,
  'ALTER TABLE `t_proc_requisition_line` ADD COLUMN `converted_qty` DECIMAL(19,6) NOT NULL DEFAULT 0 COMMENT ''已转单数量（部分转单累加）'' AFTER `quantity`',
  'SELECT 1'
);
PREPARE stmt_converted_qty FROM @ddl_converted_qty;
EXECUTE stmt_converted_qty;
DEALLOCATE PREPARE stmt_converted_qty;

DROP PROCEDURE IF EXISTS sp_verify_0168;
DELIMITER $$
CREATE PROCEDURE sp_verify_0168()
BEGIN
    DECLARE v_cols INT DEFAULT 0;
    SELECT COUNT(*) INTO v_cols FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_requisition_line'
       AND column_name = 'converted_qty';
    IF v_cols <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0168 校验失败：请购行缺少 converted_qty';
    END IF;
    SELECT v_cols AS added_columns;
END$$
DELIMITER ;
CALL sp_verify_0168();
DROP PROCEDURE IF EXISTS sp_verify_0168;
