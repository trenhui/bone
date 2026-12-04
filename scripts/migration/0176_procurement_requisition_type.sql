-- ============================================================
-- 0176_procurement_requisition_type.sql
--
-- 一句话：请购单新增类型与项目编号字段，支持项目型与人工请购路径。
--
-- 变更：
--   1) t_proc_requisition 增加 requisition_type（STANDARD/PROJECT/MANUAL，默认 STANDARD）；
--   2) t_proc_requisition 增加 project_ref（PROJECT 类型必填，受项目预算约束）；
--   3) 存量数据回填为 STANDARD。
--
-- 口径：DDL 与 bone-init.sql 同步；ALTER 幂等；终态断言防假成功。
-- ============================================================

USE bone;

-- 存量回填：先加列（可空），回填，再设 NOT NULL DEFAULT
ALTER TABLE `t_proc_requisition`
  ADD COLUMN IF NOT EXISTS `requisition_type` VARCHAR(16) DEFAULT NULL COMMENT '请购类型：STANDARD/PROJECT/MANUAL' AFTER `budget_ref`,
  ADD COLUMN IF NOT EXISTS `project_ref` VARCHAR(128) DEFAULT NULL COMMENT '项目编号（PROJECT类型必填）' AFTER `requisition_type`;

UPDATE `t_proc_requisition` SET `requisition_type` = 'STANDARD' WHERE `requisition_type` IS NULL;

ALTER TABLE `t_proc_requisition`
  MODIFY COLUMN `requisition_type` VARCHAR(16) NOT NULL DEFAULT 'STANDARD' COMMENT '请购类型：STANDARD/PROJECT/MANUAL';

DROP PROCEDURE IF EXISTS sp_verify_0176;
DELIMITER $$
CREATE PROCEDURE sp_verify_0176()
BEGIN
    DECLARE v_type INT DEFAULT 0;
    DECLARE v_ref INT DEFAULT 0;
    SELECT COUNT(*) INTO v_type FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_requisition'
       AND column_name = 'requisition_type';
    SELECT COUNT(*) INTO v_ref FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_requisition'
       AND column_name = 'project_ref';
    IF v_type <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0176 校验失败：t_proc_requisition 缺少 requisition_type 列';
    END IF;
    IF v_ref <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0176 校验失败：t_proc_requisition 缺少 project_ref 列';
    END IF;
    SELECT v_type AS type_col, v_ref AS ref_col;
END$$
DELIMITER ;
CALL sp_verify_0176();
DROP PROCEDURE IF EXISTS sp_verify_0176;
