-- ============================================================
-- 0163_claim_gap_disposition.sql
--
-- 一句话：新增「审核缺口处置留痕」表（append-only），让「已处理 / 稍后」
--         从浏览器 sessionStorage 升级为可交接、可审计的服务端事实。
--
-- 背景（为什么必须加）
-- ----------------------------------------------------------------
-- 案件详情页的缺口由前端 reviewSignals 实时计算，处置动作原来只写本机：
--   · 换设备 / 换审核员后「稍后」状态消失，同一缺口被反复处理；
--   · 交接与质检无法回答「谁在何时把它标记为已处理、依据是什么」；
--   · 断点续办只能靠人记，缺口处理进度不可统计。
--
-- 为什么不复用既有 t_claim_task
-- ----------------------------------------------------------------
-- 任务类型受 active_key = claim_id:task_type 唯一约束，且枚举只有
-- INITIAL_REVIEW / FIX_SUPPLEMENT / SECOND_REVIEW / INSPECTION 四类。
-- 把「PIPL 同意记录缺失」「影像未核验」塞进任务：
--   · 同案多个缺口会互相阻塞唯一键（后建的插不进去）；
--   · 污染自动派单命中率与「我的待办」口径；
--   · 四类任务无法表达细粒度缺口来源。
-- 故新建独立留痕表，只记录作业状态事实，不参与派工与资金。
--
-- 形态
-- ----------------------------------------------------------------
-- append-only：每次处置新增一行，不更新历史行；
-- 当前状态 = 同一 (tenant_id, claim_id, gap_key) 下 created_at 最新的一条。
-- gap_key 由前端稳定生成（{claimId}:signal:{signalId} 或 {claimId}:check:{id}），
-- 与服务端路径 claimId 前缀校验配合，防止跨案写入。
-- 不设 CHECK 约束：disposition 值域由领域对象守，避免存量/未来新增值被 DDL 判死。
--
-- 幂等：条件建表 + 条件建索引，重复执行不报错。
-- 终态断言（fail-closed）：information_schema 强断言列数与索引存在，
-- 不靠「CREATE 没报错」判成功。
-- ============================================================

DELIMITER $$
DROP PROCEDURE IF EXISTS sp_apply_0163$$
CREATE PROCEDURE sp_apply_0163()
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_gap_disposition') THEN
        CREATE TABLE `t_claim_gap_disposition` (
          `id` bigint NOT NULL COMMENT '主键(分布式ID)',
          `tenant_id` bigint NOT NULL COMMENT '租户',
          `claim_id` bigint NOT NULL COMMENT '案件ID',
          `gap_key` varchar(128) NOT NULL COMMENT '缺口稳定标识({claimId}:signal:{id} 或 {claimId}:check:{id})',
          `gap_source` varchar(64) NOT NULL COMMENT '缺口来源码(signal id / checklist id)',
          `disposition` varchar(16) NOT NULL COMMENT '处置结论(DEFERRED/DONE)',
          `handler_id` varchar(64) NOT NULL COMMENT '处置人ID(取自已验签token)',
          `handler_role` varchar(32) DEFAULT NULL COMMENT '处置时责任岗位快照',
          `note` varchar(512) DEFAULT NULL COMMENT '处置说明/依据',
          `created_by` bigint DEFAULT NULL COMMENT '创建人ID',
          `created_at` datetime(3) NOT NULL COMMENT '处置时间',
          `updated_by` bigint DEFAULT NULL COMMENT '修改人ID',
          `updated_at` datetime(3) NOT NULL COMMENT '更新时间',
          `deleted` tinyint NOT NULL DEFAULT '0' COMMENT '软删标记',
          PRIMARY KEY (`id`),
          KEY `idx_gap_claim_key` (`tenant_id`,`claim_id`,`gap_key`,`created_at`),
          KEY `idx_gap_claim_time` (`tenant_id`,`claim_id`,`created_at`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
          COMMENT='审核缺口处置留痕(append-only)';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_gap_disposition'
                     AND index_name = 'idx_gap_claim_key') THEN
        ALTER TABLE t_claim_gap_disposition
          ADD INDEX idx_gap_claim_key (tenant_id, claim_id, gap_key, created_at);
    END IF;
END$$
DELIMITER ;

CALL sp_apply_0163();
DROP PROCEDURE IF EXISTS sp_apply_0163;

DELIMITER $$
DROP PROCEDURE IF EXISTS sp_assert_0163$$
CREATE PROCEDURE sp_assert_0163()
BEGIN
    IF (SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 't_claim_gap_disposition') <> 14 THEN
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = '0163 终态断言失败: t_claim_gap_disposition 应为 14 列';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                   WHERE table_schema = DATABASE() AND table_name = 't_claim_gap_disposition'
                     AND index_name = 'idx_gap_claim_key') THEN
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = '0163 终态断言失败: 缺少 idx_gap_claim_key';
    END IF;
END$$
DELIMITER ;

CALL sp_assert_0163();
DROP PROCEDURE IF EXISTS sp_assert_0163;
