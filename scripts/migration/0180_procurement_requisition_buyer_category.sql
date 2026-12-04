-- ============================================================
-- 0180_procurement_requisition_buyer_category.sql
--
-- 一句话：请购单补齐采购员与采购类别，支撑需求池作业台的分配/转移/分类。
--
-- 变更：
--   1) t_proc_requisition 增加 buyer_id（需求池责任人，可空表示待认领）；
--   2) t_proc_requisition 增加 category_id（采购类别，作业台筛选维度）。
--
-- 口径：DDL 与 bone-init.sql 同步；ALTER 幂等；终态断言防假成功。
-- ============================================================

USE bone;

ALTER TABLE `t_proc_requisition`
  ADD COLUMN IF NOT EXISTS `buyer_id` BIGINT DEFAULT NULL COMMENT '采购员（需求池分配/转移责任人）' AFTER `acceptance_criteria`,
  ADD COLUMN IF NOT EXISTS `category_id` VARCHAR(64) DEFAULT NULL COMMENT '采购类别（需求池分类维度）' AFTER `buyer_id`;

DROP PROCEDURE IF EXISTS sp_verify_0180;
DELIMITER $$
CREATE PROCEDURE sp_verify_0180()
BEGIN
    DECLARE v_col INT DEFAULT 0;
    SELECT COUNT(*) INTO v_col FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_requisition'
       AND column_name IN ('buyer_id','category_id');
    IF v_col <> 2 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0180 校验失败：t_proc_requisition 缺少 buyer_id/category_id';
    END IF;
    SELECT v_col AS demand_pool_cols;
END$$
DELIMITER ;
CALL sp_verify_0180();
DROP PROCEDURE IF EXISTS sp_verify_0180;
