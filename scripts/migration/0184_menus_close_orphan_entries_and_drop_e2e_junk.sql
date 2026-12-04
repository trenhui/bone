-- ============================================================
-- 0184_menus_close_orphan_entries_and_drop_e2e_junk.sql
--
-- 目的（两件事，互不依赖，但同属「导航完整性」）：
--   1) 给三个**有页面、无入口**的孤儿页面补菜单叶子 —— 页面在路由里存在，
--      却没有任何菜单指向它，只能靠手敲 URL 才能到达：
--        /extension#/overview      扩展总览
--        /extension#/sandbox       沙箱环境
--        /commerce#/replenishments 补货管理
--   2) 清掉 5 条 E2E 测试残留菜单（name/path/permission 全是 E2E 随机串，
--      指向 /iam#/menus）。它们是测试建菜单没清理留下的，属导航污染。
--
-- 权限码：**全部复用既有码**，不新增。
--   菜单是否可见由权限码过滤决定，新码要同时补 iam_permission + iam_role_permission，
--   漏一处就是「配了不生效」；复用既有码可保证与相邻菜单完全同一条可见性规则。
--     extension:observe:read   —— 与「运行日志」同码（都是只读观测）
--     extension:plugins:read   —— 与「插件仓库」「依赖图谱」同码
--     commerce:inventory:read  —— 与「库存管理」同码（补货属库存域）
--
-- 图标：DashboardOutlined / ControlOutlined / InboxOutlined 均在 shell MENU_ICON_MAP 白名单内。
--       用白名单外的图标名会静默退化成默认图标（G37 视觉退化），不报错。
-- 号段：9718400000000000xx + tenant_idx*100，与 0134 的 9710... 错开。
-- 幂等：插入按 (tenant_id, path) NOT EXISTS；清理按精确三条件，重复执行无副作用。
-- 可逆：清理是软删（deleted=1），需要恢复时把 deleted 改回 0 即可。
-- ============================================================

USE bone;

-- ---------- 1. 孤儿页面补入口 ----------

DROP TABLE IF EXISTS tmp_menu_0184_tenants;
CREATE TABLE tmp_menu_0184_tenants (idx INT NOT NULL PRIMARY KEY, tenant_id BIGINT NOT NULL)
  ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO tmp_menu_0184_tenants (idx, tenant_id)
SELECT 0, 0 UNION ALL
SELECT ROW_NUMBER() OVER (ORDER BY id), id FROM iam_tenant WHERE deleted = 0 AND id <> 0;

-- 扩展总览：挂在「扩展管理」目录下，排在最前（order 0）
INSERT INTO iam_menu (id, tenant_id, name, parent_id, path, icon, order_no, permission, type, created_by, updated_by)
SELECT 971840000000000000 + (t.idx * 100) + 1, t.tenant_id, '扩展总览',
       (SELECT p.id FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '扩展管理'
          AND p.path IS NULL AND p.type = 0 AND p.deleted = 0),
       '/extension#/overview', 'DashboardOutlined', 0,
       'extension:observe:read', 1, NULL, NULL
FROM tmp_menu_0184_tenants t
WHERE EXISTS (
    SELECT 1 FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '扩展管理'
      AND p.path IS NULL AND p.type = 0 AND p.deleted = 0)
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu m
     WHERE m.tenant_id = t.tenant_id AND m.path = '/extension#/overview' AND m.deleted = 0);

-- 沙箱环境：排在「运行日志」（order 6）之后
INSERT INTO iam_menu (id, tenant_id, name, parent_id, path, icon, order_no, permission, type, created_by, updated_by)
SELECT 971840000000000000 + (t.idx * 100) + 2, t.tenant_id, '沙箱环境',
       (SELECT p.id FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '扩展管理'
          AND p.path IS NULL AND p.type = 0 AND p.deleted = 0),
       '/extension#/sandbox', 'ControlOutlined', 7,
       'extension:plugins:read', 1, NULL, NULL
FROM tmp_menu_0184_tenants t
WHERE EXISTS (
    SELECT 1 FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '扩展管理'
      AND p.path IS NULL AND p.type = 0 AND p.deleted = 0)
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu m
     WHERE m.tenant_id = t.tenant_id AND m.path = '/extension#/sandbox' AND m.deleted = 0);

-- 补货管理：挂在「交易管理」目录下，排在最后
INSERT INTO iam_menu (id, tenant_id, name, parent_id, path, icon, order_no, permission, type, created_by, updated_by)
SELECT 971840000000000000 + (t.idx * 100) + 3, t.tenant_id, '补货管理',
       (SELECT p.id FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '交易管理'
          AND p.path IS NULL AND p.type = 0 AND p.deleted = 0),
       '/commerce#/replenishments', 'InboxOutlined', 9,
       'commerce:inventory:read', 1, NULL, NULL
FROM tmp_menu_0184_tenants t
WHERE EXISTS (
    SELECT 1 FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '交易管理'
      AND p.path IS NULL AND p.type = 0 AND p.deleted = 0)
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu m
     WHERE m.tenant_id = t.tenant_id AND m.path = '/commerce#/replenishments' AND m.deleted = 0);

DROP TABLE IF EXISTS tmp_menu_0184_tenants;

-- ---------- 2. 清理 E2E 残留菜单 ----------
-- 三个条件同时命中才删：名称、路径、权限码都是 E2E 随机串。
-- 只按 name LIKE 'E2E%' 删是不安全的（未来可能有业务用这个前缀）。
UPDATE iam_menu
   SET deleted = 1, updated_at = NOW(3)
 WHERE deleted = 0
   AND name LIKE 'E2E%'
   AND path = '/iam#/menus'
   AND permission LIKE 'E2E%';

-- ---------- 3. 校验 ----------
DROP PROCEDURE IF EXISTS sp_verify_0184;
DELIMITER $$
CREATE PROCEDURE sp_verify_0184()
BEGIN
    DECLARE v_orphan_left INT DEFAULT 0;
    DECLARE v_new_left INT DEFAULT 0;
    DECLARE v_e2e_visible INT DEFAULT 0;
    DECLARE v_dangling INT DEFAULT 0;

    -- 三个新菜单必须有父节点（parent_id 为空说明父目录查找失败，菜单不会出现在导航里）
    SELECT COUNT(*) INTO v_dangling FROM iam_menu
     WHERE deleted = 0
       AND path IN ('/extension#/overview', '/extension#/sandbox', '/commerce#/replenishments')
       AND parent_id IS NULL;

    -- 每个存在「扩展管理」目录的租户，都应恰好有一条扩展总览
    SELECT COUNT(*) INTO v_new_left FROM iam_menu
     WHERE deleted = 0 AND path = '/extension#/overview';

    -- E2E 残留必须清零
    SELECT COUNT(*) INTO v_e2e_visible FROM iam_menu
     WHERE deleted = 0 AND name LIKE 'E2E%' AND path = '/iam#/menus' AND permission LIKE 'E2E%';

    IF v_dangling > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0184 校验失败：新增菜单未挂到父目录（parent_id 为空）';
    END IF;
    IF v_new_left = 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0184 校验失败：未插入任何孤儿页面入口，请检查父目录名称';
    END IF;
    IF v_e2e_visible > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0184 校验失败：E2E 残留菜单未清理干净';
    END IF;

    SELECT v_new_left AS orphan_entries, v_e2e_visible AS e2e_left, v_dangling AS dangling;
END$$
DELIMITER ;
CALL sp_verify_0184();
DROP PROCEDURE IF EXISTS sp_verify_0184;
