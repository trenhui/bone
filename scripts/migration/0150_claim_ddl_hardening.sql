-- ============================================================
-- 0150_claim_ddl_hardening.sql
--
-- 一句话：按 2026-11-28 表结构审计，补齐理赔域 7 处 access pattern 索引，
--         并把两张配置表的审计字段/排序规则收敛到规范，使升级环境与
--         bone-init.sql 新装环境得到同一结构。
--
-- 口径
-- ----------------------------------------------------------------
--   · 索引只加实证缺口：EXPLAIN type=ALL / possible_keys=None 的 7 个列；
--     t_adj_liability.coverage_id 真源已有 (tenant_id, coverage_id)，不加；
--   · 复合索引一律 tenant_id 前缀——理赔查询受多租户过滤约束；
--   · t_claim_coverage_override.id 的 AUTO_INCREMENT 保留：应用层
--     CoverageOverrideApplicationService.of(null, ...) 依赖自增回填，去自增
--     须先做应用改造 + 双写过渡（HC-009 已登记存量豁免）；
--   · 条件 DDL + 存储过程 SIGNAL(1644) 终态断言，可重复执行；
--   · 不回改已发迁移，已应用环境的 sha256 保持不变。
--
-- 审批：DDL = L3，须架构师审批后在受控窗口执行；本脚本不在 CI 自动执行。
-- ============================================================

USE bone;

SET @db = DATABASE();

-- ------------------------------------------------------------
-- 1. 索引补齐（7 处）
-- ------------------------------------------------------------
DROP PROCEDURE IF EXISTS sp_add_idx_0150;
DELIMITER $$
CREATE PROCEDURE sp_add_idx_0150()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                 WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'settle_funding_event'
                   AND INDEX_NAME = 'idx_tenant_funding_claim') THEN
    ALTER TABLE settle_funding_event
      ADD KEY idx_tenant_funding_claim (tenant_id, claim_id, created_at);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                 WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'claim_decision_trace'
                   AND INDEX_NAME = 'idx_tenant_trace_claim') THEN
    ALTER TABLE claim_decision_trace
      ADD KEY idx_tenant_trace_claim (tenant_id, claim_id, created_at);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                 WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_quota_transaction'
                   AND INDEX_NAME = 'idx_tenant_quota_tx_claim') THEN
    ALTER TABLE t_quota_transaction
      ADD KEY idx_tenant_quota_tx_claim (tenant_id, claim_id, occurred_at);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                 WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_sign_track'
                   AND INDEX_NAME = 'idx_claim_sign_track_claim') THEN
    ALTER TABLE t_claim_sign_track
      ADD KEY idx_claim_sign_track_claim (tenant_id, claim_id, occurred_at);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                 WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_sign_batch_item'
                   AND INDEX_NAME = 'idx_sign_item_created_case') THEN
    ALTER TABLE t_claim_sign_batch_item
      ADD KEY idx_sign_item_created_case (tenant_id, created_case_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                 WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_case'
                   AND INDEX_NAME = 'idx_tenant_plan') THEN
    ALTER TABLE t_claim_case
      ADD KEY idx_tenant_plan (tenant_id, plan_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                 WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_report'
                   AND INDEX_NAME = 'idx_tenant_report_plan') THEN
    ALTER TABLE t_claim_report
      ADD KEY idx_tenant_report_plan (tenant_id, plan_id);
  END IF;

  -- 真源有、活库缺：历史迁移漏执行（活库对账门禁实测命中）
  IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                 WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_adj_liability'
                   AND INDEX_NAME = 'idx_coverage') THEN
    ALTER TABLE t_adj_liability
      ADD KEY idx_coverage (tenant_id, coverage_id);
  END IF;
END$$
DELIMITER ;
CALL sp_add_idx_0150();
DROP PROCEDURE IF EXISTS sp_add_idx_0150;

-- ------------------------------------------------------------
-- 2. 审计字段与时区口径收敛（两张配置表）
--    TIMESTAMP(6) -> DATETIME(3)：消除 2038 上限与时区转换分叉；
--    created_by/updated_by VARCHAR(64) -> BIGINT：对齐 iam_account.id。
--    存量核对：coverage_override 2 行、factor_matrix 0 行，操作人均为 ''，
--    无非法数值，转换不会丢数据（'' -> NULL）。
-- ------------------------------------------------------------
DROP PROCEDURE IF EXISTS sp_fix_audit_cols_0150;
DELIMITER $$
CREATE PROCEDURE sp_fix_audit_cols_0150()
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_coverage_override'
               AND COLUMN_NAME = 'created_by' AND DATA_TYPE = 'varchar') THEN
    ALTER TABLE t_claim_coverage_override
      MODIFY COLUMN created_by BIGINT DEFAULT NULL COMMENT '创建人ID',
      MODIFY COLUMN updated_by BIGINT DEFAULT NULL COMMENT '更新人ID',
      MODIFY COLUMN created_at DATETIME(3) NOT NULL COMMENT '创建时间',
      MODIFY COLUMN updated_at DATETIME(3) NOT NULL COMMENT '更新时间';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_factor_matrix'
               AND COLUMN_NAME = 'created_by' AND DATA_TYPE = 'varchar') THEN
    ALTER TABLE t_claim_factor_matrix
      MODIFY COLUMN created_by BIGINT DEFAULT NULL COMMENT '创建人ID',
      MODIFY COLUMN updated_by BIGINT DEFAULT NULL COMMENT '更新人ID',
      MODIFY COLUMN created_at DATETIME(3) NOT NULL COMMENT '创建时间',
      MODIFY COLUMN updated_at DATETIME(3) NOT NULL COMMENT '更新时间';
  END IF;
