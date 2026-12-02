-- ============================================================
-- 0161_settle_order_payee_snapshot.sql
--
-- 一句话：给结算单增加「建单当时决定付给谁」的只读快照——
--         出金凭证不能被事后修改的干系人明细改写。
--
-- 背景（为什么必须加）
-- ----------------------------------------------------------------
-- settle_order 原来只有 account_type（分账形态：NO_ACCOUNT/PUBLIC/PERSONAL），
-- 没有任何收款人字段。干系人明细 t_claim_stakeholder 是可变聚合：审核完成到出金之间
-- 仍可能补录/改正领款人与账号。支付时回查会取到「事后版本」，出金凭证无法回答
-- 「这一单当时按谁、按哪个账户决议」，三向对账只能靠人肉猜测。
--
-- 形态（为什么是 5 列且全部可空）
-- ----------------------------------------------------------------
--   · payee_stakeholder_id：决议来源行，可回溯当时的干系人记录；
--   · payee_role：命中哪一级角色（PAYEE/BENEFICIARY/INSURED），自证按什么口径选出；
--   · payee_name / payee_collect_type：姓名与领款类型快照，编码已归一；
--   · payee_account_ref：沿用 bank_ref 的「开户行 + 尾号」约定，不存完整卡号。
-- NULL 表示本列加入前的历史单或当时案件确实没有可受领角色。不回填历史行：
-- 当时的决议事实没有留下，编一个名字比留 NULL 危险得多。
--
-- 不改已发布脚本：0058 等已登记迁移的 sha256 记在 schema_migration_journal，
-- 改一字即 drift；本脚本只做增量，靠 journal 记账。模块内 V3 是 Flyway 形态存档，
-- 服务侧 flyway.enabled=false，当前全量结构真源是 bone-init.sql（已同步本变更）。
--
-- 终态断言（fail-closed）
-- ----------------------------------------------------------------
-- 不靠「ALTER 没报错」判成功：information_schema 强断言 5 列全部存在。
-- 不写 CHECK 约束：历史 NULL 合法，值域由应用枚举守。
-- ============================================================

ALTER TABLE settle_order
  ADD COLUMN payee_stakeholder_id BIGINT DEFAULT NULL
    COMMENT '建单时决议出的干系人行ID; NULL=历史单或无可受领角色'
  AFTER review_first_approver,
  ADD COLUMN payee_role VARCHAR(16) DEFAULT NULL
    COMMENT '命中角色受控码(PAYEE领款人/BENEFICIARY受益人/INSURED出险人); NULL=未决议'
  AFTER payee_stakeholder_id,
  ADD COLUMN payee_name VARCHAR(128) DEFAULT NULL
    COMMENT '收款人姓名快照(建单当时值, 不随干系人变更)'
  AFTER payee_role,
  ADD COLUMN payee_collect_type VARCHAR(32) DEFAULT NULL
    COMMENT '领款类型快照(person/company); 空=未登记'
  AFTER payee_name,
  ADD COLUMN payee_account_ref VARCHAR(128) DEFAULT NULL
    COMMENT '账户快照(开户行+尾号; 完整卡号已收敛为尾号); NULL=未登记'
  AFTER payee_collect_type;

-- 终态断言：IF 只能在过程上下文使用，与 0121 同款临时过程 + CALL + DROP。
DELIMITER $$
DROP PROCEDURE IF EXISTS sp_verify_0161$$
CREATE PROCEDURE sp_verify_0161()
BEGIN
    DECLARE v_missing INT DEFAULT 0;

    SELECT COUNT(*) INTO v_missing
      FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 'settle_order'
       AND column_name IN (
           'payee_stakeholder_id', 'payee_role', 'payee_name',
           'payee_collect_type', 'payee_account_ref');
    IF v_missing <> 5 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0161 terminal assert failed: settle_order payee snapshot columns missing';
    END IF;
END$$
DELIMITER ;

CALL sp_verify_0161();
DROP PROCEDURE IF EXISTS sp_verify_0161;
