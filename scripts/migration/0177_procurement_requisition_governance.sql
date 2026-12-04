-- ============================================================
-- 0177_procurement_requisition_governance.sql
--
-- 一句话：请购单补齐资产收货人、补提原 PR 关联、验收标准与行级品类。
--
-- 变更：
--   1) t_proc_requisition 增加 asset_receiver_id（资产类必填，系统强校验）；
--   2) t_proc_requisition 增加 original_pr_no（补提必须关联同租户既有 PR）；
--   3) t_proc_requisition 增加 acceptance_criteria（收货验收依据）；
--   4) t_proc_requisition_line 增加 category_id（品类归集/寻源分组/跨品类认证）。
--
-- 口径：DDL 与 bone-init.sql 同步；ALTER 幂等；终态断言防假成功。
-- ============================================================

USE bone;

ALTER TABLE `t_proc_requisition`
  ADD COLUMN IF NOT EXISTS `asset_receiver_id` BIGINT DEFAULT NULL COMMENT '资产管理员/收货人（资产类必填）' AFTER `delivery_address`,
  ADD COLUMN IF NOT EXISTS `original_pr_no` VARCHAR(64) DEFAULT NULL COMMENT '补提关联的原请购单号' AFTER `asset_receiver_id`,
  ADD COLUMN IF NOT EXISTS `acceptance_criteria` VARCHAR(512) DEFAULT NULL COMMENT '验收标准（收货核对依据）' AFTER `original_pr_no`;

ALTER TABLE `t_proc_requisition_line`
  ADD COLUMN IF NOT EXISTS `category_id` VARCHAR(64) DEFAULT NULL COMMENT '采购品类ID' AFTER `item_name`;

DROP PROCEDURE IF EXISTS sp_verify_0177;
DELIMITER $$
CREATE PROCEDURE sp_verify_0177()
BEGIN
    DECLARE v_req INT DEFAULT 0;
    DECLARE v_line INT DEFAULT 0;
    SELECT COUNT(*) INTO v_req FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_requisition'
       AND column_name IN ('asset_receiver_id','original_pr_no','acceptance_criteria');
    SELECT COUNT(*) INTO v_line FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_requisition_line'
       AND column_name = 'category_id';
    IF v_req <> 3 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0177 校验失败：t_proc_requisition 治理列不足（期望 3 列）';
    END IF;
    IF v_line <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0177 校验失败：t_proc_requisition_line 缺少 category_id';
    END IF;
    SELECT v_req AS req_cols, v_line AS line_cols;
END$$
DELIMITER ;
CALL sp_verify_0177();
DROP PROCEDURE IF EXISTS sp_verify_0177;
