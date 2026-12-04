-- ============================================================
-- 0166_procurement_p2p_closure.sql
--
-- 一句话：补齐 PR→寻源→合同→PO→发货→接收→开票→付款 的交易主干。
--
-- 变更：
--   1) 请购单增加用途/资产标记/收货地址，并新增请购行表（PR 金额与数量唯一来源）；
--   2) 采购订单增加合同号、来源类型、累计收货金额（履约回写）；
--   3) 寻源项目增加来源 PR 号（PR→寻源可追溯）；
--   4) 新增合同履行（合同头 + 价格清单）、收货/退货、付款请求 7 张表。
--
-- 口径：DDL 与 bone-init.sql 同步（G39 要求新迁移建表必须并入全量基线）；
--       表结构重复执行安全（CREATE TABLE IF NOT EXISTS + 终态断言）。
-- 边界：只补结构与幂等列，不写业务数据；付款结果由内部可信入口回写，
--       Finance 验签事件接入见后续变更。
-- ============================================================

USE bone;

ALTER TABLE `t_proc_requisition`
  ADD COLUMN `purpose` VARCHAR(512) DEFAULT NULL COMMENT '采购用途/申请说明' AFTER `requester_id`,
  ADD COLUMN `asset_flag` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否资产类' AFTER `purpose`,
  ADD COLUMN `delivery_address` VARCHAR(512) DEFAULT NULL COMMENT '收货地址' AFTER `asset_flag`;

ALTER TABLE `t_proc_po`
  ADD COLUMN `contract_no` VARCHAR(64) DEFAULT NULL COMMENT '履行合同号' AFTER `pr_no`,
  ADD COLUMN `source_type` VARCHAR(32) NOT NULL DEFAULT 'DIRECT' COMMENT '来源：PR_CONVERT/CONTRACT/DIRECT' AFTER `contract_no`,
  ADD COLUMN `original_amount` DECIMAL(19,4) NOT NULL DEFAULT 0 COMMENT '原始订单金额（改单只能低于此值）' AFTER `po_amount`,
  ADD COLUMN `received_amount` DECIMAL(19,4) NOT NULL DEFAULT 0 COMMENT '累计收货金额（收货-退货）' AFTER `original_amount`;

-- 存量订单回填原始金额（original_amount 为 0 视为未初始化）
UPDATE `t_proc_po` SET `original_amount` = `po_amount` WHERE `original_amount` = 0;

ALTER TABLE `t_proc_sourcing_project`
  ADD COLUMN `pr_no` VARCHAR(64) DEFAULT NULL COMMENT '来源请购单号' AFTER `project_no`;

