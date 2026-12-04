-- ============================================================
-- 0173_seed_procurement_catalog_menu.sql
--
-- 目的：给「采购」目录补上目录化自助采购入口：
--   · 目录自助采购 → /procurement#/catalog（权限 procurement:catalog:read）
--
-- 前置：0172 已登记 procurement:catalog:read|write 并绑定超管；
--       0100 已建立「采购」目录。
-- 号段：980000000000000200 + tenant_idx*100 + 12（接 0164 的 7-11）。
-- 幂等：按 (tenant_id, path) NOT EXISTS；重复执行无重复行。
-- 校验：sp_verify_0173 防「插 0 条但 EXIT 0」假成功与孤儿叶子。
-- ============================================================

USE bone;

DROP TABLE IF EXISTS tmp_proc_catalog_menu_tenants;
CREATE TABLE tmp_proc_catalog_menu_tenants (idx INT NOT NULL PRIMARY KEY, tenant_id BIGINT NOT NULL)
  ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO tmp_proc_catalog_menu_tenants (idx, tenant_id)
SELECT 0, 0 UNION ALL
SELECT ROW_NUMBER() OVER (ORDER BY id), id FROM iam_tenant WHERE deleted = 0 AND id <> 0;

INSERT INTO iam_menu (id, tenant_id, name, parent_id, path, icon, order_no, permission, type, created_by, updated_by)
SELECT 980000000000000200 + (t.idx * 100) + 12, t.tenant_id, '目录自助采购',
       (SELECT p.id FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '采购'
          AND p.path IS NULL AND p.type = 0 AND p.deleted = 0),
       '/procurement#/catalog', 'ShoppingOutlined', 12, 'procurement:catalog:read', 1, NULL, NULL
FROM tmp_proc_catalog_menu_tenants t
WHERE EXISTS (
    SELECT 1 FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '采购'
      AND p.path IS NULL AND p.type = 0 AND p.deleted = 0)
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu m
     WHERE m.tenant_id = t.tenant_id AND m.path = '/procurement#/catalog' AND m.deleted = 0);

DROP PROCEDURE IF EXISTS sp_verify_0173;
DELIMITER $$
CREATE PROCEDURE sp_verify_0173()
BEGIN
    DECLARE v_parent INT DEFAULT 0;
    DECLARE v_leaves INT DEFAULT 0;
    DECLARE v_orphan INT DEFAULT 0;
    SELECT COUNT(*) INTO v_parent FROM iam_menu
     WHERE name = '采购' AND path IS NULL AND type = 0 AND deleted = 0;
    SELECT COUNT(*) INTO v_leaves FROM iam_menu
     WHERE deleted = 0 AND path = '/procurement#/catalog';
    SELECT COUNT(*) INTO v_orphan FROM iam_menu
     WHERE deleted = 0 AND path = '/procurement#/catalog' AND parent_id IS NULL;
    IF v_parent = 0 OR v_leaves <> v_parent OR v_orphan <> 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0173 校验失败：目录自助采购菜单数量与采购目录不匹配或未挂父节点';
    END IF;
    SELECT v_parent AS parent_cnt, v_leaves AS leaf_cnt, v_orphan AS orphan_cnt;
END$$
DELIMITER ;
CALL sp_verify_0173();
DROP PROCEDURE IF EXISTS sp_verify_0173;

DROP TABLE IF EXISTS tmp_proc_catalog_menu_tenants;
