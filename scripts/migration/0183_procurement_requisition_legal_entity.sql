-- P0 目录自动下单补齐：请购单增加法人实体
-- PO.legal_entity_id 为非空；目录来源 PR 审批后自动下单必须知道归属法人实体。
-- 为空时保持 APPROVED 转人工下单；补齐后自动下单可真实落库。

ALTER TABLE `t_proc_requisition`
  ADD COLUMN `legal_entity_id` BIGINT DEFAULT NULL COMMENT '法人实体ID（目录来源自动下单必需；为空则保持 APPROVED 人工转单）' AFTER `org_id`;