END$$
DELIMITER ;
CALL sp_fix_audit_cols_0150();
DROP PROCEDURE IF EXISTS sp_fix_audit_cols_0150;

-- ------------------------------------------------------------
-- 3. collation 收敛：general_ci -> 0900_ai_ci（MySQL 8 最佳实践，UCA 9.0）
--    两表当前 2 行 / 0 行，重建代价可忽略。
-- ------------------------------------------------------------
DROP PROCEDURE IF EXISTS sp_fix_collation_0150;
DELIMITER $$
CREATE PROCEDURE sp_fix_collation_0150()
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_coverage_override'
               AND TABLE_COLLATION = 'utf8mb4_general_ci') THEN
    ALTER TABLE t_claim_coverage_override
      CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 't_claim_factor_matrix'
               AND TABLE_COLLATION = 'utf8mb4_general_ci') THEN
    ALTER TABLE t_claim_factor_matrix
      CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
  END IF;
END$$
DELIMITER ;
CALL sp_fix_collation_0150();
DROP PROCEDURE IF EXISTS sp_fix_collation_0150;

-- ------------------------------------------------------------
-- 4. 终态断言：任一不满足即 SIGNAL 1644（而非静默假绿）
-- ------------------------------------------------------------
-- statistics 按「索引的每个列」各出一行，复合索引会让 COUNT(*) 变成列数之和；
-- 必须先按 (table, index) 去重，否则 7 个复合索引会被算成 17~20 行而假红。
SELECT COUNT(*) INTO @idx_count_0150
FROM (
  SELECT DISTINCT TABLE_NAME, INDEX_NAME
  FROM information_schema.statistics
  WHERE TABLE_SCHEMA = @db
    AND ((TABLE_NAME = 'settle_funding_event' AND INDEX_NAME = 'idx_tenant_funding_claim')
      OR (TABLE_NAME = 'claim_decision_trace' AND INDEX_NAME = 'idx_tenant_trace_claim')
      OR (TABLE_NAME = 't_quota_transaction' AND INDEX_NAME = 'idx_tenant_quota_tx_claim')
      OR (TABLE_NAME = 't_claim_sign_track' AND INDEX_NAME = 'idx_claim_sign_track_claim')
      OR (TABLE_NAME = 't_claim_sign_batch_item' AND INDEX_NAME = 'idx_sign_item_created_case')
      OR (TABLE_NAME = 't_claim_case' AND INDEX_NAME = 'idx_tenant_plan')
      OR (TABLE_NAME = 't_claim_report' AND INDEX_NAME = 'idx_tenant_report_plan')
      OR (TABLE_NAME = 't_adj_liability' AND INDEX_NAME = 'idx_coverage'))
) AS idx_0150;

SELECT COUNT(*) INTO @bad_audit_0150
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = @db
  AND TABLE_NAME IN ('t_claim_coverage_override', 't_claim_factor_matrix')
  AND COLUMN_NAME IN ('created_by', 'updated_by', 'created_at', 'updated_at')
  AND ((COLUMN_NAME IN ('created_by', 'updated_by') AND DATA_TYPE <> 'bigint')
    OR (COLUMN_NAME IN ('created_at', 'updated_at') AND DATA_TYPE <> 'datetime'));

SELECT COUNT(*) INTO @bad_collation_0150
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = @db
  AND TABLE_NAME IN ('t_claim_coverage_override', 't_claim_factor_matrix')
  AND TABLE_COLLATION <> 'utf8mb4_0900_ai_ci';

DROP PROCEDURE IF EXISTS sp_verify_0150;
DELIMITER $$
CREATE PROCEDURE sp_verify_0150()
BEGIN
  IF @idx_count_0150 <> 8 THEN
    SIGNAL SQLSTATE '45000' SET MYSQL_ERRNO = 1644,
      MESSAGE_TEXT = '0150 FAIL: expected 8 indexes not present';
  END IF;
  IF @bad_audit_0150 <> 0 THEN
    SIGNAL SQLSTATE '45000' SET MYSQL_ERRNO = 1644,
      MESSAGE_TEXT = '0150 FAIL: audit columns still non-standard';
  END IF;
  IF @bad_collation_0150 <> 0 THEN
    SIGNAL SQLSTATE '45000' SET MYSQL_ERRNO = 1644,
      MESSAGE_TEXT = '0150 FAIL: collation still general_ci';
  END IF;
END$$
DELIMITER ;
CALL sp_verify_0150();
DROP PROCEDURE IF EXISTS sp_verify_0150;
