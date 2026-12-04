-- 0185 菜单归属落库：iam_menu 补五列 + 分类回填 + 自校验
--
-- 背景：iam_menu 只有 id/name/parent_id/path/icon/order_no/permission/type，没有任何归属维度。
--       「这条菜单属于哪个应用、哪一层、哪个岗位工作区」只能由 path 前缀 + 权限码在代码里推断，
--       前端因此各自维护三份映射（路由前缀白名单 / 理赔四空间 hash 表 / 九宫格磁贴），
--       漏改任一处即表现为「接口有数据、侧边栏没有」的无声故障。
--
-- 本迁移做四件事：
--   1. 加五列：app_id / layer / workspace / intent_object / intent_action（幂等，列已存在则跳过 DDL）
--   2. 加两个索引（按 workspace 分组与按 layer/app 台账的业务取数）
--   3. 按 tenant_id 逐租户回填：别名 → 菜单按 path → 目录按 name → 按钮继承父级
--   4. 自校验：type∈(0,1) 未归属数必须为 0，否则 SIGNAL 45000 中止
--
-- 数据真源：scripts/menu/menu-classification.json（118 项，含 95 条库内菜单、13 个目录、6 条别名）
-- 生成器：scripts/menu/gen-migration-0185.py
--
-- 幂等性：可重复执行。DDL 由 information_schema 判存；回填为同值覆盖。
-- 回滚：加列可 DROP；回填值可由 bak_iam_menu_0185 还原（见文件末尾注释）。
--
-- 注意：本迁移只回填归属字段，不触碰 name / parent_id / path / icon / order_no / permission /
--       type / deleted 任何一列，因此菜单树、顺序与权限边界在迁移前后逐项不变。

SET NAMES utf8mb4;

-- ---------- 0. 备份（仅首次） ----------
CREATE TABLE IF NOT EXISTS bak_iam_menu_0185 AS SELECT * FROM iam_menu;

-- ---------- 1. 加列（幂等：PREPARE 不能执行 SIGNAL，故 DDL 走 PREPARE，校验走存储过程） ----------
SET @has_app_id := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'iam_menu' AND COLUMN_NAME = 'app_id');
SET @sql := IF(@has_app_id = 0,
  'ALTER TABLE iam_menu ADD COLUMN app_id VARCHAR(64) NULL COMMENT ''归属域（iam/system/metadata/masterdata/integration/extension/generator/ai/claim/procure/commerce/expense/infra）'' AFTER permission',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_layer := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'iam_menu' AND COLUMN_NAME = 'layer');
SET @sql := IF(@has_layer = 0,
  'ALTER TABLE iam_menu ADD COLUMN layer VARCHAR(4) NULL COMMENT ''归属层级 L0 平台内核 / L1 平台能力 / L2 业务应用 / L3 应用私有'' AFTER app_id',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_ws := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'iam_menu' AND COLUMN_NAME = 'workspace');
SET @sql := IF(@has_ws = 0,
  'ALTER TABLE iam_menu ADD COLUMN workspace VARCHAR(64) NULL COMMENT ''岗位工作区（SAP Fiori Space），一个 Space 可聚合多应用功能'' AFTER layer',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_obj := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'iam_menu' AND COLUMN_NAME = 'intent_object');
SET @sql := IF(@has_obj = 0,
  'ALTER TABLE iam_menu ADD COLUMN intent_object VARCHAR(64) NULL COMMENT ''语义导航对象（C2 Intent 契约解析键）'' AFTER workspace',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_act := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'iam_menu' AND COLUMN_NAME = 'intent_action');
