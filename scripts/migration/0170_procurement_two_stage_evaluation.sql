-- ============================================================
-- 0170_procurement_two_stage_evaluation.sql
--
-- 一句话：报价增加技术评审结论与评分，支撑两阶段评标（技术筛选 → 商务比价）。
--
-- 变更：
--   1) t_proc_quotation 增加 technical_status / technical_score；
--   2) 存量报价一律 PENDING：未开展技术评审的 RFx 保持纯价格比价兼容行为。
--
-- 口径：DDL 与 bone-init.sql 同步；逐列幂等；终态断言防假成功。
-- ============================================================

USE bone;

SET @has_technical_status := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 't_proc_quotation'
     AND column_name = 'technical_status'
);
SET @ddl_technical_status := IF(
  @has_technical_status = 0,
  'ALTER TABLE `t_proc_quotation` ADD COLUMN `technical_status` VARCHAR(32) NOT NULL DEFAULT ''PENDING'' COMMENT ''技术评审结论：PENDING/PASSED/FAILED'' AFTER `ai_recommendation`',
  'SELECT 1'
);
PREPARE stmt_technical_status FROM @ddl_technical_status;
EXECUTE stmt_technical_status;
DEALLOCATE PREPARE stmt_technical_status;

SET @has_technical_score := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 't_proc_quotation'
     AND column_name = 'technical_score'
);
SET @ddl_technical_score := IF(
  @has_technical_score = 0,
  'ALTER TABLE `t_proc_quotation` ADD COLUMN `technical_score` DECIMAL(6,2) DEFAULT NULL COMMENT ''技术评分 0-100'' AFTER `technical_status`',
  'SELECT 1'
);
PREPARE stmt_technical_score FROM @ddl_technical_score;
EXECUTE stmt_technical_score;
DEALLOCATE PREPARE stmt_technical_score;

DROP PROCEDURE IF EXISTS sp_verify_0170;
DELIMITER $$
CREATE PROCEDURE sp_verify_0170()
BEGIN
    DECLARE v_cols INT DEFAULT 0;
    SELECT COUNT(*) INTO v_cols FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_quotation'
       AND column_name IN ('technical_status','technical_score');
    IF v_cols <> 2 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0170 校验失败：报价技术评审列缺失（期望 2 列）';
    END IF;
    SELECT v_cols AS added_columns;
END$$
DELIMITER ;
CALL sp_verify_0170();
DROP PROCEDURE IF EXISTS sp_verify_0170;
