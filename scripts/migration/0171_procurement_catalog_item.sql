-- ============================================================
-- 0171_procurement_catalog_item.sql
--
-- 一句话：新增目录化自助采购项表，目录价成为自助请购的服务端唯一计价来源。
--
-- 变更：
--   1) 建 t_proc_catalog_item：同租户同目录同物料唯一；
--   2) 停用通过 active=0 表达，不做物理删除，历史请购可追溯当时目录价；
--   3) 有效期由 effective_from/effective_to 约束，effective_to 为 NULL 视为长期有效。
--
-- 口径：DDL 与 bone-init.sql 同步；建表幂等；终态断言防假成功。
-- ============================================================

USE bone;

CREATE TABLE IF NOT EXISTS `t_proc_catalog_item` (
  `id`                  BIGINT          NOT NULL COMMENT '目录项主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `catalog_id`          VARCHAR(64)     NOT NULL COMMENT '目录ID（协议目录/场景套餐）',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `item_name`           VARCHAR(256)    DEFAULT NULL COMMENT '物料名称',
  `unit`                VARCHAR(16)     DEFAULT NULL COMMENT '计量单位',
  `unit_price`          DECIMAL(19,4)   NOT NULL COMMENT '目录价（未税净价，服务端计价唯一来源）',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `vendor_party_id`     VARCHAR(64)     DEFAULT NULL COMMENT '协议供应商 partyId',
  `contract_no`         VARCHAR(64)     DEFAULT NULL COMMENT '框架合同号',
  `category_id`         VARCHAR(64)     DEFAULT NULL COMMENT '采购品类ID',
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
  UNIQUE KEY `uk_proc_catalog_item` (`tenant_id`,`catalog_id`,`item_id`),
  KEY `idx_proc_catalog_item_available` (`tenant_id`,`active`,`effective_from`,`effective_to`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='目录化自助采购项（目录价服务端唯一来源，停用不物理删除）';

DROP PROCEDURE IF EXISTS sp_verify_0171;
DELIMITER $$
CREATE PROCEDURE sp_verify_0171()
BEGIN
    DECLARE v_cols INT DEFAULT 0;
    DECLARE v_uk INT DEFAULT 0;
    SELECT COUNT(*) INTO v_cols FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_catalog_item';
    SELECT COUNT(DISTINCT index_name) INTO v_uk FROM information_schema.statistics
     WHERE table_schema = DATABASE()
       AND table_name = 't_proc_catalog_item'
       AND index_name = 'uk_proc_catalog_item';
    IF v_cols <> 20 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0171 校验失败：t_proc_catalog_item 列数不符（期望 20 列）';
    END IF;
    IF v_uk <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0171 校验失败：缺少唯一键 uk_proc_catalog_item';
    END IF;
    SELECT v_cols AS columns_count, v_uk AS unique_key_count;
END$$
DELIMITER ;
CALL sp_verify_0171();
DROP PROCEDURE IF EXISTS sp_verify_0171;
