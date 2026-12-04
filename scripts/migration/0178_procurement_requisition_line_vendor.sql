-- ============================================================
-- 0178_procurement_requisition_line_vendor.sql
--
-- 一句话：请购行记录目录来源供应商，支撑审批后自动下单的单一供应商判定。
--
-- 变更：
--   1) t_proc_requisition_line 增加 vendor_party_id（目录来源由服务端写入，人工行为空）；
--   2) 不新增索引：既有 (tenant_id, requisition_id, line_no) 唯一键已满足行定位。
--
-- 口径：DDL 与 bone-init.sql 同步；ALTER 幂等；终态断言防假成功。
-- ============================================================

USE bone;

ALTER TABLE `t_proc_requisition_line`
  ADD COLUMN IF NOT EXISTS `vendor_party_id` VARCHAR(64) DEFAULT NULL COMMENT '行级供应商（目录来源，自动下单判定）' AFTER `category_id`;

DROP PROCEDURE IF EXISTS sp_verify_0178;
DELIMITER $$
CREATE PROCEDURE sp_verify_0178()
BEGIN
    DECLARE v_col INT DEFAULT 0;
    SELECT COUNT(*) INTO v_col FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_requisition_line'
       AND column_name = 'vendor_party_id';
    IF v_col <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0178 校验失败：t_proc_requisition_line 缺少 vendor_party_id';
    END IF;
    SELECT v_col AS vendor_col;
END$$
DELIMITER ;
CALL sp_verify_0178();
DROP PROCEDURE IF EXISTS sp_verify_0178;
