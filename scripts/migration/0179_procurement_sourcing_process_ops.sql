-- ============================================================
-- 0179_procurement_sourcing_process_ops.sql
--
-- 一句话：寻源项目补齐比价审批留痕与作废原因，支撑 RFx 六种过程操作。
--
-- 变更：
--   1) t_proc_sourcing_project 增加 comparison_approved_by / comparison_approved_at（比价审批留痕）；
--   2) t_proc_sourcing_project 增加 cancel_reason（撤回/作废回需求池的原因留痕）。
--
-- 口径：DDL 与 bone-init.sql 同步；ALTER 幂等；终态断言防假成功。
-- ============================================================

USE bone;

ALTER TABLE `t_proc_sourcing_project`
  ADD COLUMN IF NOT EXISTS `comparison_approved_by` VARCHAR(64) DEFAULT NULL COMMENT '比价审批人（过程留痕）' AFTER `window_end`,
  ADD COLUMN IF NOT EXISTS `comparison_approved_at` DATETIME(3) DEFAULT NULL COMMENT '比价审批时间 UTC' AFTER `comparison_approved_by`,
  ADD COLUMN IF NOT EXISTS `cancel_reason` VARCHAR(512) DEFAULT NULL COMMENT '作废原因（撤回/作废回需求池）' AFTER `comparison_approved_at`;

DROP PROCEDURE IF EXISTS sp_verify_0179;
DELIMITER $$
CREATE PROCEDURE sp_verify_0179()
BEGIN
    DECLARE v_col INT DEFAULT 0;
    SELECT COUNT(*) INTO v_col FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_sourcing_project'
       AND column_name IN ('comparison_approved_by','comparison_approved_at','cancel_reason');
    IF v_col <> 3 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0179 校验失败：t_proc_sourcing_project 过程留痕列不足（期望 3 列）';
    END IF;
    SELECT v_col AS process_cols;
END$$
DELIMITER ;
CALL sp_verify_0179();
DROP PROCEDURE IF EXISTS sp_verify_0179;
