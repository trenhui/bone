-- ============================================================
-- 0167_procurement_requisition_approval_audit.sql
--
-- 一句话：给请购单补审批留痕（审批人 + 审批时间），支撑四眼原则与「待我审批」画像。
--
-- 变更：
--   1) t_proc_requisition 增加 approved_by / approved_at；
--   2) 存量已审批单据不回填（无审批人事实，禁止臆造），保持 NULL。
--
-- 口径：DDL 与 bone-init.sql 同步；ALTER 幂等（先查 information_schema）；
--       终态断言防「已存在报错但脚本 EXIT 0」。
-- ============================================================

USE bone;

SET @has_approved_by := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 't_proc_requisition'
     AND column_name = 'approved_by'
);
SET @ddl_approved_by := IF(
  @has_approved_by = 0,
  'ALTER TABLE `t_proc_requisition` ADD COLUMN `approved_by` BIGINT DEFAULT NULL COMMENT ''审批人ID（四眼原则：不得等于请购人）'' AFTER `requester_id`',
  'SELECT 1'
);
PREPARE stmt_approved_by FROM @ddl_approved_by;
EXECUTE stmt_approved_by;
DEALLOCATE PREPARE stmt_approved_by;

SET @has_approved_at := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 't_proc_requisition'
     AND column_name = 'approved_at'
);
SET @ddl_approved_at := IF(
  @has_approved_at = 0,
  'ALTER TABLE `t_proc_requisition` ADD COLUMN `approved_at` DATETIME(3) DEFAULT NULL COMMENT ''审批时间'' AFTER `approved_by`',
  'SELECT 1'
);
PREPARE stmt_approved_at FROM @ddl_approved_at;
EXECUTE stmt_approved_at;
DEALLOCATE PREPARE stmt_approved_at;

-- 终态断言：两列必须都存在
DROP PROCEDURE IF EXISTS sp_verify_0167;
DELIMITER $$
CREATE PROCEDURE sp_verify_0167()
BEGIN
    DECLARE v_cols INT DEFAULT 0;
    SELECT COUNT(*) INTO v_cols FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_requisition'
       AND column_name IN ('approved_by','approved_at');
    IF v_cols <> 2 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0167 校验失败：请购单审批留痕列缺失（期望 2 列）';
    END IF;
    SELECT v_cols AS added_columns;
END$$
DELIMITER ;
CALL sp_verify_0167();
DROP PROCEDURE IF EXISTS sp_verify_0167;
