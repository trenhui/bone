-- ============================================================
-- 0151_synap_claim_evidence_rotation_invoice_binding.sql
--
-- 一句话：为材料影像增加「查看旋转角度」与「解析所得发票绑定」两列，
--         使影像工作台的旋转纠偏与发票-材料绑定有持久化落点。
--
-- 口径
-- ----------------------------------------------------------------
--   · rotation_degree 只表达查看偏好（0/90/180/270），不改写原图、不参与 OCR 判定；
--   · invoice_code / invoice_no 只记录材料解析出的票面号，不参与赔案级 invoice 查重
--     （查重真源仍是 t_claim_case.uk_tenant_invoice）；
--   · 复合索引 tenant_id 前缀，与理赔域多租户 access pattern 一致；
--   · 条件 DDL + SIGNAL(1644) 终态断言，可重复执行；
--   · 不在 CI 自动执行，不更新 bone-init.sql（新装环境另行同步）。
--
-- 审批：DDL = L3，须架构师审批后在受控窗口执行；本脚本只产出、不执行。
-- ============================================================

USE bone;

SET @db = DATABASE();

DROP PROCEDURE IF EXISTS sp_add_evidence_rotation_invoice_0151;
DELIMITER $$
CREATE PROCEDURE sp_add_evidence_rotation_invoice_0151()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_evidence'
      AND COLUMN_NAME = 'rotation_degree'
  ) THEN
    ALTER TABLE t_claim_evidence
      ADD COLUMN rotation_degree SMALLINT NOT NULL DEFAULT 0
      COMMENT '影像查看旋转角度(0/90/180/270；仅展示偏好，不改写原图)';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_evidence'
      AND COLUMN_NAME = 'invoice_code'
  ) THEN
    ALTER TABLE t_claim_evidence
      ADD COLUMN invoice_code VARCHAR(32) DEFAULT NULL
      COMMENT '材料解析出的发票代码(不参与赔案级查重)';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_evidence'
      AND COLUMN_NAME = 'invoice_no'
  ) THEN
    ALTER TABLE t_claim_evidence
      ADD COLUMN invoice_no VARCHAR(64) DEFAULT NULL
      COMMENT '材料解析出的发票号码(绑定材料与票面事实)';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.statistics
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_evidence'
      AND INDEX_NAME = 'idx_tenant_evidence_invoice'
  ) THEN
    ALTER TABLE t_claim_evidence
      ADD KEY idx_tenant_evidence_invoice (tenant_id, invoice_code, invoice_no);
  END IF;
END $$
DELIMITER ;

CALL sp_add_evidence_rotation_invoice_0151();
DROP PROCEDURE IF EXISTS sp_add_evidence_rotation_invoice_0151;

-- 终态断言：三列与一个索引必须同时存在；缺失即 SIGNAL(1644) 失败，绝不静默通过。
DROP PROCEDURE IF EXISTS sp_assert_evidence_rotation_invoice_0151;
DELIMITER $$
CREATE PROCEDURE sp_assert_evidence_rotation_invoice_0151()
BEGIN
  DECLARE v_cols INT DEFAULT 0;
  DECLARE v_idx INT DEFAULT 0;

  SELECT COUNT(*) INTO v_cols
  FROM information_schema.columns
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_evidence'
    AND COLUMN_NAME IN ('rotation_degree', 'invoice_code', 'invoice_no');

  SELECT COUNT(*) INTO v_idx
  FROM information_schema.statistics
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_evidence'
    AND INDEX_NAME = 'idx_tenant_evidence_invoice';

  IF v_cols <> 3 OR v_idx < 1 THEN
    SIGNAL SQLSTATE '1644'
      SET MESSAGE_TEXT = '0151 assertion failed: evidence rotation/invoice binding columns or index missing';
  END IF;

  SELECT v_cols AS column_count, v_idx AS index_count;
END $$
DELIMITER ;

CALL sp_assert_evidence_rotation_invoice_0151();
DROP PROCEDURE IF EXISTS sp_assert_evidence_rotation_invoice_0151;
