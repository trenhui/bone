-- ============================================================
-- 0162_claim_stakeholder_profile.sql
--
-- 一句话：给干系人补「关系三视角 / 受益份额 / 对公主体」登记列——
--         这些是合同事实的补录，不是出金指令。
--
-- 背景（为什么必须加）
-- ----------------------------------------------------------------
-- t_claim_stakeholder 原来只有单列 relation（与被保人关系）和 collect_type
-- （个人/对公账户形态）。借鉴 TPA SaaS 的人员建模后确认三处真实缺口：
--   · 同一个人在「与出险人 / 与主被保人 / 与受益人」三种基准下关系不同，
--     单列会把这些事实压平；旧 TPA 回填脚本把 collectRelationToMainInsure /
--     benefitRelationToOutInsure 竞争写进同一列，已出现「妻子/配偶」混用。
--   · benefitPercentage 在 TPA 有值，回填时被丢弃。它是合同权利记录，
--     不落列就无法回答「多个受益人各自约定受领多少」。
--   · collectType=company 只说明走对公账户，不说明对公主体是谁。出金对账需要
--     「谁 + 哪个账户」，企业名与统一社会信用代码缺失就只能靠人肉猜。
--
-- 形态（为什么这样加）
-- ----------------------------------------------------------------
-- · 三列关系 + 五列主体身份：NOT NULL DEFAULT ''，与本项目既有列风格一致；
--   空串 = 未登记，不是「没有关系」。单列 relation 保留为兼容基线，读取时
--   新维度为空则回落它——历史 114 行一行不丢。
-- · benefit_percentage DECIMAL(5,2) NULL：NULL = 未登记，与 0% 严格区分；
--   0% 是显式声明，NULL 是「还没填」。不回填历史行：编一个份额比留空危险。
--   related_benefit_id BIGINT NULL：同案另一受益行，应用层校验不得跨案/自关联。
-- · 无 CHECK 约束：值域（0..100）由领域对象守，历史 NULL 合法，加 CHECK 会
--   把存量数据判非法；见 BenefitShare.valid() 与 ClaimParticipants 校验。
-- · 不做「按份额自动分账」：份额是合同事实，出金金额仍由理算/核赔决定。
--   不同保司口径不同，系统代算即错赔——这是写死口径的红线。
--
-- 不改已发布脚本：0101 等已记账的 sha256 记在 schema_migration_journal，
-- 改一字即 drift；本脚本只做增量，靠 journal 记账。
-- 服务侧 flyway.enabled=false，全量结构真源是 bone-init.sql（已同步本变更）。
--
-- 幂等：条件 ADD COLUMN（过程内 information_schema 判断），重复执行不报错。
-- 终态断言（fail-closed）：information_schema 强断言 10 列全部存在，
-- 不靠「ALTER 没报错」判成功。
-- ============================================================

DELIMITER $$
DROP PROCEDURE IF EXISTS sp_apply_0162$$
CREATE PROCEDURE sp_apply_0162()
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_stakeholder'
                     AND column_name = 'relation_to_insured') THEN
        ALTER TABLE t_claim_stakeholder
          ADD COLUMN relation_to_insured VARCHAR(32) NOT NULL DEFAULT ''
            COMMENT '与出险人关系(归一编码); 空=未登记' AFTER relation;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_stakeholder'
                     AND column_name = 'relation_to_applicant') THEN
        ALTER TABLE t_claim_stakeholder
          ADD COLUMN relation_to_applicant VARCHAR(32) NOT NULL DEFAULT ''
            COMMENT '与主被保人/申请人关系(归一编码); 空=未登记' AFTER relation_to_insured;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_stakeholder'
                     AND column_name = 'relation_to_beneficiary') THEN
        ALTER TABLE t_claim_stakeholder
          ADD COLUMN relation_to_beneficiary VARCHAR(32) NOT NULL DEFAULT ''
            COMMENT '与受益人关系(归一编码); 空=未登记' AFTER relation_to_applicant;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_stakeholder'
                     AND column_name = 'benefit_percentage') THEN
        ALTER TABLE t_claim_stakeholder
          ADD COLUMN benefit_percentage DECIMAL(5,2) DEFAULT NULL
            COMMENT '受益份额百分比(0..100); NULL=未登记, 与0%严格区分' AFTER relation_to_beneficiary;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_stakeholder'
                     AND column_name = 'related_benefit_id') THEN
        ALTER TABLE t_claim_stakeholder
          ADD COLUMN related_benefit_id BIGINT DEFAULT NULL
            COMMENT '关联受益行ID(同案另一受益人); NULL=不关联' AFTER benefit_percentage;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_stakeholder'
                     AND column_name = 'business_type') THEN
        ALTER TABLE t_claim_stakeholder
          ADD COLUMN business_type VARCHAR(16) NOT NULL DEFAULT ''
            COMMENT '主体类型(person/company); 空=未登记; 与collect_type分工:主体身份vs账户形态' AFTER related_benefit_id;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_stakeholder'
                     AND column_name = 'business_name') THEN
        ALTER TABLE t_claim_stakeholder
          ADD COLUMN business_name VARCHAR(128) NOT NULL DEFAULT ''
            COMMENT '对公主体企业名称; 对公必填' AFTER business_type;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_stakeholder'
                     AND column_name = 'business_license_no') THEN
        ALTER TABLE t_claim_stakeholder
          ADD COLUMN business_license_no VARCHAR(64) NOT NULL DEFAULT ''
            COMMENT '统一社会信用代码; 对公必填; 公开工商登记信息' AFTER business_name;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_stakeholder'
                     AND column_name = 'business_legal_person') THEN
        ALTER TABLE t_claim_stakeholder
          ADD COLUMN business_legal_person VARCHAR(64) NOT NULL DEFAULT ''
            COMMENT '法定代表人姓名(公开工商登记信息); 对公可空' AFTER business_license_no;
    END IF;
END$$
DELIMITER ;

CALL sp_apply_0162();
DROP PROCEDURE IF EXISTS sp_apply_0162;

DELIMITER $$
DROP PROCEDURE IF EXISTS sp_verify_0162$$
CREATE PROCEDURE sp_verify_0162()
BEGIN
    DECLARE v_missing INT DEFAULT 0;
    SELECT COUNT(*) INTO v_missing
      FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 't_claim_stakeholder'
       AND column_name IN (
           'relation_to_insured', 'relation_to_applicant', 'relation_to_beneficiary',
           'benefit_percentage', 'related_benefit_id',
           'business_type', 'business_name', 'business_license_no', 'business_legal_person');
    IF v_missing <> 9 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0162 terminal assert failed: stakeholder profile columns missing';
    END IF;
END$$
DELIMITER ;

CALL sp_verify_0162();
DROP PROCEDURE IF EXISTS sp_verify_0162;
