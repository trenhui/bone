-- 0186 智能理赔侧栏四段目录化：把「作业 / 查询 / 配置 / 治理」从前端硬编码搬进数据
--
-- 背景：理赔侧栏的这四段分组此前**只存在于前端**（bone-shell/src/utils/claimMenuGroups.ts，
--       19 条 `hash → 四空间` 硬编码）。数据侧 19 条菜单同属一个「智能理赔」目录、workspace
--       都是「理赔运营」，没有任何字段能表达「这条属于作业段还是治理段」。
--       硬编码的失败方式是「新增菜单忘了登记 → 落未分组」，而没有任何告警。
--
-- 本迁移做的事：在「智能理赔」目录下建 4 个分组目录，把 19 条菜单按 path 挂进去。
--   作业：pre-exam / review / adjust / evidence / fund / appeal / suspend / inspection
--   查询：submit / progress / case-query
--   配置：policy / quota / library
--   治理：insurers / mappings / ai-governance / analytics / sign
-- 分组依据是**语义链路**（逐单流转 / 自助查询 / 影响未来多案的配置 / 主数据与 AI 治理），
-- 不是 order_no 区间 —— 区间会随排序调整而漂移，path 不会。
--
-- 三处刻意的不变量：
--   1. 只新增目录 + 改 parent_id，**不动** name / path / permission / icon / type / workspace
--      任何一个字段，因此「哪些菜单可见、点了去哪」逐项不变，只有父子层级变了；
--   2. order_no 保持原值（1–8 / 9–11 / 12,13,15 / 16–20）。段内相对顺序因此天然不变，
--      不做重编号（重编号只会让 diff 变大、并给「排序号被谁改过」留下无意义的痕迹）；
--   3. 某个租户没有某段的菜单时**不建该段目录** —— 空目录在侧栏是一个点不开也删不掉的分组。
--      实测业务租户只有 11 条菜单，四段仍非空；但规则必须按数据判，不能假定。
--
-- 幂等性：目录按 (tenant_id, parent_id, name) 判存后再插；回填为同值覆盖。
-- 回滚：见文件末尾注释（删 4 个目录 + 从 bak_iam_menu_0186 还原 parent_id）。
--
-- 数据真源：scripts/menu/menu-classification.json 的 claimSections 段（与本节共用同一张映射表）。

SET NAMES utf8mb4;

-- ---------- 0. 备份受影响行（仅首次） ----------
CREATE TABLE IF NOT EXISTS bak_iam_menu_0186 AS SELECT * FROM iam_menu;

