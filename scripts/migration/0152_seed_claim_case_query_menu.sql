-- 0152_seed_claim_case_query_menu.sql
--
-- 一句话：把「案件查询」(/sclaim/claim/case-query) 从 hidden 速查页提升为正式侧栏菜单，
--        接入「查询」分组，落在 /progress(10) 之后、/policy 之前。
--
-- 背景（为什么必须同提交改 routes.tsx / claimMenuGroups / shell 图标白名单）
-- ----------------------------------------------------------------
-- 2026-11-25 灵活查询上线时，该页刻意 hidden：只由所有菜单页右下角「案件速查」按钮进入，
-- 不占 IAM 菜单。实际使用中这是跨案检索的高频入口，藏在按钮里等于「功能不可达」。
-- scripts/e2e/ui/claim-single-nav-probe.mjs 对 IAM 菜单 ↔ routes.tsx 做双向全等断言：
--   · 页面有路由而菜单无入口 ⇒「功能不可达」；· 菜单有而路由无 ⇒「幽灵菜单」；
--   · 菜单名逐字一致；· order_no 顺序 = routes.tsx 声明顺序。
-- 故本脚本与 routes.tsx（去 hidden 并挪到 /progress 之后）/ claimMenuGroups.ts（登记查询组）/ 图标白名单同提交。
--
-- 口径（与 0136 / 0143 完全一致）
-- ----------------------------------------------------------------
--   · 目录定位 = 有「智能理赔」目录（type=0、path NULL）的每个租户；
--   · id = 目录 id + 30（+27/+28 治理、+29 签收已占用，+30 核对空闲）；
--   · order_no = 11：/progress=10 之后的槽位。为避免重排既有菜单，仅把 /policy
--     从 11 移到 12（0093 撤下 hidden /plan 后空出的槽位，实测无 deleted=0 占用）；
--   · permission = claim:claims:read（GET /api/v1/claims/query 后端读码）；
--   · icon = SearchOutlined（同批加入 bone-shell MENU_ICON_MAP 白名单，否则静默降级为默认图标）。
--
-- 幂等：同租户同 path 已存在则跳过 INSERT；/policy 已不在 11 则跳过 UPDATE。
-- 终态断言由存储过程 SIGNAL(1644) 把关（PREPARE 不能 SIGNAL）。

USE bone;

DROP TEMPORARY TABLE IF EXISTS tmp_claim_dir_0152;
CREATE TEMPORARY TABLE tmp_claim_dir_0152 (
    tenant_id BIGINT NOT NULL,
    dir_id    BIGINT NOT NULL,
    PRIMARY KEY (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO tmp_claim_dir_0152 (tenant_id, dir_id)
SELECT tenant_id, MIN(id)
  FROM iam_menu
 WHERE name = '智能理赔' AND path IS NULL AND type = 0 AND deleted = 0
 GROUP BY tenant_id;

-- 快照当前理赔菜单 order_no：MySQL 不允许 UPDATE iam_menu 时从同一张表子查询，
-- 故用临时表判断 12 号槽位是否空闲。
DROP TEMPORARY TABLE IF EXISTS tmp_claim_orders_0152;
CREATE TEMPORARY TABLE tmp_claim_orders_0152 (
    tenant_id BIGINT NOT NULL,
    path      VARCHAR(512) NOT NULL,
    order_no  INT NOT NULL,
    PRIMARY KEY (tenant_id, path)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO tmp_claim_orders_0152 (tenant_id, path, order_no)
SELECT m.tenant_id, m.path, m.order_no
  FROM iam_menu m
  JOIN tmp_claim_dir_0152 d ON d.tenant_id = m.tenant_id
 WHERE m.deleted = 0 AND m.path IS NOT NULL AND m.path LIKE '/sclaim/claim/%';

-- ① 保单管理让位：11 → 12（仅当 12 号槽位确无其它可见菜单）。
UPDATE iam_menu m
  JOIN tmp_claim_dir_0152 d ON d.tenant_id = m.tenant_id
  LEFT JOIN tmp_claim_orders_0152 c
         ON c.tenant_id = m.tenant_id AND c.order_no = 12
   SET m.order_no = 12
 WHERE m.path = '/sclaim/claim/policy'
   AND m.deleted = 0 AND m.order_no = 11
   AND c.path IS NULL;

-- ② 新菜单占 11 号槽位。
INSERT INTO iam_menu
    (id, tenant_id, name, parent_id, path, icon, order_no, permission, type, created_by, updated_by)
SELECT d.dir_id + 30, d.tenant_id, '案件查询', d.dir_id, '/sclaim/claim/case-query',
       'SearchOutlined', 11, 'claim:claims:read', 1, NULL, NULL
  FROM tmp_claim_dir_0152 d
 WHERE NOT EXISTS (
    SELECT 1 FROM iam_menu m
     WHERE m.tenant_id = d.tenant_id AND m.path = '/sclaim/claim/case-query' AND m.deleted = 0
 );

DROP TEMPORARY TABLE IF EXISTS tmp_claim_orders_0152;
DROP TEMPORARY TABLE IF EXISTS tmp_claim_dir_0152;

-- 终态断言：新菜单字段与 routes.tsx 一致、保单管理已让位、无同租户重复 path。
SELECT COUNT(*) INTO @cq_menu_count
FROM iam_menu m
WHERE m.deleted = 0 AND m.type = 1 AND m.path = '/sclaim/claim/case-query'
  AND m.name = '案件查询' AND m.order_no = 11
  AND m.permission = 'claim:claims:read' AND m.icon = 'SearchOutlined'
  AND m.tenant_id IN (0, 1001);

SELECT COUNT(*) INTO @policy_shifted
FROM iam_menu m
WHERE m.deleted = 0 AND m.path = '/sclaim/claim/policy' AND m.order_no = 12
  AND m.tenant_id IN (0, 1001);

SELECT COUNT(*) INTO @cq_duplicate
FROM (
    SELECT tenant_id FROM iam_menu
     WHERE deleted = 0 AND path = '/sclaim/claim/case-query'
     GROUP BY tenant_id HAVING COUNT(*) > 1
) x;

DROP PROCEDURE IF EXISTS sp_verify_0152;
DELIMITER $$
CREATE PROCEDURE sp_verify_0152()
BEGIN
  IF @cq_menu_count < 1 OR @policy_shifted < 1 OR @cq_duplicate > 0 THEN
    SIGNAL SQLSTATE '45000' SET MYSQL_ERRNO = 1644,
      MESSAGE_TEXT = '0152 verify failed: case-query menu missing or order drift';
  END IF;
END$$
DELIMITER ;
CALL sp_verify_0152();
DROP PROCEDURE IF EXISTS sp_verify_0152;
