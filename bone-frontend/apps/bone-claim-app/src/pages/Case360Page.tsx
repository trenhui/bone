import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactElement } from 'react';
import {
  Alert, Button, Card, Dropdown, Empty, Input, Space, Typography, message, theme,
} from 'antd';
import { LoadingOutlined, MoreOutlined, WarningOutlined } from '@ant-design/icons';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { claimApi } from '../services/claimApi';
import { claimSearchApi, type ClaimSearchHit } from '../services/aiFeedback';
import type { ClaimWithItemsProjection } from '../services/types';
import { resolveErrorMessage } from '@bone/shared-utils';
import { ObjectPage, PageScaffold } from '@bone/ui';
import { readableLinkColor } from '../components/a11yColor';
import { ClaimReviewOverview } from '../components/ClaimReviewOverview';
import {
  EMPTY_CASE_TAB_HEALTH_STATE, mergeCaseTabHealth,
  type CaseTabHealth, type CaseTabHealthState, type CaseTabHealthStatus,
} from '../cases/caseHealth';
import { useConfirmAction } from '../hooks/useConfirmAction';
import { selectFeeItemsForReview } from '../services/reviewSignals';
import {
  CASE_TABS, CASE_TAB_META, buildCaseDeepLink, isSafeClaimId,
  parseCaseLocation, type CaseTab,
} from '../workbench/caseDeepLinks';
import {
  buildClaimMenuPath, isStandalonePath,
} from '../workbench/sclaimRoutes';
import { isEmbeddedCaseTab, renderCaseSection } from '../cases/caseSections';
import { pushRecentCase } from '../workbench/recentCases';

/** WCAG 2.2 目标尺寸：链接型按钮视觉是小号，点击区仍不得小于 24×24。 */
const A11Y_CLICK_TARGET: CSSProperties = { minWidth: 24, minHeight: 24 };

/**
 * 案件 360 —— 一个 `claimId` 贯穿 8 个环节的单一 case record（hidden 路由）。
 *
 * P1（本 change）：六个单案作业 Tab **直接渲染无壳内容组件**（见 `cases/caseSections.tsx`），
 * `claimId` 由 URL 一次传入，切换视图不跳离案件、不出现第二套页面标题或 ID 输入条。
 * `overview` 改为审核工作台（决策带/风险雷达/核对清单/结构化事实，见 `ClaimReviewOverview`），AI 结论卡仍保留在末尾；`trace`（核赔工作台）是队列型工作台而非单案视图，
 * 继续保留 P0 的深链桥（`buildCaseDeepLink` 自动带 claimId），旧作业路由也照旧可达。
 *
 * URL 契约统一为 `?claimId=&tab=`（与 useClaimIdParam 同一真源），可分享、可回退、可进通知。
 * 业界对位：Guidewire ClaimCenter / Duck Creek 把 tasks、documents、decision points、
 * event history 绑到同一 case record；Fiori 1-1-3 要求 ≤3 屏完成一次作业。
 */
