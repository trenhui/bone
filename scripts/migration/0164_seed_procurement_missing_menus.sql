-- ============================================================
-- 0164_seed_procurement_missing_menus.sql
--
-- 目的：给「采购」目录补齐 5 个已实现但缺少入口的叶子：
--   · 合同人工终决 → /procurement#/contract-hitl
--   · AI 建议       → /procurement#/advisory
--   · 寻源工作台   → /procurement#/sourcing
--   · 供应商准入   → /procurement#/supplier-onboarding
--   · 风险与绩效   → /procurement#/supplier-risk
--
-- 背景：bone-procurement-app/src/App.tsx 已注册上述路由，但 0100/0102/0128/0134
--       四个菜单种子均未覆盖；ProcurementWorkbenchNav 原未挂载且 ENTRIES 不含后三项。
-- 前置：0127（contract:review:read）、0130（寻源/准入/风险绩效 7 码）、
--       0131（ai-advisory:read）已登记权限并绑超管；0100 已建立「采购」目录。
-- 图标：ShoppingOutlined（shell MENU_ICON_MAP 白名单内，G37 不退化）。
-- 号段：9800000000000002xx + tenant_idx*100（与 920/930/971 既有采购菜单号段错开）。
-- 幂等：按 (tenant_id, path) NOT EXISTS；重复执行无重复行。
-- 校验：sp_verify_0164 防「插 0 条但 EXIT 0」假成功；无父目录即报错。
-- 执行：mysql --default-character-set=utf8mb4 -h <host> -u <user> -p bone < 0164_seed_procurement_missing_menus.sql
-- ============================================================

USE bone;

-- 阶段 1：叶子定义（order_no 7-11，接在 0134 治理态 6 之后）
DROP TABLE IF EXISTS tmp_proc_missing_menu_seed;
CREATE TABLE tmp_proc_missing_menu_seed (
    seq INT NOT NULL PRIMARY KEY,
    node_name VARCHAR(200) NOT NULL,
    node_path VARCHAR(500) NOT NULL,
    node_order INT NOT NULL,
    node_perm VARCHAR(200) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO tmp_proc_missing_menu_seed (seq, node_name, node_path, node_order, node_perm) VALUES
(1, '合同人工终决', '/procurement#/contract-hitl',     7, 'procurement:contract:review:read'),
(2, 'AI 建议',       '/procurement#/advisory',          8, 'procurement:ai-advisory:read'),
(3, '寻源工作台',   '/procurement#/sourcing',          9, 'procurement:sourcing-project:write'),
(4, '供应商准入',   '/procurement#/supplier-onboarding', 10, 'procurement:qualification:read'),
(5, '风险与绩效',   '/procurement#/supplier-risk',      11, 'procurement:performance-score:read');

-- 阶段 2：目标租户（平台 0 + 所有未删除租户，沿用 0064/0100 范式）
DROP TABLE IF EXISTS tmp_proc_missing_menu_tenants;
CREATE TABLE tmp_proc_missing_menu_tenants (idx INT NOT NULL PRIMARY KEY, tenant_id BIGINT NOT NULL)
  ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO tmp_proc_missing_menu_tenants (idx, tenant_id)
SELECT 0, 0 UNION ALL
SELECT ROW_NUMBER() OVER (ORDER BY id), id FROM iam_tenant WHERE deleted = 0 AND id <> 0;

-- 阶段 3：插叶子（父节点 = 同租户的「采购」目录）
INSERT INTO iam_menu (id, tenant_id, name, parent_id, path, icon, order_no, permission, type, created_by, updated_by)
SELECT 980000000000000200 + (t.idx * 100) + s.seq, t.tenant_id, s.node_name,
       (SELECT p.id FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '采购'
          AND p.path IS NULL AND p.type = 0 AND p.deleted = 0),
       s.node_path, 'ShoppingOutlined', s.node_order, s.node_perm, 1, NULL, NULL
FROM tmp_proc_missing_menu_seed s
JOIN tmp_proc_missing_menu_tenants t
WHERE EXISTS (
    SELECT 1 FROM iam_menu p WHERE p.tenant_id = t.tenant_id AND p.name = '采购'
      AND p.path IS NULL AND p.type = 0 AND p.deleted = 0)
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu m
     WHERE m.tenant_id = t.tenant_id AND m.path = s.node_path AND m.deleted = 0);

-- 阶段 4：校验（防假成功 / 孤儿叶子）
DROP PROCEDURE IF EXISTS sp_verify_0164;
DELIMITER $$
CREATE PROCEDURE sp_verify_0164()
BEGIN
    DECLARE v_parent INT DEFAULT 0;
    DECLARE v_leaves INT DEFAULT 0;
    DECLARE v_orphan INT DEFAULT 0;
    SELECT COUNT(*) INTO v_parent FROM iam_menu
     WHERE name = '采购' AND path IS NULL AND type = 0 AND deleted = 0;
    SELECT COUNT(*) INTO v_leaves FROM iam_menu
     WHERE deleted = 0 AND path IN ('/procurement#/contract-hitl', '/procurement#/advisory',
       '/procurement#/sourcing', '/procurement#/supplier-onboarding', '/procurement#/supplier-risk');
    SELECT COUNT(*) INTO v_orphan FROM iam_menu
     WHERE deleted = 0 AND path IN ('/procurement#/contract-hitl', '/procurement#/advisory',
       '/procurement#/sourcing', '/procurement#/supplier-onboarding', '/procurement#/supplier-risk')
       AND parent_id IS NULL;
    IF v_parent = 0 OR v_leaves <> v_parent * 5 OR v_orphan <> 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = '0164 校验失败：采购叶子数量与目录不匹配或叶子未挂父节点';
    END IF;
    SELECT v_parent AS parent_cnt, v_leaves AS leaf_cnt, v_orphan AS orphan_cnt;
END$$
DELIMITER ;
CALL sp_verify_0164();
DROP PROCEDURE IF EXISTS sp_verify_0164;

DROP TABLE IF EXISTS tmp_proc_missing_menu_seed;
DROP TABLE IF EXISTS tmp_proc_missing_menu_tenants;
