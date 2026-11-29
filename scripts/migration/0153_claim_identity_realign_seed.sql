-- 存量 seed 口径修正（0073/0086 已发布不改动，避免 journal sha256 drift）。
-- 把 E2E 假名 hash 换成真实证件号，与 scripts/e2e/** 常量一致；只更新精确旧值，幂等可重跑。
-- 本脚本只做 DML，不执行 DDL；生产库执行须走数据变更审批与备份。

UPDATE t_quota_account
SET insured_id_hash = '110101199001011234'
WHERE insured_id_hash = 'e2e-insured-hash-0001';

UPDATE t_quota_change_log
SET insured_id_hash = '110101199001011234'
WHERE insured_id_hash = 'e2e-insured-hash-0001';

UPDATE t_claim_case
SET insured_id_hash = '110101199001011234'
WHERE insured_id_hash = 'e2e-insured-hash-0001';

UPDATE t_claim_report
SET insured_id_hash = '110101199001011234'
WHERE insured_id_hash = 'e2e-insured-hash-0001';

UPDATE t_claim_stakeholder
SET person_id_hash = '110101199001011234'
WHERE person_id_hash = 'e2e-insured-hash-0001';

UPDATE t_claim_policy
SET insured_snapshot = REPLACE(
  insured_snapshot, '"e2e-insured-hash-0001"', '"110101199001011234"')
WHERE insured_snapshot LIKE '%e2e-insured-hash-0001%';
