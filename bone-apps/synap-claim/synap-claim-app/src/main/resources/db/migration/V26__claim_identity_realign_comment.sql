-- 实名存储口径：列名沿用，只更新 COMMENT；明文入库，响应由 DisplayMask 统一加星。
-- 历史 V1/V2/V16/V25 是已发布迁移，不改其正文，避免 Flyway checksum drift。
ALTER TABLE t_claim_case
  MODIFY COLUMN insured_id_hash CHAR(64) NOT NULL COMMENT '被保人真实证件号(明文入库,响应展示加星)';

ALTER TABLE t_claim_report
  MODIFY COLUMN insured_id_hash CHAR(64) NOT NULL COMMENT '被保人真实证件号(明文入库,响应展示加星)';

ALTER TABLE t_quota_account
  MODIFY COLUMN insured_id_hash CHAR(64) NOT NULL COMMENT '被保人真实证件号(明文入库,响应展示加星)';

ALTER TABLE t_quota_change_log
  MODIFY COLUMN insured_id_hash CHAR(64) NOT NULL COMMENT '被保人真实证件号(明文入库,响应展示加星)';

ALTER TABLE t_claim_policy
  MODIFY COLUMN insured_snapshot VARCHAR(4000) DEFAULT '' COMMENT '被保人清单(真实证件号数组JSON; 响应展示加星)';
