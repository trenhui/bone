SELECT
       id,
       settlement_no,
       claim_id,
       claim_no,
       amount,
       funding_stage,
       account_type,
       attempt,
       paid_at,
       status,
       review_first_approver,
       payee_stakeholder_id,
       payee_role,
       payee_name,
       payee_collect_type,
       payee_account_ref,
       tenant_id,
       created_at,
       updated_at,
       version
FROM settle_order
WHERE claim_id = :claimId AND
  /*bone:tenant*/
  AND deleted = 0
ORDER BY created_at DESC
LIMIT 1