-- ---------- 1. 段定义（唯一真源，回填与校验都读它） ----------
DROP TEMPORARY TABLE IF EXISTS tmp_claim_section_0186;
CREATE TEMPORARY TABLE tmp_claim_section_0186 (
  path           VARCHAR(200) NOT NULL,
  section        VARCHAR(20)  NOT NULL,
  section_order  INT          NOT NULL,
  icon           VARCHAR(64)  NOT NULL,
  PRIMARY KEY (path),
  KEY idx_section (section_order)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

INSERT INTO tmp_claim_section_0186 (path, section, section_order, icon) VALUES
  ('/sclaim/claim/pre-exam',      '作业', 1, 'ThunderboltOutlined'),
  ('/sclaim/claim/review',        '作业', 1, 'ThunderboltOutlined'),
  ('/sclaim/claim/adjust',        '作业', 1, 'ThunderboltOutlined'),
  ('/sclaim/claim/evidence',      '作业', 1, 'ThunderboltOutlined'),
  ('/sclaim/claim/fund',          '作业', 1, 'ThunderboltOutlined'),
  ('/sclaim/claim/appeal',        '作业', 1, 'ThunderboltOutlined'),
  ('/sclaim/claim/suspend',       '作业', 1, 'ThunderboltOutlined'),
  ('/sclaim/claim/inspection',    '作业', 1, 'ThunderboltOutlined'),
  ('/sclaim/claim/submit',        '查询', 2, 'SearchOutlined'),
  ('/sclaim/claim/progress',      '查询', 2, 'SearchOutlined'),
  ('/sclaim/claim/case-query',    '查询', 2, 'SearchOutlined'),
  ('/sclaim/claim/policy',        '配置', 3, 'SettingOutlined'),
  ('/sclaim/claim/quota',         '配置', 3, 'SettingOutlined'),
  ('/sclaim/claim/library',       '配置', 3, 'SettingOutlined'),
  ('/sclaim/claim/insurers',      '治理', 4, 'SafetyCertificateOutlined'),
  ('/sclaim/claim/mappings',      '治理', 4, 'SafetyCertificateOutlined'),
  ('/sclaim/claim/ai-governance', '治理', 4, 'SafetyCertificateOutlined'),
  ('/sclaim/claim/analytics',     '治理', 4, 'SafetyCertificateOutlined'),
  ('/sclaim/claim/sign',          '治理', 4, 'SafetyCertificateOutlined');

-- ---------- 2. 每个租户的「智能理赔」根目录 ----------
-- 必须按**目录名**锚定，不能从叶子的 parent_id 反推：本迁移执行后叶子已挂到段目录下，
-- 反推出来的「根」会变成段目录本身，幂等判定随之失效（实测重跑报
-- `Duplicate entry '918600000000010001'` —— 正是这条被写错的第一版）。
DROP TEMPORARY TABLE IF EXISTS tmp_claim_root_0186;
CREATE TEMPORARY TABLE tmp_claim_root_0186 (
  tenant_id     BIGINT      NOT NULL,
  claim_dir_id  BIGINT      NOT NULL,
  rank_no       INT         NOT NULL AUTO_INCREMENT,
  PRIMARY KEY (tenant_id),
  KEY idx_rank (rank_no)
) ENGINE = InnoDB;

INSERT INTO tmp_claim_root_0186 (tenant_id, claim_dir_id)
SELECT d.tenant_id, MIN(d.id)
  FROM iam_menu d
 WHERE d.deleted = 0 AND d.type = 0 AND d.name = '智能理赔'
 GROUP BY d.tenant_id
 ORDER BY d.tenant_id;

-- ---------- 3. 哪些 (租户, 段) 真的需要目录 ----------
-- 只按「该租户该段存在菜单」建目录：空目录在侧栏是一个点不开也删不掉的分组。
DROP TEMPORARY TABLE IF EXISTS tmp_claim_needed_0186;
CREATE TEMPORARY TABLE tmp_claim_needed_0186 (
  tenant_id      BIGINT      NOT NULL,
  section        VARCHAR(20) NOT NULL,
  section_order  INT         NOT NULL,
  icon           VARCHAR(64) NOT NULL,
  PRIMARY KEY (tenant_id, section)
) ENGINE = InnoDB;

INSERT INTO tmp_claim_needed_0186 (tenant_id, section, section_order, icon)
SELECT DISTINCT m.tenant_id, s.section, s.section_order, s.icon
  FROM iam_menu m
  JOIN tmp_claim_section_0186 s ON s.path = m.path
 WHERE m.deleted = 0 AND m.type = 1 AND m.app_id = 'claim';

-- ---------- 4. 建段目录（幂等：按 tenant_id + parent_id + name 判存） ----------
-- id 规则与既有菜 menu id 同族：<段基址> + 租户序号 × 10000 + 段序号。
-- 选 9186 段位是因为实测该区间在活库为空（min id ≥ 920000000000000201），不会撞号；
-- 用确定性 id 而不是自增，是为了让「同一份数据在任一环境重放都得到同一批主键」——
-- 否则 E2E 里引用的 id 每台机器都不同，排查只能靠名字匹配。
INSERT INTO iam_menu (id, tenant_id, name, parent_id, path, icon, order_no, permission,
                      app_id, layer, workspace, intent_object, intent_action,
                      type, created_by, updated_by, created_at, updated_at, deleted, version)
SELECT 918600000000000000 + r.rank_no * 10000 + n.section_order,
       n.tenant_id, n.section, r.claim_dir_id, NULL, n.icon, n.section_order, NULL,
       'claim', 'L2', '理赔运营', NULL, NULL,
       0, NULL, NULL, NOW(3), NOW(3), 0, 0
  FROM tmp_claim_needed_0186 n
  JOIN tmp_claim_root_0186 r ON r.tenant_id = n.tenant_id
 WHERE NOT EXISTS (
         SELECT 1 FROM iam_menu d
          WHERE d.deleted = 0 AND d.type = 0
            AND d.tenant_id = n.tenant_id
            AND d.parent_id = r.claim_dir_id
            AND d.name = n.section);

-- ---------- 5. 把 19 条菜单挂进对应段（只改 parent_id） ----------
UPDATE iam_menu m
  JOIN tmp_claim_section_0186 s ON s.path = m.path
  JOIN iam_menu d ON d.tenant_id = m.tenant_id
                 AND d.name = s.section
                 AND d.type = 0
                 AND d.deleted = 0
                 AND d.id >= 918600000000000000
                 AND d.id <  918700000000000000
   SET m.parent_id = d.id,
       m.updated_at = NOW(3),
       m.version = m.version + 1
 WHERE m.deleted = 0 AND m.type = 1 AND m.app_id = 'claim';

-- ---------- 6. 自校验：每条理赔菜单都必须落在四段之一 ----------
-- PREPARE 不能执行 SIGNAL，故 DDL 走 PREPARE、校验走存储过程（与 0185 同款处置）。
DROP PROCEDURE IF EXISTS sp_claim_sections_0186_check;
DELIMITER $$
CREATE PROCEDURE sp_claim_sections_0186_check()
BEGIN
  DECLARE v_bad INT DEFAULT 0;
  DECLARE v_sample VARCHAR(200) DEFAULT '';

  SELECT COUNT(*) INTO v_bad
    FROM iam_menu m
    LEFT JOIN iam_menu p ON p.id = m.parent_id AND p.deleted = 0
   WHERE m.deleted = 0 AND m.type = 1 AND m.app_id = 'claim'
     AND (p.id IS NULL OR p.name NOT IN ('作业', '查询', '配置', '治理'));

  IF v_bad > 0 THEN
    SELECT GROUP_CONCAT(CONCAT(m.name, '→', IFNULL(p.name, '无父级')) ORDER BY m.id SEPARATOR ' | ')
      INTO v_sample
      FROM (SELECT id, name, parent_id FROM iam_menu
             WHERE deleted = 0 AND type = 1 AND app_id = 'claim' LIMIT 3) m
      LEFT JOIN iam_menu p ON p.id = m.parent_id AND p.deleted = 0;
    SET @msg = LEFT(CONCAT('0186 理赔菜单未归入四段=', v_bad, ' sample=', IFNULL(v_sample, '')), 120);
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = @msg;
  END IF;
END$$
DELIMITER ;

CALL sp_claim_sections_0186_check();
DROP PROCEDURE sp_claim_sections_0186_check;

-- ---------- 7. 清理与概览（执行日志留痕） ----------
DROP TEMPORARY TABLE IF EXISTS tmp_claim_section_0186;
DROP TEMPORARY TABLE IF EXISTS tmp_claim_root_0186;
DROP TEMPORARY TABLE IF EXISTS tmp_claim_needed_0186;

SELECT '0186 理赔四段目录化完成' AS stage,
       (SELECT COUNT(*) FROM iam_menu WHERE deleted = 0 AND id >= 918600000000000000
          AND id < 918700000000000000) AS section_dirs,
       (SELECT COUNT(*) FROM iam_menu WHERE deleted = 0 AND type = 1 AND app_id = 'claim') AS claim_menus,
       (SELECT COUNT(*) FROM bak_iam_menu_0186) AS backup_rows;

SELECT p.name AS section, d.tenant_id, COUNT(*) AS menus
  FROM iam_menu d
  JOIN iam_menu p ON p.id = d.parent_id AND p.deleted = 0
 WHERE d.deleted = 0 AND d.app_id = 'claim'
   AND p.name IN ('作业', '查询', '配置', '治理')
 GROUP BY p.name, d.tenant_id
 ORDER BY d.tenant_id, p.name;

-- ---------- 回滚（手工，不随迁移执行） ----------
-- DELETE FROM iam_menu WHERE id >= 918600000000000000 AND id < 918700000000000000;
-- UPDATE iam_menu m JOIN bak_iam_menu_0186 b ON b.id = m.id
--    SET m.parent_id = b.parent_id, m.version = b.version;
