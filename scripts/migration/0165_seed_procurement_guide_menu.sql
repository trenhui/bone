-- ============================================================
-- 0165_seed_procurement_guide_menu.sql
--
-- 目的：给「采购」目录补 1 个入口叶子「流程指引」→ /procurement#/guide。
-- 背景：流程指引页改编自 2017 采购平台操作培训材料的端到端流程/角色分工，
--       已注册前端路由并挂共享导航；补 IAM 菜单后 shell 左侧可见。
-- 前置：0100 建立「采购」目录；0099 已登记 procurement:transaction:read 并绑超管。
-- 图标：ShoppingOutlined（shell MENU_ICON_MAP 白名单内，G37 不退化）。
-- 号段：980000000000000200 + tenant_idx*100 + 6（接 0164 的 1..5 号段）。
-- 幂等：按 (tenant_id, path) NOT EXISTS；重复执行无重复行。
-- 校验：sp_verify_0165 防「插 0 条但 EXIT 0」假成功；无父目录即报错。
-- 执行：mysql --default-character-set=utf8mb4 -h <host> -u <user> -p bone < 0165_seed_procurement_guide_menu.sql
-- ============================================================

USE bone;

INSERT INTO iam_menu (id, tenant_id, name, parent_id, path, icon, order_no, permission, type, created_by, updated_by)
SELECT 980000000000000200 + (t.idx * 100) + 6, t.tenant_id, '流程指引',
       (SELECT p.id FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '采购'
          AND p.path IS NULL AND p.type = 0 AND p.deleted = 0),
       '/procurement#/guide', 'ShoppingOutlined', 12, 'procurement:transaction:read', 1, NULL, NULL
FROM (
    SELECT 0 AS idx, 0 AS tenant_id UNION ALL
    SELECT ROW_NUMBER() OVER (ORDER BY id), id FROM iam_tenant WHERE deleted = 0 AND id <> 0
) t
WHERE EXISTS (
    SELECT 1 FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '采购'
      AND p.path IS NULL AND p.type = 0 AND p.deleted = 0)
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu m
     WHERE m.tenant_id = t.tenant_id AND m.path = '/procurement#/guide' AND m.deleted = 0);

DROP PROCEDURE IF EXISTS sp_verify_0165;
DELIMITER $$
CREATE PROCEDURE sp_verify_0165()
BEGIN
    DECLARE v_parent INT DEFAULT 0;
    DECLARE v_leaves INT DEFAULT 0;
    DECLARE v_orphan INT DEFAULT 0;
    SELECT COUNT(*) INTO v_parent FROM iam_menu
     WHERE name = '采购' AND path IS NULL AND type = 0 AND deleted = 0;
    SELECT COUNT(*) INTO v_leaves FROM iam_menu
     WHERE deleted = 0 AND path = '/procurement#/guide';
    SELECT COUNT(*) INTO v_orphan FROM iam_menu
     WHERE deleted = 0 AND path = '/procurement#/guide' AND parent_id IS NULL;
    IF v_parent = 0 OR v_leaves <> v_parent OR v_orphan <> 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0165 校验失败：流程指引叶子数量与采购目录不匹配或未挂父节点';
    END IF;
    SELECT v_parent AS parent_cnt, v_leaves AS leaf_cnt, v_orphan AS orphan_cnt;
END$$
DELIMITER ;
CALL sp_verify_0165();
DROP PROCEDURE IF EXISTS sp_verify_0165;
