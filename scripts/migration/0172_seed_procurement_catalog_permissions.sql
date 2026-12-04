-- ============================================================
-- 0172_seed_procurement_catalog_permissions.sql
--
-- 目的：为目录化自助采购登记权限码并绑定超管（role 1）：
--   · 目录项维护与可购清单：procurement:catalog:read / write
--   · 自助请购沿用 procurement:requisition:write（0099 已登记），不重复造码。
--
-- 号段：iam_permission 用 920000000000000009-010；role_permission 用
--       920000000000000109-110（接 0099/0101 已用 001-008 / 101-108）。
-- sort_order 822-823：接履约 820-821 之后。
-- 幂等：INSERT 带 NOT EXISTS（permission 按 code；role_permission 按 (role_id, permission_id)）。
-- 校验：sp_verify_0172 防「插 0 条但 EXIT 0」假成功。
-- ============================================================

USE bone;

INSERT INTO iam_permission (id, code, name, resource_type, resource_path, action, type, sort_order, description)
SELECT * FROM (
    SELECT 920000000000000009 AS id, 'procurement:catalog:read' AS code, '采购-目录读' AS name,
           'procurement' AS resource_type, 'catalog' AS resource_path, 'read' AS action,
           'OPERATION' AS type, 822 AS sort_order, '协议价目录与可购清单查看' AS description
    UNION ALL SELECT 920000000000000010, 'procurement:catalog:write', '采购-目录写',
           'procurement', 'catalog', 'write', 'OPERATION', 823,
           '目录项新增/停用与目录化自助请购'
) AS new_codes
WHERE NOT EXISTS (SELECT 1 FROM iam_permission p WHERE p.code = new_codes.code);

INSERT INTO iam_role_permission (id, role_id, permission_id)
SELECT * FROM (
    SELECT 920000000000000109 AS id, 1 AS role_id, 920000000000000009 AS permission_id
    UNION ALL SELECT 920000000000000110, 1, 920000000000000010
) AS new_bindings
WHERE NOT EXISTS (
    SELECT 1 FROM iam_role_permission rp
     WHERE rp.role_id = new_bindings.role_id
       AND rp.permission_id = new_bindings.permission_id
);

DROP PROCEDURE IF EXISTS sp_verify_0172;
DELIMITER $$
CREATE PROCEDURE sp_verify_0172()
BEGIN
    DECLARE v_perm INT DEFAULT 0;
    DECLARE v_bind INT DEFAULT 0;
    SELECT COUNT(*) INTO v_perm FROM iam_permission
     WHERE code IN ('procurement:catalog:read', 'procurement:catalog:write');
    SELECT COUNT(*) INTO v_bind FROM iam_role_permission
     WHERE role_id = 1
       AND permission_id IN (920000000000000009, 920000000000000010);
    IF v_perm <> 2 OR v_bind <> 2 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0172 校验失败：目录权限码或超管绑定缺失（期望 2 + 2）';
    END IF;
    SELECT v_perm AS permission_cnt, v_bind AS binding_cnt;
END$$
DELIMITER ;
CALL sp_verify_0172();
DROP PROCEDURE IF EXISTS sp_verify_0172;