SET @sql := IF(@has_act = 0,
  'ALTER TABLE iam_menu ADD COLUMN intent_action VARCHAR(32) NULL COMMENT ''语义导航动作（display/list/create/approve/adjust）'' AFTER intent_object',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---------- 2. 索引（幂等） ----------
SET @has_ws_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'iam_menu' AND INDEX_NAME = 'idx_iam_menu_ws');
SET @sql := IF(@has_ws_idx = 0,
  'CREATE INDEX idx_iam_menu_ws ON iam_menu (tenant_id, workspace, type, deleted)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_cls_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'iam_menu' AND INDEX_NAME = 'idx_iam_menu_cls');
SET @sql := IF(@has_cls_idx = 0,
  'CREATE INDEX idx_iam_menu_cls ON iam_menu (tenant_id, layer, app_id, deleted)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---------- 3. 临时表：分类真源投影 ----------
DROP TABLE IF EXISTS tmp_menu_cls_0185;
CREATE TABLE tmp_menu_cls_0185 (
  path          VARCHAR(500) NOT NULL,
  name          VARCHAR(200) NOT NULL,
  layer         VARCHAR(4)   NOT NULL,
  app_id        VARCHAR(64)  NOT NULL,
  workspace     VARCHAR(64)  NOT NULL,
  intent_object VARCHAR(64)  NULL,
  intent_action VARCHAR(32)  NULL,
  PRIMARY KEY (path)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

INSERT INTO tmp_menu_cls_0185 (path, name, layer, app_id, workspace, intent_object, intent_action) VALUES
  ('/', '首页仪表盘', 'L0', 'iam', '平台治理', 'Console', 'display'),
  ('/iam#/organizations', '组织机构', 'L0', 'iam', '平台治理', 'Organization', 'display'),
  ('/iam#/accounts', '用户管理', 'L0', 'iam', '平台治理', 'User', 'list'),
  ('/iam#/roles', '角色管理', 'L0', 'iam', '平台治理', 'Role', 'list'),
  ('/iam#/permissions', '权限管理', 'L0', 'iam', '平台治理', 'Permission', 'display'),
  ('/iam#/menus', '菜单管理', 'L0', 'iam', '平台治理', 'Menu', 'display'),
  ('/iam#/apps', '应用管理', 'L0', 'iam', '平台治理', 'Application', 'display'),
  ('/iam#/tenants', '租户管理', 'L0', 'iam', '平台治理', 'Tenant', 'display'),
  ('/iam#/audit-logs', '审计日志', 'L0', 'iam', '平台治理', 'AuditLog', 'display'),
  ('/iam#/audit-settings', '审计设置', 'L0', 'iam', '平台治理', 'AuditSetting', 'display'),
  ('/system#/config', '系统配置', 'L0', 'system', '平台治理', 'SystemConfig', 'display'),
  ('/system#/alerts', '监控告警', 'L0', 'system', '平台治理', 'SystemAlert', 'display'),
  ('/system#/logs', '日志管理', 'L0', 'system', '平台治理', 'SystemLog', 'display'),
  ('/system#/k8s', 'K8s 部署', 'L0', 'system', '平台治理', 'K8sDeployment', 'display'),
  ('/system#/dict', '字典管理', 'L0', 'system', '平台治理', 'Dict', 'display'),
  ('/system#/schedule', '定时任务', 'L0', 'system', '平台治理', 'ScheduledJob', 'display'),
  ('/metadata#/apps', '建模工作台', 'L1', 'metadata', '数据治理', 'Application', 'display'),
  ('/metadata#/entities', '模型管理', 'L1', 'metadata', '数据治理', 'Entity', 'display'),
  ('/metadata#/runtime', '运行时数据', 'L1', 'metadata', '数据治理', 'EntityRecord', 'display'),
  ('/metadata#/approval-center', '审批中心', 'L1', 'metadata', '数据治理', NULL, NULL),
  ('/system#/workflow-designer', '工作流设计器', 'L1', 'system', '平台治理', NULL, NULL),
  ('/masterdata#/workbench', '域工作台', 'L1', 'masterdata', '数据治理', 'Workbench', 'display'),
  ('/masterdata#/entities', '主数据模型', 'L1', 'masterdata', '数据治理', 'Entity', 'display'),
  ('/masterdata#/fields', '字段管理', 'L1', 'masterdata', '数据治理', 'Field', 'display'),
  ('/masterdata#/categories', '分类管理', 'L1', 'masterdata', '数据治理', 'Category', 'display'),
  ('/masterdata#/templates', '模板管理', 'L1', 'masterdata', '数据治理', 'Template', 'display'),
  ('/masterdata#/records', '记录管理', 'L1', 'masterdata', '数据治理', 'Record', 'display'),
  ('/masterdata#/reference-sets', '参考数据', 'L1', 'masterdata', '数据治理', 'ReferenceSet', 'display'),
  ('/masterdata#/rules', '质量规则', 'L1', 'masterdata', '数据治理', NULL, NULL),
  ('/masterdata#/quality-results', '质量结果', 'L1', 'masterdata', '数据治理', NULL, NULL),
  ('/masterdata#/quality-issues', '质量问题', 'L1', 'masterdata', '数据治理', NULL, NULL),
  ('/masterdata#/governance', '治理看板', 'L1', 'masterdata', '数据治理', 'AiGovernance', 'display'),
  ('/masterdata#/data-standards', '数据标准', 'L1', 'masterdata', '数据治理', NULL, NULL),
  ('/masterdata#/lineage', '数据血缘', 'L1', 'masterdata', '数据治理', NULL, NULL),
  ('/integration#/connectors', '连接器管理', 'L1', 'integration', '平台能力', 'Connector', 'display'),
  ('/integration#/flows', '流程编排', 'L1', 'integration', '平台能力', 'Flow', 'display'),
  ('/integration#/monitor', '运行监控', 'L1', 'integration', '平台能力', 'FlowMonitor', 'display'),
  ('/extension#/points', '扩展点目录', 'L1', 'extension', '平台能力', 'ExtensionPoint', 'display'),
  ('/extension#/plugins', '插件仓库', 'L1', 'extension', '平台能力', 'Plugin', 'display'),
  ('/extension#/deploy', '部署管理', 'L1', 'extension', '平台能力', 'ExtensionDeploy', 'display'),
  ('/extension#/graph', '依赖图谱', 'L1', 'extension', '平台能力', 'ExtensionGraph', 'display'),
  ('/extension#/market', '低代码市场', 'L1', 'extension', '平台能力', 'ExtensionMarket', 'display'),
  ('/extension#/logs', '运行日志', 'L1', 'extension', '平台能力', 'SystemLog', 'display'),
  ('/generator#/datasources', '数据源管理', 'L1', 'generator', '研发工具', 'DataSource', 'display'),
  ('/generator#/generate', '代码生成', 'L1', 'generator', '研发工具', 'CodeGeneration', 'display'),
  ('/generator#/templates', '代码生成模板', 'L1', 'generator', '研发工具', 'Template', 'display'),
  ('/generator#/history', '生成历史', 'L1', 'generator', '研发工具', 'GenerationHistory', 'display'),
  ('/sclaim/claim/pre-exam', '初审工作台', 'L2', 'claim', '理赔运营', 'Claim', 'approve'),
  ('/sclaim/claim/review', '核赔工作台', 'L2', 'claim', '理赔运营', 'Claim', 'approve'),
  ('/sclaim/claim/adjust', '理算归因', 'L2', 'claim', '理赔运营', 'ClaimAdjustment', 'adjust'),
  ('/sclaim/claim/evidence', '材料上传', 'L2', 'claim', '理赔运营', 'ClaimEvidence', 'display'),
  ('/sclaim/claim/fund', '资金工作台', 'L2', 'claim', '理赔运营', 'ClaimFund', 'display'),
  ('/sclaim/claim/appeal', '申诉复议', 'L2', 'claim', '理赔运营', 'ClaimAppeal', 'display'),
  ('/sclaim/claim/suspend', '挂起 / 恢复', 'L2', 'claim', '理赔运营', 'ClaimSuspend', 'display'),
  ('/sclaim/claim/inspection', '后督抽检', 'L2', 'claim', '理赔运营', 'ClaimInspection', 'display'),
  ('/sclaim/claim/submit', '理赔申请', 'L2', 'claim', '理赔运营', 'ClaimSubmission', 'create'),
  ('/sclaim/claim/progress', '理赔进度', 'L2', 'claim', '理赔运营', 'ClaimProgress', 'display'),
  ('/sclaim/claim/case-query', '案件查询', 'L2', 'claim', '理赔运营', 'Claim', 'display'),
  ('/sclaim/claim/policy', '保单管理', 'L2', 'claim', '理赔运营', 'Policy', 'display'),
  ('/sclaim/claim/quota', '额度管理', 'L2', 'claim', '理赔运营', 'Quota', 'display'),
  ('/sclaim/claim/library', '基础目录库', 'L2', 'claim', '理赔运营', 'ClauseLibrary', 'display'),
  ('/sclaim/claim/insurers', '承保主体', 'L2', 'claim', '理赔运营', 'Insurer', 'display'),
  ('/sclaim/claim/mappings', '主数据映射', 'L2', 'claim', '理赔运营', 'InsurerMapping', 'display'),
  ('/sclaim/claim/ai-governance', 'AI 治理', 'L2', 'claim', '理赔运营', 'AiGovernance', 'display'),
  ('/sclaim/claim/analytics', '运营分析看板', 'L2', 'claim', '理赔运营', 'ClaimAnalytics', 'display'),
  ('/sclaim/claim/sign', '案件签收', 'L2', 'claim', '理赔运营', 'ClaimSign', 'display'),
  ('/procurement#/transactions', '交易控制台', 'L2', 'procure', '采购运营', 'PurchaseOrder', 'display'),
  ('/procurement#/suppliers', '供应商治理', 'L2', 'procure', '采购运营', 'Supplier', 'list'),
  ('/procurement#/fulfillment', '履约协同', 'L2', 'procure', '采购运营', 'Fulfillment', 'display'),
  ('/procurement#/contract-review', '合同审查披露', 'L2', 'procure', '采购运营', 'ContractReview', 'display'),
  ('/procurement#/ai-readiness', 'AI 就绪度', 'L2', 'procure', '采购运营', 'AiReadiness', 'display'),
  ('/procurement#/human-review', 'OCR 人工终决', 'L2', 'procure', '采购运营', 'HumanReview', 'approve'),
  ('/procurement#/governance', 'AI 治理状态', 'L2', 'procure', '采购运营', 'AiGovernance', 'display'),
  ('/procurement#/contract-hitl', '合同人工终决', 'L2', 'procure', '采购运营', NULL, NULL),
  ('/procurement#/advisory', 'AI 建议', 'L2', 'procure', '采购运营', NULL, NULL),
  ('/procurement#/sourcing', '寻源工作台', 'L2', 'procure', '采购运营', NULL, NULL),
  ('/procurement#/supplier-onboarding', '供应商准入', 'L2', 'procure', '采购运营', NULL, NULL),
  ('/procurement#/supplier-risk', '风险与绩效', 'L2', 'procure', '采购运营', NULL, NULL),
  ('/commerce#/orders', '订单', 'L2', 'commerce', '商务交易', 'Order', 'list'),
  ('/commerce#/payments', '支付', 'L2', 'commerce', '商务交易', 'Payment', 'display'),
  ('/commerce#/channels', '渠道', 'L2', 'commerce', '商务交易', 'Channel', 'display'),
  ('/commerce#/channel-products', '商品上架', 'L2', 'commerce', '商务交易', NULL, NULL),
  ('/commerce#/inventories', '库存', 'L2', 'commerce', '商务交易', NULL, NULL),
  ('/commerce#/channel-buyers', '买家映射', 'L2', 'commerce', '商务交易', NULL, NULL),
  ('/commerce#/broadcast-tasks', '广播任务', 'L2', 'commerce', '商务交易', NULL, NULL),
  ('/commerce#/shipments', '发货物流', 'L2', 'commerce', '商务交易', NULL, NULL),
  ('/metadata#/entities/764059967975063552/data', '费用报销单', 'L2', 'expense', '财务共享', NULL, NULL),
  ('/metadata#/entities/9250/data', '费用类别', 'L2', 'expense', '财务共享', NULL, NULL),
  ('/procurement#/guide', '流程指引', 'L2', 'procure', '采购运营', 'ProcurementGuide', 'display'),
  ('/procurement#/catalog', '目录自助采购', 'L2', 'procure', '采购运营', 'Catalog', 'display'),
  ('/extension#/overview', '扩展总览', 'L1', 'extension', '平台能力', 'ExtensionOverview', 'display'),
  ('/extension#/sandbox', '沙箱环境', 'L1', 'extension', '平台能力', 'SandboxEnvironment', 'display'),
  ('/commerce#/replenishments', '补货管理', 'L2', 'commerce', '商务交易', 'Replenishment', 'list'),
  ('/metadata#/runtime?entity=purchase_order', '采购订单', 'L2', 'procure', '采购运营', 'PurchaseOrder', 'list');

DROP TABLE IF EXISTS tmp_menu_dir_0185;
CREATE TABLE tmp_menu_dir_0185 (
  name      VARCHAR(200) NOT NULL,
  layer     VARCHAR(4)   NOT NULL,
  app_id    VARCHAR(64)  NOT NULL,
  workspace VARCHAR(64)  NOT NULL,
  PRIMARY KEY (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

INSERT INTO tmp_menu_dir_0185 (name, layer, app_id, workspace) VALUES
  ('组织与成员', 'L0', 'iam', '平台治理'),
  ('权限与角色', 'L0', 'iam', '平台治理'),
  ('安全与审计', 'L0', 'iam', '平台治理'),
  ('业务建模', 'L1', 'metadata', '数据治理'),
  ('主数据管理', 'L1', 'masterdata', '数据治理'),
  ('交易管理', 'L2', 'commerce', '商务交易'),
  ('集成管理', 'L1', 'integration', '平台能力'),
  ('扩展管理', 'L1', 'extension', '平台能力'),
  ('代码生成', 'L1', 'generator', '研发工具'),
  ('系统管理', 'L0', 'system', '平台治理'),
  ('智能理赔', 'L2', 'claim', '理赔运营'),
  ('报销系统', 'L2', 'expense', '财务共享'),
  ('采购', 'L2', 'procure', '采购运营');

DROP TABLE IF EXISTS tmp_menu_alias_0185;
CREATE TABLE tmp_menu_alias_0185 (
  src  VARCHAR(500) NOT NULL,
  dst  VARCHAR(500) NOT NULL,
  PRIMARY KEY (src)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

INSERT INTO tmp_menu_alias_0185 (src, dst) VALUES
  ('/commerce#/listings', '/commerce#/channel-products'),
  ('/commerce#/inventory', '/commerce#/inventories'),
  ('/commerce#/buyer-mappings', '/commerce#/channel-buyers'),
  ('/commerce#/broadcasts', '/commerce#/broadcast-tasks'),
  ('expense_reimbursement', '/metadata#/entities/764059967975063552/data'),
  ('expense_category', '/metadata#/entities/9250/data');

-- 别名落地：把分类表的 path 换成库内真实 path（清单按语义命名、库按资源命名）
UPDATE tmp_menu_cls_0185 c
  JOIN tmp_menu_alias_0185 a ON a.src = c.path
   SET c.path = a.dst;

-- ---------- 4. 逐租户回填 ----------
DROP PROCEDURE IF EXISTS sp_menu_cls_0185;
DELIMITER $$
CREATE PROCEDURE sp_menu_cls_0185()
BEGIN
  DECLARE v_done   INT DEFAULT 0;
  DECLARE v_tenant BIGINT;
  DECLARE cur CURSOR FOR SELECT DISTINCT tenant_id FROM iam_menu WHERE deleted = 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

  OPEN cur;
  read_loop: LOOP
    FETCH cur INTO v_tenant;
    IF v_done THEN
      LEAVE read_loop;
    END IF;

    -- 4.1 菜单：按 path 精确匹配（同租户内 path 唯一，实测重复 0）
    UPDATE iam_menu m
      JOIN tmp_menu_cls_0185 c ON c.path = m.path
       SET m.app_id        = c.app_id,
           m.layer         = c.layer,
           m.workspace     = c.workspace,
           m.intent_object = c.intent_object,
           m.intent_action = c.intent_action
     WHERE m.deleted = 0 AND m.tenant_id = v_tenant AND m.type = 1;

    -- 4.2 目录：无 path，按名称匹配（目录名就是分组语义本身）
    UPDATE iam_menu m
      JOIN tmp_menu_dir_0185 d ON d.name = m.name
       SET m.app_id    = d.app_id,
           m.layer     = d.layer,
           m.workspace = d.workspace
     WHERE m.deleted = 0 AND m.tenant_id = v_tenant AND m.type = 0;

    -- 4.3 按钮：继承父级归属。按钮不进导航，故 workspace / intent 不回填，
    --     但 app_id + layer 是「应用撤销授权后按钮级权限一并失效」的前提。
    UPDATE iam_menu b
      JOIN iam_menu p ON p.id = b.parent_id AND p.deleted = 0
       SET b.app_id = p.app_id,
           b.layer  = p.layer
     WHERE b.deleted = 0 AND b.tenant_id = v_tenant AND b.type = 2 AND b.app_id IS NULL;

    -- 4.4b 顶层按钮（parent_id 为空）按权限码前缀兜底
    --      按钮本应挂在菜单下，实测 3 个业务租户存在无父级的「工作流设计器-维护」按钮。
    --      它是 workflow 域的权限点，归属集成管理（工作流设计器在集成域）。不删数据：
    --      删掉会连带撤销该权限点，属另一件事，交由 IAM 数据治理处理。
    UPDATE iam_menu b
       SET b.app_id = 'integration', b.layer = 'L1'
     WHERE b.deleted = 0 AND b.tenant_id = v_tenant AND b.type = 2 AND b.app_id IS NULL
       AND b.permission LIKE 'workflow:%';

    -- 4.4 元数据实体页按「父目录 + 名称」兜底（仅 expense 域）
    --     费用报销单/费用类别的真实 path 是 /metadata#/entities/<实体ID>/data，而实体 ID 是
    --     租户相关的（平台租户 764059967975063552 / 9250，业务租户 9210 / 9220），
    --     path 精确匹配必然漏掉业务租户那一套。这里限定父目录名与 expense 归属，
    --     避免把任意同名元数据页误判成费用报销。
    UPDATE iam_menu m
      JOIN iam_menu p ON p.id = m.parent_id AND p.deleted = 0 AND p.name = '报销系统'
      JOIN tmp_menu_cls_0185 c ON c.name = m.name AND c.app_id = 'expense'
       SET m.app_id        = c.app_id,
           m.layer         = c.layer,
           m.workspace     = c.workspace,
           m.intent_object = c.intent_object,
           m.intent_action = c.intent_action
     WHERE m.deleted = 0 AND m.tenant_id = v_tenant AND m.type = 1 AND m.app_id IS NULL;
  END LOOP;
  CLOSE cur;
END$$
DELIMITER ;

CALL sp_menu_cls_0185();
DROP PROCEDURE sp_menu_cls_0185;

-- ---------- 5. 自校验：未归属必须为 0 ----------
DROP PROCEDURE IF EXISTS sp_menu_cls_0185_check;
DELIMITER $$
CREATE PROCEDURE sp_menu_cls_0185_check()
BEGIN
  DECLARE v_missing INT DEFAULT 0;
  DECLARE v_sample  VARCHAR(300) DEFAULT '';

  SELECT COUNT(*) INTO v_missing
    FROM iam_menu
   WHERE deleted = 0
     AND type IN (0, 1)
     AND (app_id IS NULL OR layer IS NULL OR workspace IS NULL);

  IF v_missing > 0 THEN
    SELECT GROUP_CONCAT(CONCAT(id, ':', IFNULL(path, name)) ORDER BY id SEPARATOR ' | ')
      INTO v_sample
      FROM (
        SELECT id, path, name
          FROM iam_menu
         WHERE deleted = 0
           AND type IN (0, 1)
           AND (app_id IS NULL OR layer IS NULL OR workspace IS NULL)
         ORDER BY id
         LIMIT 3
      ) t;
    -- MESSAGE_TEXT 上限 128 字符，样例截断，完整清单用下方 SELECT 复核
    SET @msg = LEFT(CONCAT('0185 unclassified=', v_missing, ' sample=', IFNULL(v_sample, '')), 120);
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = @msg;
  END IF;
END$$
DELIMITER ;

CALL sp_menu_cls_0185_check();
DROP PROCEDURE sp_menu_cls_0185_check;

-- ---------- 6. 清理临时表 ----------
DROP TABLE IF EXISTS tmp_menu_cls_0185;
DROP TABLE IF EXISTS tmp_menu_dir_0185;
DROP TABLE IF EXISTS tmp_menu_alias_0185;

-- ---------- 7. 结果概览（执行日志留痕） ----------
SELECT '0185 归属回填完成' AS stage,
       (SELECT COUNT(*) FROM iam_menu WHERE deleted = 0) AS total_rows,
       (SELECT COUNT(*) FROM iam_menu WHERE deleted = 0 AND app_id IS NOT NULL) AS classified_rows,
       (SELECT COUNT(*) FROM iam_menu WHERE deleted = 0 AND type IN (0, 1) AND app_id IS NULL) AS unclassified_nav_rows,
       (SELECT COUNT(*) FROM bak_iam_menu_0185) AS backup_rows,
       (SELECT COUNT(*) FROM iam_menu WHERE deleted = 0 AND type = 2 AND parent_id IS NULL) AS orphan_buttons;

SELECT layer, COUNT(*) AS cnt FROM iam_menu WHERE deleted = 0 AND type IN (0, 1) GROUP BY layer ORDER BY layer;
SELECT workspace, COUNT(*) AS cnt FROM iam_menu WHERE deleted = 0 AND type IN (0, 1) GROUP BY workspace ORDER BY cnt DESC;

-- ---------- 回滚（手工，不随迁移执行） ----------
-- ALTER TABLE iam_menu
--   DROP INDEX idx_iam_menu_ws,
--   DROP INDEX idx_iam_menu_cls,
--   DROP COLUMN app_id, DROP COLUMN layer, DROP COLUMN workspace,
--   DROP COLUMN intent_object, DROP COLUMN intent_action;
-- UPDATE iam_menu m JOIN bak_iam_menu_0185 b ON b.id = m.id
--    SET m.app_id = NULL, m.layer = NULL, m.workspace = NULL,
--        m.intent_object = NULL, m.intent_action = NULL;