CREATE TABLE IF NOT EXISTS `t_proc_requisition_line` (
  `id`                  BIGINT          NOT NULL COMMENT '请购行主键（Snowflake）',
  `tenant_id`           BIGINT          NOT NULL COMMENT '租户ID',
  `requisition_id`      BIGINT          NOT NULL COMMENT '请购单主键',
  `line_no`             INT             NOT NULL COMMENT '行号（单内唯一）',
  `item_id`             VARCHAR(64)     NOT NULL COMMENT '物料ID',
  `item_name`           VARCHAR(256)    DEFAULT NULL COMMENT '物料名称',
  `quantity`            DECIMAL(19,6)   NOT NULL COMMENT '数量',
  `unit`                VARCHAR(16)     DEFAULT NULL COMMENT '计量单位',
  `net_price`           DECIMAL(19,4)   NOT NULL COMMENT '净价',
  `tax_rate`            DECIMAL(19,6)   NOT NULL DEFAULT 0 COMMENT '税率',
  `line_amount`         DECIMAL(19,4)   NOT NULL COMMENT '行金额',
  `currency`            CHAR(3)         NOT NULL COMMENT '币种 ISO-4217',
  `created_by`          BIGINT          DEFAULT NULL,
  `updated_by`          BIGINT          DEFAULT NULL,
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0,
  `version`             INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_requisition_line` (`tenant_id`,`requisition_id`,`line_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='请购行（PR 金额与数量来源）';

CREATE TABLE IF NOT EXISTS `t_proc_contract` (
  `id`                  BIGINT          NOT NULL,
  `tenant_id`           BIGINT          NOT NULL,
  `contract_no`         VARCHAR(64)     NOT NULL,
  `contract_type`       VARCHAR(32)     NOT NULL,
  `vendor_party_id`     VARCHAR(64)     NOT NULL,
  `legal_entity_id`     BIGINT          DEFAULT NULL,
  `org_id`              BIGINT          NOT NULL,
  `currency`            CHAR(3)         NOT NULL,
  `total_amount`        DECIMAL(19,4)   NOT NULL,
  `consumed_amount`     DECIMAL(19,4)   NOT NULL DEFAULT 0,
  `valid_from`          DATETIME(3)     DEFAULT NULL,
  `valid_to`            DATETIME(3)     DEFAULT NULL,
  `source_no`           VARCHAR(64)     DEFAULT NULL,
  `status`              VARCHAR(32)     NOT NULL,
  `created_by`          BIGINT          DEFAULT NULL,
  `updated_by`          BIGINT          DEFAULT NULL,
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0,
  `version`             INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_contract_no` (`tenant_id`,`contract_no`),
  KEY `idx_proc_contract_vendor_status` (`tenant_id`,`vendor_party_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='合同履行';

CREATE TABLE IF NOT EXISTS `t_proc_contract_price_item` (
  `id`                  BIGINT          NOT NULL,
  `tenant_id`           BIGINT          NOT NULL,
  `contract_id`         BIGINT          NOT NULL,
  `item_id`             VARCHAR(64)     NOT NULL,
  `item_name`           VARCHAR(256)    DEFAULT NULL,
  `unit`                VARCHAR(16)     DEFAULT NULL,
  `unit_price`          DECIMAL(19,4)   NOT NULL,
  `tax_rate`            DECIMAL(19,6)   NOT NULL DEFAULT 0,
  `currency`            CHAR(3)         NOT NULL,
  `valid_from`          DATETIME(3)     DEFAULT NULL,
  `valid_to`            DATETIME(3)     DEFAULT NULL,
  `min_qty`             DECIMAL(19,6)   DEFAULT NULL,
  `created_by`          BIGINT          DEFAULT NULL,
  `updated_by`          BIGINT          DEFAULT NULL,
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0,
  `version`             INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_proc_contract_item` (`tenant_id`,`contract_id`,`item_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='合同价格清单';

CREATE TABLE IF NOT EXISTS `t_proc_goods_receipt` (
  `id`                  BIGINT          NOT NULL,
  `tenant_id`           BIGINT          NOT NULL,
  `receipt_no`          VARCHAR(64)     NOT NULL,
  `po_no`               VARCHAR(64)     NOT NULL,
  `received_by`         VARCHAR(64)     NOT NULL,
  `receipt_date`        DATETIME(3)     DEFAULT NULL,
  `total_amount`        DECIMAL(19,4)   NOT NULL DEFAULT 0,
  `currency`            CHAR(3)         NOT NULL,
  `status`              VARCHAR(32)     NOT NULL,
  `created_by`          BIGINT          DEFAULT NULL,
  `updated_by`          BIGINT          DEFAULT NULL,
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0,
  `version`             INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_goods_receipt_no` (`tenant_id`,`receipt_no`),
  KEY `idx_proc_goods_receipt_po` (`tenant_id`,`po_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='收货确认单（GR）';

CREATE TABLE IF NOT EXISTS `t_proc_goods_receipt_line` (
  `id`                  BIGINT          NOT NULL,
  `tenant_id`           BIGINT          NOT NULL,
  `receipt_id`          BIGINT          NOT NULL,
  `line_no`             INT             NOT NULL,
  `po_line_no`          INT             NOT NULL,
  `item_id`             VARCHAR(64)     NOT NULL,
  `qty`                 DECIMAL(19,6)   NOT NULL,
  `amount`              DECIMAL(19,4)   NOT NULL,
  `created_by`          BIGINT          DEFAULT NULL,
  `updated_by`          BIGINT          DEFAULT NULL,
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0,
  `version`             INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_goods_receipt_line` (`tenant_id`,`receipt_id`,`line_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='收货行';

CREATE TABLE IF NOT EXISTS `t_proc_goods_return` (
  `id`                  BIGINT          NOT NULL,
  `tenant_id`           BIGINT          NOT NULL,
  `return_no`           VARCHAR(64)     NOT NULL,
  `po_no`               VARCHAR(64)     NOT NULL,
  `receipt_no`          VARCHAR(64)     NOT NULL,
  `po_line_no`          INT             NOT NULL,
  `item_id`             VARCHAR(64)     NOT NULL,
  `qty`                 DECIMAL(19,6)   NOT NULL,
  `amount`              DECIMAL(19,4)   NOT NULL,
  `reason`              VARCHAR(512)    DEFAULT NULL,
  `returned_by`         VARCHAR(64)     NOT NULL,
  `returned_at`         DATETIME(3)     DEFAULT NULL,
  `status`              VARCHAR(32)     NOT NULL,
  `created_by`          BIGINT          DEFAULT NULL,
  `updated_by`          BIGINT          DEFAULT NULL,
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0,
  `version`             INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_goods_return_no` (`tenant_id`,`return_no`),
  KEY `idx_proc_goods_return_po` (`tenant_id`,`po_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='退接收';

CREATE TABLE IF NOT EXISTS `t_proc_payment_request` (
  `id`                  BIGINT          NOT NULL,
  `tenant_id`           BIGINT          NOT NULL,
  `request_no`          VARCHAR(64)     NOT NULL,
  `invoice_no`          VARCHAR(64)     NOT NULL,
  `po_no`               VARCHAR(64)     DEFAULT NULL,
  `amount`              DECIMAL(19,4)   NOT NULL,
  `currency`            CHAR(3)         NOT NULL,
  `status`              VARCHAR(32)     NOT NULL,
  `finance_event_id`    VARCHAR(64)     DEFAULT NULL,
  `requested_at`        DATETIME(3)     DEFAULT NULL,
  `paid_at`             DATETIME(3)     DEFAULT NULL,
  `created_by`          BIGINT          DEFAULT NULL,
  `updated_by`          BIGINT          DEFAULT NULL,
  `created_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted`             TINYINT(1)      NOT NULL DEFAULT 0,
  `version`             INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proc_payment_request_no` (`tenant_id`,`request_no`),
  UNIQUE KEY `uk_proc_payment_request_invoice` (`tenant_id`,`invoice_no`),
  KEY `idx_proc_payment_request_po` (`tenant_id`,`po_no`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='付款请求';

-- 终态断言：防「ALTER 已存在报错但脚本 EXIT 0」与建表静默失败
DROP PROCEDURE IF EXISTS sp_verify_0166;
DELIMITER $$
CREATE PROCEDURE sp_verify_0166()
BEGIN
    DECLARE v_cols INT DEFAULT 0;
    DECLARE v_tables INT DEFAULT 0;
    SELECT COUNT(*) INTO v_cols FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND ((table_name = 't_proc_requisition' AND column_name IN ('purpose','asset_flag','delivery_address'))
         OR (table_name = 't_proc_po' AND column_name IN ('contract_no','source_type','original_amount','received_amount'))
         OR (table_name = 't_proc_sourcing_project' AND column_name = 'pr_no'));
    SELECT COUNT(*) INTO v_tables FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name IN ('t_proc_requisition_line','t_proc_contract','t_proc_contract_price_item',
                          't_proc_goods_receipt','t_proc_goods_receipt_line','t_proc_goods_return',
                          't_proc_payment_request');
    IF v_cols <> 8 OR v_tables <> 7 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0166 校验失败：列或表数量不匹配（期望 8 列 / 7 表）';
    END IF;
    SELECT v_cols AS added_columns, v_tables AS created_tables;
END$$
DELIMITER ;
CALL sp_verify_0166();
DROP PROCEDURE IF EXISTS sp_verify_0166;