export function Case360Page(): ReactElement {
  const { token } = theme.useToken();
  const location = useLocation();
  const navigate = useNavigate();
  const [, setSearchParams] = useSearchParams();
  const parsed = useMemo(() => parseCaseLocation(location.search), [location.search]);
  const { claimId, tab, tabRecovered } = parsed;

  const [rows, setRows] = useState<ClaimWithItemsProjection[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [keyword, setKeyword] = useState('');
  /** 关联历史案件：消费后端现成的跨键检索（含 insured_id_hash），不前端推断风险。 */
  const [historyHits, setHistoryHits] = useState<ClaimSearchHit[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyReload, setHistoryReload] = useState(0);
  /**
   * Tab 健康度：概览给首屏旁证，作业页亲自取数后取得对应 Tab 的口径所有权。
   * 状态与 claimId 绑定，换案件时旧角标自然失效，不需要等 effect 清理。
   */
  const [healthState, setHealthState] = useState<CaseTabHealthState>(EMPTY_CASE_TAB_HEALTH_STATE);
  const tabHealth = healthState.claimId === claimId ? healthState.health : {};
  const mergeHealth = useCallback((patch: CaseTabHealth, source: 'overview' | 'section') => {
    setHealthState((prev) => mergeCaseTabHealth(prev, claimId, patch, source));
  }, [claimId]);
  const handleDataHealthChange = useCallback(
    (next: CaseTabHealth) => mergeHealth(next, 'overview'),
    [mergeHealth],
  );
  const handleSectionHealthChange = useCallback(
    (tab: CaseTab, status: CaseTabHealthStatus) => mergeHealth({ [tab]: status }, 'section'),
    [mergeHealth],
  );
  /** 写动作成功后自增，触发案件详情重新拉取（同意状态、挂起状态等即时回写）。 */
  const [reloadKey, setReloadKey] = useState(0);
  const confirmAction = useConfirmAction();

  useEffect(() => {
    if (!claimId) {
      setRows([]);
      setError(null);
      setNotFound(false);
      return;
    }
    pushRecentCase(claimId, tab);
    let alive = true;
    setLoading(true);
    setError(null);
    setNotFound(false);
    claimApi.detail(claimId)
      .then((res) => {
        if (!alive) return;
        if (res?.code !== 200) {
          setError(res?.message ?? '案件详情返回异常');
          setRows([]);
          return;
        }
        const list = res.data ?? [];
        setRows(list);
        setNotFound(list.length === 0);
      })
      .catch((err) => {
        if (!alive) return;
        // 区分「查无此案」与「系统故障」：404 是服务端答复，不该报成加载失败。
        const text = resolveErrorMessage(err, '案件详情加载失败');
        setNotFound(/404|不存在|未找到|not found/i.test(text));
        setError(text);
        setRows([]);
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [claimId, tab, reloadKey]);

  /** 撤回同意：高危合规动作——先二次确认并明示"不可在本系统撤销"，成功后刷新案件详情。 */
  const handleRevokeConsent = useCallback(() => {
    if (!claimId) return;
    confirmAction({
      title: '确认撤回个人信息处理同意？',
      content:
        '依据 PIPL 第 15 条，撤回后本系统对该案件分配/初审/核赔/复核/自动通过等处理动作将被拒绝（422）；'
        + '本系统内不可撤销，重新处理须由上游重新采集并签发新同意记录号。请确认已完成合规处置。',
      okText: '确认撤回',
      onOk: async () => {
        try {
          const res = await claimApi.revokeConsent(claimId);
          if (res?.code !== 200) {
            message.error(res?.message ?? '撤回失败，请重试');
            return;
          }
          const already = res.data === false;
          message.success(already ? '该案件此前已撤回同意' : '已撤回同意，后续处理动作将被拒绝');
          setReloadKey((k) => k + 1);
        } catch (err) {
          message.error(resolveErrorMessage(err, '撤回同意失败，请重试'));
        }
      },
    });
  }, [claimId, confirmAction]);

  const changeTab = useCallback((next: string) => {
    setSearchParams({ claimId: claimId ?? '', tab: next });
    /*
      切视图后把视线拉回内容顶部，并把焦点交给新面板：
      「去核对」按钮在页面中段，不重置滚动会让用户落到新 Tab 的中途；
      键盘/读屏用户也需要明确知道内容已替换，而不是停在已卸载的按钮上。
    */
    window.requestAnimationFrame(() => {
      document.querySelector('.ant-tabs-nav')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      const panel = document.querySelector<HTMLElement>('.ant-tabs-tabpane-active');
      if (panel) {
        panel.tabIndex = -1;
        panel.focus?.({ preventScroll: true });
      }
    });
  }, [claimId, setSearchParams]);

  /**
   * 离开案件页的统一出口。
   *
   * <p>独立详情页（`/sclaim/claim/detail`）只注册了详情路由，没有 shell 与兜底路由：
   * 直接 `navigate('/workbench')` / `navigate('/audit')` / `navigate('/case')` 会命中空路由，
   * 表现为整页白屏。独立模式下改为整页跳转到带 basename 的菜单路径，交给 shell 接管；
   * 内嵌模式仍走 SPA 路由，保持不刷新页面。
   */
  const goInternal = useCallback((internalPath: string) => {
    if (isStandalonePath(window.location.pathname)) {
      window.location.assign(buildClaimMenuPath(internalPath));
      return;
    }
    navigate(internalPath);
  }, [navigate]);

  const openQuick = useCallback(() => {
    const id = keyword.trim();
    if (!isSafeClaimId(id)) {
      message.warning('案件 ID 只支持数字、字母、短横线与下划线（≤64 位）');
      return;
    }
    setSearchParams({ claimId: id, tab: 'overview' });
  }, [keyword, setSearchParams]);

  const copyLink = useCallback(() => {
    if (!navigator.clipboard) {
      message.warning('当前环境不支持剪贴板，请直接复制地址栏链接');
      return;
    }
    navigator.clipboard.writeText(window.location.href)
      .then(() => message.success('案件深链已复制，可直接分享或贴进客服工单'))
      .catch(() => message.warning('复制失败，请手动复制地址栏链接'));
  }, []);

  const head = rows[0];

  /**
   * 同被保人历史案件：服务端按案件 ID 关联，证件号不出后端、前端也不持有。
   * matchedKey 是后端受控分类码，不是 PII。
   */
  useEffect(() => {
    if (!claimId) {
      setHistoryHits([]);
      setHistoryLoading(false);
      setHistoryError(null);
      return;
    }
    let alive = true;
    setHistoryLoading(true);
    setHistoryError(null);
    claimSearchApi.relatedCases(claimId)
      .then((res) => {
        if (!alive) return;
        if (res?.code !== 200) {
          setHistoryError(res?.message ?? '关联历史案件检索失败');
          setHistoryHits([]);
          return;
        }
        setHistoryHits((res.data ?? []).filter((h) => String(h.claimId) !== String(claimId)));
      })
      .catch((err) => {
        if (!alive) return;
        setHistoryError(resolveErrorMessage(err, '关联历史案件检索失败'));
        setHistoryHits([]);
      })
      .finally(() => { if (alive) setHistoryLoading(false); });
    return () => { alive = false; };
  }, [claimId, historyReload]);


  /**
   * 费用明细：后端按「每明细一行」扁平投影，无明细时 itemId 为 null。
   * 金额一律走 MoneyText，缺值不伪装成 0。
   */
  /** 签收占位行不是医疗费用：有真实费用时排除它，只有占位行时保留并标记为待补录。 */
  const allFeeItems = useMemo(() => rows.filter((r) => r.itemId != null), [rows]);
  const feeView = useMemo(() => selectFeeItemsForReview(allFeeItems), [allFeeItems]);
  const feeItems = feeView.items;
  const feeAmountSum = useMemo(
    () => feeItems.reduce((sum, r) => sum + Number(r.itemAmount ?? 0), 0),
    [feeItems],
  );
  const feeValidSum = useMemo(
    () => feeItems.reduce((sum, r) => sum + Number(r.itemValidAmount ?? 0), 0),
    [feeItems],
  );
  /** 是否至少有一行核定金额：全为 null 时合计必须显示「未核定」，不能合计成 ¥0.00。 */
  const feeValidKnown = useMemo(() => feeItems.some((r) => r.itemValidAmount != null), [feeItems]);
  /** 单次渲染只取一次「现在」，避免同一屏不同项跨秒判定不一致。 */
  const now = Date.now();
  const slaOverdue = head?.slaDueAt ? new Date(head.slaDueAt).getTime() < now : false;
  const legalOverdue = head?.legalDueAt ? new Date(head.legalDueAt).getTime() < now : false;
  const amountMismatch = head != null && feeItems.length > 0
    && Math.abs(feeAmountSum - Number(head.claimAmount ?? 0)) > 0.01;
  const validMismatch = head != null && head.approvedAmount != null && feeValidKnown
    && Math.abs(feeValidSum - Number(head.approvedAmount)) > 0.01;

  if (!claimId) {
    return (
      <div style={{ padding: '16px 20px 32px' }}>
        <PageScaffold title="案件 360" subtitle="一个 claimId 看全材料、理算、资金、申诉与决策轨迹">
          <Card size="small">
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="尚未选择案件" />
            <Space style={{ marginTop: 12, justifyContent: 'center', width: '100%' }}>
              <Input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onPressEnter={openQuick}
                placeholder="输入案件 ID"
                aria-label="案件 ID"
                allowClear
                style={{ width: 260 }}
              />
              <Button type="primary" onClick={openQuick}>打开案件</Button>
              <Button onClick={() => goInternal('/workbench')}>返回我的工作台</Button>
            </Space>
          </Card>
        </PageScaffold>
      </div>
    );
  }

  /**
   * 只对已知异常/读取中显示角标；未取数的 Tab 不画「健康」绿点，避免假绿。
   *
   * <p>这里刻意**不用 useCallback**：本函数位于 `if (!claimId) return` 之后，
   * 用 hook 会违反「hooks 顺序恒定」（eslint react-hooks/rules-of-hooks 直接报错），
   * 真出问题时的表现是「有/无 claimId 两种渲染路径下 hook 数量不同」而崩溃。
   * 函数体只做几次查表与 JSX 构造，包一层 useCallback 也没有收益。
   */
  const tabLabel = (key: CaseTab): ReactElement => {
    const label = CASE_TAB_META[key].label;
    const health = tabHealth[key];
    if (!health || health === 'ok') return <span>{label}</span>;
    const failed = health === 'error';
    const hint = failed ? '数据加载失败，相关内容不可判断' : '数据读取中';
    return (
      <span>
        {label}
        <span
          role="img"
          aria-label={hint}
          title={hint}
          style={{
            marginLeft: 5,
            color: failed ? token.colorErrorActive : token.colorTextSecondary,
            fontSize: 11,
          }}
        >
          {failed ? <WarningOutlined /> : <LoadingOutlined />}
        </span>
      </span>
    );
  };

  const tabItems = CASE_TABS.map((key: CaseTab) => {
    const meta = CASE_TAB_META[key];
    if (key === 'overview') {
      return {
        key,
        label: tabLabel(key),
        children: (
          <ClaimReviewOverview
            claimId={claimId}
            head={head}
            feeItems={feeItems}
            hiddenPlaceholders={feeView.hiddenPlaceholders}
            placeholderOnly={feeView.placeholderOnly}
            feeAmountSum={feeAmountSum}
            feeValidSum={feeValidSum}
            feeValidKnown={feeValidKnown}
            amountMismatch={amountMismatch}
            validMismatch={validMismatch}
            slaOverdue={slaOverdue}
            legalOverdue={legalOverdue}
            loading={loading}
            error={error}
            notFound={notFound}
            historyHits={historyHits}
            historyLoading={historyLoading}
            historyError={historyError}
            onHistoryRetry={() => setHistoryReload((n) => n + 1)}
            onCaseRetry={() => setReloadKey((n) => n + 1)}
            onDataHealthChange={handleDataHealthChange}
            onNavigateTab={changeTab}
            onNavigateCase={(id) => {
              const link = buildCaseDeepLink(id);
              if (link) goInternal(link);
            }}
            onRevokeConsent={handleRevokeConsent}
          />
        ),
      };
    }
    // 六个单案作业视图：同一 claimId 直接内嵌，不再跳离案件、不再手输 ID。
    if (isEmbeddedCaseTab(key)) {
      return {
        key,
        label: tabLabel(key),
        children: (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Typography.Text type="secondary">
              当前案件 {claimId} · {meta.description}（案件上下文已带入，无需再输入 ID）
            </Typography.Text>
            {meta.guarded ? (
              <Alert
                type="warning"
                showIcon
                message="该环节承载受保护动作"
                description="资金、FRAUD 挂起恢复、后督 DIFF 必须逐案人工终审，禁批量、禁自动采纳。"
              />
            ) : null}
            {renderCaseSection(key, claimId, (status) => handleSectionHealthChange(key, status))}
          </Space>
        ),
      };
    }
    // trace（队列型核赔工作台）保留既有深链桥：它不是单案视图，不做假内聚。
    return {
      key,
      label: tabLabel(key),
      children: (
        <Card size="small" title={`${meta.label} · 案件 ${claimId}`}>
          <Space direction="vertical" size="middle">
            <Typography.Text>{meta.description}</Typography.Text>
            <Alert
              type="info"
              showIcon
              message="队列型工作台：带着案件上下文前往核赔工作台"
              description="该环节面向待办队列而非单一案件，保留独立工作台入口；点击后目标页会自动带上 claimId，不必再手输。"
            />
            {meta.guarded ? (
              <Alert type="warning" showIcon message="该环节承载受保护动作" description="资金、FRAUD 挂起恢复、后督 DIFF 必须逐案人工终审，禁批量、禁自动采纳。" />
            ) : null}
            <Button
              type="primary"
              onClick={() => {
                const link = buildCaseDeepLink(claimId, key);
                if (link) goInternal(link);
              }}
            >
              带着案件上下文前往「{meta.label}」
            </Button>
            <Button type="link" size="small" style={A11Y_CLICK_TARGET} onClick={() => goInternal('/workbench')}>返回我的工作台</Button>
          </Space>
        </Card>
      ),
    };
  });

  return (
    /* 暗色实拍：PageHeader 在卡片外，若页面根仍用亮色 body 底，白字会落在浅底上。 */
    <div className="case360-page" style={{ padding: '16px 20px 32px', background: token.colorBgLayout, minHeight: '100vh' }}>
      <style>{`
        /* WCAG AA：antd 默认激活 Tab 用 #1677ff，14px 下仅 3.7:1 */
        .case360-page .ant-tabs .ant-tabs-tab.ant-tabs-tab-active .ant-tabs-tab-btn {
          color: ${readableLinkColor(token.colorBgContainer)} !important;
        }
      `}</style>
      {tabRecovered ? (
        <Alert type="warning" showIcon message="链接中的 tab 未登记，已回退到「概览」" description="不使用未知值跳转，避免落到非预期页面。" style={{ marginBottom: 12 }} />
      ) : null}
      <ObjectPage
        title="案件 360"
        /* 标题只放菜单名，案号移到副标题并设为可复制：18 位数字塞进标题会折行，
           且标题必须与 IAM 菜单名逐字一致（PageScaffold 约定）。 */
        subtitle={
          <Space size={4} wrap>
            <span>案号</span>
            <Typography.Text copyable code style={{ fontSize: 12 }}>
              {claimId}
            </Typography.Text>
            <span>· 当前视图：{CASE_TAB_META[tab].label}</span>
          </Space>
        }
        /* 回溯走应用内路由，不用 <a href>：微应用在 qiankun 下整页刷新会丢上下文。 */
        onBack={() => goInternal('/workbench')}
        backLabel="我的工作台"
        actions={
          /* 审计/打印/深链是低频工具，收进「更多」；真正的作业主操作由概览内的「下一步」卡承担。 */
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'audit', label: '审计时间线', onClick: () => goInternal(`/audit?claimId=${encodeURIComponent(claimId)}`) },
                { key: 'print', label: '打印当前视图', onClick: () => window.print() },
                { key: 'link', label: '复制深链', onClick: copyLink },
              ],
            }}
          >
            <Button icon={<MoreOutlined />} aria-label="更多工具（审计时间线 / 打印当前视图 / 复制深链）">
              更多
            </Button>
          </Dropdown>
        }
        tabsLabel="案件 360 视图"
        tabs={tabItems.map((item) => ({ key: item.key, label: item.label, content: item.children }))}
        activeTab={tab}
        onTabChange={changeTab}
      />
    </div>
  );
}
