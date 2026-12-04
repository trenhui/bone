-- ============================================================
-- 0174_procurement_catalog_bundle.sql
--
-- 一句话：新增场景套餐与套餐组成表，把一组目录项按「每套数量」打包，下单时逐项取目录价。
--
-- 变更：
--   1) 建 t_proc_catalog_bundle：同租户套餐编号唯一，有效期与启用状态控制可购性；
--   2) 建 t_proc_catalog_bundle_item：引用目录项 + 每套数量，同套餐内目录项唯一；
--   3) 套餐不持有价格，避免套餐价与目录价两套真源。
--
-- 口径：DDL 与 bone-init.sql 同步；建表幂等；终态断言防假成功。
-- ============================================================

USE bone;

CREATE TABLE IF NOT EXISTS `t_proc_catalog_bundle` (
  `id`                  BIGINT          NOT NULL COMMENT '套餐主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `bundle_id`           VARCHAR(64)     NOT NULL COMMENT '套餐编号（租户内唯一）',
  `bundle_name`         VARCHAR(256)    DEFAULT NULL COMMENT '套餐名称',
  `category_id`         VARCHAR(64)     DEFAULT NULL COMMENT '适用品类ID',
  `effective_from`      DATETIME(3)     NOT NULL COMMENT '生效开始',
  `effective_to`        DATETIME(3)     DEFAULT NULL COMMENT '生效截止，NULL=长期有效',
  `active`              TINYINT(1)      NOT NULL DEFAULT 1 COMMENT '是否启用（停用不物理删除）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_catalog_bundle` (`tenant_id`,`bundle_id`),
  KEY `idx_proc_catalog_bundle_available` (`tenant_id`,`active`,`effective_from`,`effective_to`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='场景套餐（只打包目录项与数量，不持有套餐价）';

CREATE TABLE IF NOT EXISTS `t_proc_catalog_bundle_item` (
  `id`                  BIGINT          NOT NULL COMMENT '套餐组成行主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `bundle_id`           VARCHAR(64)     NOT NULL COMMENT '套餐编号',
  `catalog_id`          VARCHAR(64)     NOT NULL COMMENT '目录ID',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `quantity`            DECIMAL(19,6)   NOT NULL COMMENT '每套数量（下单时乘以套数）',
  `created_by`          BIGINT          DEFAULT NULL COMMENT '创建人ID',
  `updated_by`          BIGINT          DEFAULT NULL COMMENT '修改人ID',
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '逻辑删除',
  `version`             INT             NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_catalog_bundle_item` (`tenant_id`,`bundle_id`,`catalog_id`,`item_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='场景套餐组成（目录项 + 每套数量）';

DROP PROCEDURE IF EXISTS sp_verify_0174;
DELIMITER $$
CREATE PROCEDURE sp_verify_0174()
BEGIN
    DECLARE v_bundle_cols INT DEFAULT 0;
    DECLARE v_item_cols INT DEFAULT 0;
    DECLARE v_uk_bundle INT DEFAULT 0;
    DECLARE v_uk_item INT DEFAULT 0;
    SELECT COUNT(*) INTO v_bundle_cols FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 't_proc_catalog_bundle';
    SELECT COUNT(*) INTO v_item_cols FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 't_proc_catalog_bundle_item';
    SELECT COUNT(DISTINCT index_name) INTO v_uk_bundle FROM information_schema.statistics
     WHERE table_schema = DATABASE() AND table_name = 't_proc_catalog_bundle'
       AND index_name = 'uk_proc_catalog_bundle';
    SELECT COUNT(DISTINCT index_name) INTO v_uk_item FROM information_schema.statistics
     WHERE table_schema = DATABASE() AND table_name = 't_proc_catalog_bundle_item'
       AND index_name = 'uk_proc_catalog_bundle_item';
    IF v_bundle_cols <> 14 OR v_item_cols <> 12 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0174 校验失败：套餐表列数不符（期望 14 + 12）';
    END IF;
    IF v_uk_bundle <> 1 OR v_uk_item <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0174 校验失败：套餐表租户唯一键缺失';
    END IF;
    SELECT v_bundle_cols AS bundle_cols, v_item_cols AS item_cols,
           v_uk_bundle AS bundle_uk, v_uk_item AS item_uk;
END$$
DELIMITER ;
CALL sp_verify_0174();
DROP PROCEDURE IF EXISTS sp_verify_0174;
