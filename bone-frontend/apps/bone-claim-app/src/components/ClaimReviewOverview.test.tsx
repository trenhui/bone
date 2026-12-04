import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdjustmentResult, ClaimWithItemsProjection } from '../services/types';
import { claimApi } from '../services/claimApi';
import { ClaimReviewOverview, type ClaimReviewOverviewProps } from './ClaimReviewOverview';

const ok = (data: unknown) => Promise.resolve({ code: 200, message: 'ok', data });

const emptyItem = {
  itemId: null, itemName: null, itemCode: null, itemCategory: null,
  itemQuantity: null, itemUnitPrice: null, itemAmount: null, itemValidAmount: null,
  itemFeeCode: null, itemSocialFlag: null, itemMedicalType: null,
  itemPoolingAmount: null, itemSelfPay1: null, itemSelfPay2: null,
  itemSelfPayC: null, itemThirdPartyPaid: null, itemInvalidAmount: null,
  invoiceDate: null, hospitalCode: null, diagnosisCode: null, itemDepartment: null,
};

const head: ClaimWithItemsProjection = {
  ...emptyItem,
  claimId: '266400019001', claimNo: '266400019001', reportId: 'r', reportNo: 'RP-1',
  policyNo: '890000029275', planId: 'PLAN', insuredIdHash: 'masked',
  consentRecordId: null, consentWithdrawnFlag: 0,
  claimType: 'OUTPATIENT', status: 'PRE_EXAMINED', externalStatus: 'REVIEWING',
  stage: 'PRE_EXAM', hangUpStatus: 0, invoiceCode: '', invoiceNo: '102225Z',
  outInsureTime: '2026-04-10T07:58:12Z', sourceChannel: '1', sourceSystem: 'pk_tpa',
  claimAmount: 100, approvedAmount: 100,
  firstReviewerId: '', secondReviewerId: '', rejectComment: '', rejectType: '',
  planVersion: '', createdAt: '2026-04-10T07:58:12Z',
};

const fee: ClaimWithItemsProjection = {
  ...head, itemId: 'item-1', itemName: '治疗费', itemCode: 'Z554',
  itemCategory: 'SERVICE', itemQuantity: 1, itemUnitPrice: 100,
  itemAmount: 100, itemValidAmount: 100, itemInvalidAmount: 0,
  itemMedicalType: '甲类', itemPoolingAmount: 0, itemSelfPayC: 0,
  itemThirdPartyPaid: 0, invoiceDate: '2026-04-07', hospitalCode: 'test001',
  diagnosisCode: 'J38.001',
};

const adjustData = {
  calculationId: 'calc', totalAmount: 90, formulaHash: 'hash',
  snapshot: JSON.stringify({ payPercent: 90, base: 100, total: 90, accumulationAvailable: false }),
  lines: [],
};

const evidenceData = [
  { id: 'e1', claimId: head.claimId, docType: 'ID_CARD', ocrStatus: 'PENDING', verifyValid: 'UNKNOWN', locked: true },
  { id: 'e2', claimId: head.claimId, docType: 'INVOICE', ocrStatus: 'PENDING', verifyValid: 'UNKNOWN', locked: true },
  { id: 'e3', claimId: head.claimId, docType: 'MEDICAL_RECORD', ocrStatus: 'PENDING', verifyValid: 'UNKNOWN', locked: true },
];

const stakeholderData = [
  { role: 'INSURED', roleLabel: '出险人', name: '小米一', idNoMasked: '110101********3693',
    phoneMasked: null, relation: '', collectType: 'person', accountMasked: '' },
  { role: 'PAYEE', roleLabel: '领款人', name: '王一加', idNoMasked: '************8921',
    phoneMasked: '191****1515', relation: '妻子', collectType: 'person',
    accountMasked: '中国人民银行重庆市分行 尾号3805' },
  { role: 'BENEFICIARY', roleLabel: '受益人', name: '受益人二', idNoMasked: '362332********8751',
    phoneMasked: null, relation: '', collectType: '', accountMasked: '' },
  { role: 'BENEFICIARY', roleLabel: '受益人', name: '受益人二', idNoMasked: '510622********4075',
    phoneMasked: null, relation: '', collectType: '', accountMasked: '' },
];

const quotaData = {
  quotaYear: 2026, quotaYearBasis: 'CALENDAR', opened: true, initial: 100000,
  claimed: 0, frozen: 90, deductibleUsed: 0, capUsed: 0,
  available: 99910, capReached: false, transactions: [],
};

vi.mock('../services/claimApi', () => ({
  claimApi: {
    adjustApi: { latest: vi.fn(() => ok(adjustData)) },
    evidenceApi: { list: vi.fn(() => ok(evidenceData)) },
    quotaApi: { get: vi.fn(() => ok(quotaData)) },
    stakeholderApi: { list: vi.fn(() => ok(stakeholderData)) },
    gapDispositionApi: {
      // 缺省无历史处置；单个用例按需 mockImplementationOnce 覆盖
      list: vi.fn(() => ok([])),
      taskSummary: vi.fn(() => ok({
        taskId: '1', taskNo: 'T1', taskType: 'INITIAL_REVIEW', status: 'ASSIGNED',
        assigneeId: 'u-2', assigneeType: 'USER', pooled: false, assignedAt: null,
      })),
      record: vi.fn((_claimId: string, req: { gapKey: string; gapSource: string; disposition: string }) => ok({
        gapKey: req.gapKey, gapSource: req.gapSource, disposition: req.disposition,
        handlerId: 'u-1', handlerRole: 'REVIEWER', note: null,
        handledAt: '2026-12-03T10:00:00Z', version: '1',
      })),
    },
  },
}));
vi.mock('@bone/ui', async (importOriginal) => {
  // 部分替身：AuthButton/Auth 换成可见按钮，其余导出（PageScaffold 等）保留真实实现。
  // 整模块替换会让页面骨架变 undefined，页面直接渲染失败（不是断言失败）。
  const actual = await importOriginal<typeof import('@bone/ui')>();
  return {
    ...actual,
    AuthButton: ({ children, onClick, ...rest }: { children?: ReactNode; onClick?: () => void } & Record<string, unknown>) =>
      <button type="button" onClick={onClick} {...rest}>{children}</button>,
  };
});
vi.mock('./AiSuggestionCard', () => ({ AiSuggestionCard: () => <div data-testid="ai-suggestion" /> }));

const baseProps = {
  claimId: head.claimId,
  head,
  feeItems: [fee],
  hiddenPlaceholders: [],
  placeholderOnly: false,
  feeAmountSum: 100,
  feeValidSum: 100,
  feeValidKnown: true,
  amountMismatch: false,
  validMismatch: false,
  slaOverdue: false,
  legalOverdue: false,
  loading: false,
  error: null,
  notFound: false,
  historyHits: [
    { claimId: '782395091934248961', claimNo: 'CL-1', status: 'AUTO_PRE_EXAMINING', stage: 'PRE_EXAM', matchedKey: 'INSURED_ID' },
    { claimId: '782477274380238849', claimNo: 'CL-2', status: 'AUTO_PRE_EXAMINING', stage: 'PRE_EXAM', matchedKey: 'INSURED_ID' },
    { claimId: '782480492829081601', claimNo: 'CL-3', status: 'AUTO_PRE_EXAMINING', stage: 'PRE_EXAM', matchedKey: 'INSURED_ID' },
  ],
  historyLoading: false,
  historyError: null,
  onHistoryRetry: vi.fn(),
  onNavigateTab: vi.fn(),
  onNavigateCase: vi.fn(),
  onRevokeConsent: vi.fn(),
};

const renderPage = () => render(
  <MemoryRouter initialEntries={['/sclaim/claim/detail?claimId=266400019001&tab=overview']}>
    <ClaimReviewOverview {...baseProps} />
  </MemoryRouter>,
);

const renderWithProps = (props: Partial<ClaimReviewOverviewProps>) => render(
  <MemoryRouter initialEntries={['/sclaim/claim/detail?claimId=266400019001&tab=overview']}>
    <ClaimReviewOverview {...baseProps} {...props} />
  </MemoryRouter>,
);

/** 展开默认折叠的区块：流程自查与人员/影像默认收起，验证其内部行为前必须先展开。 */
const expandPanel = (name: string | RegExp) => {
  fireEvent.click(screen.getByText(name));
};

describe('案件审核概览：决策前置、风险分级、事实结构化', () => {
  beforeEach(() => {
    // 调用次数逐用例独立：证据类断言依赖「本用例调了几次」，累计会让后面用例被前面污染
    vi.clearAllMocks();
    sessionStorage.clear();
    // jsdom 未实现滚动：锚点跳转需要它，否则点击导航会抛错
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('案件事实读取失败时不得显示绿色无风险与 0 计数，须标为不可判断', () => {
    renderWithProps({
      head: undefined,
      feeItems: [],
      error: '下游服务暂不可用（熔断）',
    });
    expect(screen.queryByText('已取得的数据源未发现待关注信号')).toBeNull();
    expect(screen.getAllByText('阻断 —').length).toBeGreaterThan(0);
    expect(screen.getAllByText('需核实 —').length).toBeGreaterThan(0);
    // 缺口内容默认收起，标题必须直接告诉审核员「相关风险不可判断」
    expect(screen.getByText(/另有 1 个数据源缺口/)).toBeTruthy();
  });

  it('同源失败合并为一条事故条，但保留每个区域各自的重试', () => {
    const onCaseRetry = vi.fn();
    const onHistoryRetry = vi.fn();
    renderWithProps({
      error: '下游服务暂不可用（熔断）',
      historyError: '关联案件检索失败',
      onCaseRetry,
      onHistoryRetry,
    });
    expect(document.querySelectorAll('.ant-alert-error').length).toBe(1);
    expect(screen.getByText(/2 个区域不可判断/)).toBeTruthy();
    expect(screen.getByText(/案件详情：下游服务暂不可用/)).toBeTruthy();
    expect(screen.getByText(/关联案件：关联案件检索失败/)).toBeTruthy();
    fireEvent.click(screen.getByText('重试案件详情'));
    fireEvent.click(screen.getByText('重试关联案件'));
    expect(onCaseRetry).toHaveBeenCalledTimes(1);
    expect(onHistoryRetry).toHaveBeenCalledTimes(1);
  });

  it('首屏加载中不得把「还没读到」显示成 0 行 / 未返回明细', () => {
    renderWithProps({
      head: undefined,
      feeItems: [],
      loading: true,
      error: null,
    });
    expect(screen.getAllByText(/读取中/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('阻断 —').length).toBeGreaterThan(0);
    expect(screen.queryByText(/后端未返回费用明细行/)).toBeNull();
    expect(screen.queryByText('已取得的数据源未发现待关注信号')).toBeNull();
  });

  it('主操作唯一：决策带不再重复「处理待办」，由下一步卡承担', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByTestId('claim-next-action')).toBeTruthy());
    // 决策带与常驻条都不再挂第二个主入口：首屏只允许一个「现在做什么」
    expect(screen.queryByTestId('claim-primary-decision')).toBeNull();
    expect(screen.queryByTestId('claim-sticky-primary')).toBeNull();
    const card = screen.getByTestId('claim-next-action');
    expect(card.textContent).toMatch(/下一步 · 只做这一件/);
    expect(card.textContent).toMatch(/责任：/);
    expect(screen.queryByText(/审核动作入口/)).toBeNull();
  });

  it('首屏给出决策带、风险雷达与核对清单，而非平铺字段', async () => {
    renderPage();
    expect(screen.getByText(/终审在核赔工作台执行/)).toBeTruthy();
    expect(screen.getByText(/审核风险雷达/)).toBeTruthy();
    expect(screen.getByText('审核核对清单')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getAllByText(/影像尚未完成解析\/核验/).length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText(/同被保人命中 3 件历史案件/).length).toBeGreaterThan(0);
    expect(screen.getByText(/服务端风险信号已通过/)).toBeTruthy();
  });

  it('金额只展示后端事实，理算应付与资金冻结分别标注来源', async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getAllByText(/¥90\.00/).length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText('核定合理费用').length).toBeGreaterThan(0);
    expect(screen.getByText('资金已冻结')).toBeTruthy();
  });

  it('理算在概览只留结论层，四步与明细交给理算归因页签', async () => {
    renderPage();
    const conclusion = await screen.findByTestId('overview-adjust-conclusion');
    // 只说原因，不复述上方金额链已显示的「核定合理费用 ¥100.00」，避免同一个数字上屏两次
    expect(conclusion.textContent).toContain('未触发免赔');
    expect(conclusion.textContent).not.toContain('核定合理费用');
    // 旧的四宫格「理算四步核对」已移除：同一笔钱不能有两套讲法
    expect(screen.queryByText(/理算四步核对/)).toBeNull();
    expect(within(conclusion).getByText(/核对计算过程与归因明细/)).toBeTruthy();
  });

  it('复算快照缺失时结论层显式提示，不把明细口径冒充完整结论', async () => {
    vi.mocked(claimApi.adjustApi.latest).mockImplementationOnce(async () => ({
      code: 200,
      message: 'ok',
      data: { ...adjustData, snapshot: '{bad json' } as unknown as AdjustmentResult,
    }));
    renderPage();
    const conclusion = await screen.findByTestId('overview-adjust-conclusion');
    expect(within(conclusion).getByText(/复算快照缺失/)).toBeTruthy();
  });

  it('签收导入占位行不混入真实费用表，折叠区保留审计追溯', () => {
    const placeholder: ClaimWithItemsProjection = {
      ...head, itemId: 'item-placeholder', itemName: '签收导入占位费用',
      itemCode: 'SIGN-IMPORT', itemAmount: 0, itemValidAmount: 0,
    };
    render(
      <MemoryRouter>
        <ClaimReviewOverview {...baseProps} hiddenPlaceholders={[placeholder]} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/已排除 1 条签收导入占位费用/)).toBeTruthy();
    expect(screen.getByText(/费用核对（1 行真实费用）/)).toBeTruthy();
    expect(screen.getByText(/查看被排除的导入占位行（1）/)).toBeTruthy();
    expect(screen.queryByText('签收导入占位费用')).toBeNull();
  });

  it('只有占位行时明确标记待补录，不伪装成医疗费用明细', () => {
    const placeholder: ClaimWithItemsProjection = {
      ...head, itemId: 'item-placeholder', itemName: '签收导入占位费用',
      itemCode: 'SIGN-IMPORT', itemAmount: 100, itemValidAmount: 100,
    };
    render(
      <MemoryRouter>
        <ClaimReviewOverview
          {...baseProps}
          feeItems={[placeholder]}
          placeholderOnly
          feeAmountSum={100}
          feeValidSum={100}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(/当前只有签收导入占位费用/)).toBeTruthy();
    expect(screen.getByText(/导入占位 · 待补录/)).toBeTruthy();
  });

  it('核对清单勾选仅本地保存，刷新后仍在本机保留', async () => {
    const { unmount } = renderPage();
    expandPanel('审核核对清单');
    const box = screen.getByRole('checkbox', { name: /核心单证齐备/ });
    box.click();
    await waitFor(() => {
      expect(sessionStorage.getItem('claim-review-checklist:266400019001')).toContain('docs');
    });
    unmount();
    renderPage();
    expandPanel('审核核对清单');
    expect((screen.getByRole('checkbox', { name: /核心单证齐备/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('首屏新增金额流向、综合风险指数与 SLA 时效，可一屏扫读', async () => {
    renderPage();
    // 金额流向：申请 → 核定 → 应付 → 冻结
    expect(screen.getByTestId('claim-money-flow')).toBeTruthy();
    expect(screen.getByText('申请金额')).toBeTruthy();
    expect(screen.getAllByText('理算应付').length).toBeGreaterThan(0);
    // 风险指数（异步 augment 到位后才计算）
    await waitFor(() => {
      expect(screen.getByText(/风险指数/)).toBeTruthy();
    });
    // 法定与内部时限同时缺失时只留一个标签，如实标注、不估算默认时限
    expect(screen.getByText('未设时限 · 无法判断超时')).toBeTruthy();
  });

  it('一键复制审核摘要：写入剪贴板并回显已复制', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const original = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    try {
      renderPage();
      const btn = await screen.findByTestId('claim-copy-digest');
      fireEvent.click(btn);
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      const text = writeText.mock.calls[0][0] as string;
      expect(text).toContain('理赔审核摘要');
      expect(text).toContain('¥90.00');
      expect(text).toContain('不构成审批结论');
      await screen.findByText(/已复制摘要/);
    } finally {
      Object.defineProperty(navigator, 'clipboard', { value: original, configurable: true });
    }
  });

  it('核对清单提供「下一个未核对」直达入口，指向第一项', async () => {
    renderPage();
    expandPanel('审核核对清单');
    const btn = await screen.findByTestId('claim-next-check');
    expect(btn.textContent).toContain('核心单证齐备');
  });

  it('首屏去重：四个金额只在金额链上出现一次，不再重复成卡片', async () => {
    renderPage();
    // 合并前「核定合理费用」同时出现在流向条与统计卡；合并后应只有 1 处
    expect(screen.getAllByText('核定合理费用')).toHaveLength(1);
    expect(screen.getAllByText('申请金额')).toHaveLength(1);
    expect(screen.getAllByText('资金已冻结')).toHaveLength(1);
  });

  it('关联案件超过 3 件时默认折叠为一句摘要，明细按需展开', async () => {
    const hits = Array.from({ length: 5 }, (_, i) => ({
      ...baseProps.historyHits[0],
      claimId: `90000000000000000${i}`,
      status: 'FINISHED' as const,
    }));
    render(
      <MemoryRouter initialEntries={['/sclaim/claim/detail?claimId=266400019001&tab=overview']}>
        <ClaimReviewOverview {...baseProps} historyHits={hits} />
      </MemoryRouter>,
    );
    const summary = await screen.findByText(/^5 件 · /);
    // 未展开时不渲染逐案表格，避免把首屏推走
    expect(screen.queryByTestId('history-case-900000000000000000')).toBeNull();
    fireEvent.click(summary);
    expect(await screen.findByTestId('history-case-900000000000000000')).toBeTruthy();
  });

  it('首屏给出一句话结论、阶段单标签与事实读取时刻', async () => {    renderPage();
    const line = await screen.findByTestId('claim-storyline');
    // 状态「已初审」+ 已有理算结果 ⇒ 当前环节是核赔复核，不能再自称「处于初审」
    expect(line.textContent).toContain('当前处于核赔复核环节');
    // 金额交给金额链：结论句只回答「发生了什么、下一步做什么」
    await waitFor(() => expect(line.textContent).toContain('已完成理算'));
    expect(line.textContent).toContain('3 项需核实');
    expect(line.textContent).not.toContain('¥');
    // 阶段只保留一个单标签：5 段流程条与状态标签重复，不增加判断信息
    expect(screen.getByTestId('claim-stage-chip').textContent).toContain('核赔复核');
    // 事实新鲜度：读取完成后给出时刻 + 相对年龄，交接时能说清「这是几点的事实」
    await waitFor(() => expect(screen.getByText(/^\d{2}:\d{2}:\d{2} · /)).toBeTruthy());
  });

  it('「提示」计数与可见内容一致：口径提示始终可展开，不能只报数不给内容', async () => {
    renderPage();
    // 头部写着「提示 3」，正文就必须有能展开的 3 条；否则审核员会以为页面漏数据
    const collapse = await screen.findByText(/口径提示（3）/);
    expect(screen.queryByText(/时限尚未生成/)).toBeNull();
    fireEvent.click(collapse);
    expect(await screen.findByText(/时限尚未生成/)).toBeTruthy();
  });

  it('事实区把阶段/计划翻成中文并标注上游原值，不把英文枚举直接上屏', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('② 保单、责任与时限'));
    // 阶段名与首屏单标签同源；后端 stage=PRE_EXAM 不再直出
    expect(await screen.findByText('当前阶段')).toBeTruthy();
    expect(screen.getAllByText(/核赔复核/).length).toBeGreaterThan(0);
    expect(screen.queryByText('PRE_EXAM')).toBeNull();
    // 版本未登记时直说未登记，不用「计划已配置」这类不含有信息的填充语
    expect(screen.getByText('版本未登记')).toBeTruthy();
    // 已登记的上游码翻成业务语（REVIEWING → 待复核），原值只在 tooltip 供逐字核对
    expect(screen.getByText('上游状态（TPA）')).toBeTruthy();
    expect(screen.getByText('待复核')).toBeTruthy();
  });

  it('需核实项带处理顺序号，与「下一个未核对」同一套优先级口径', async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByLabelText('处理顺序 1')).toBeTruthy();
    });
    // 顺序号只给需处理的项，不给提示级
    expect(screen.queryByLabelText('处理顺序 4')).toBeNull();
  });

  it('影像先给集合口径，异常才逐张标注；未提供置信度不再逐张挂灰标签', async () => {
    renderPage();
    expandPanel(/人员扩展与影像/);
    const digest = await screen.findByTestId('claim-doc-digest');
    expect(digest.textContent).toContain('影像 3 张');
    // 全数待核验时只报「待核验」，不再同时报「已核验 0」——同一条事实说两遍等于噪声
    expect(digest.textContent).toContain('3 张待核验');
    expect(digest.textContent).not.toContain('已核验 0');
    expect(digest.textContent).toContain('已锁定 3/3');
    expect(digest.textContent).toContain('3 张未提供置信度');
    // 逐张卡片不再重复「置信度未提供」：聚合行已说明，重复只会淹掉真正的异常
    expect(screen.queryAllByText('置信度未提供')).toHaveLength(0);
  });

  it('费用核对汇总收成一行并补上核减率，不与表格合计行重复排版', async () => {
    renderPage();
    const summary = await screen.findByTestId('claim-fee-summary');
    expect(summary.textContent).toContain('真实费用行');
    expect(summary.textContent).toContain('核减率 0.0%');
    // 原 4 张瓦片已删除，金额只在汇总行与表格合计行各出现一次
    expect(screen.queryByText('明细合计')).toBeTruthy();
  });

  it('案件速览前置为同构字段，报案号/保单/就诊上下文首屏可见', () => {
    renderPage();
    const summary = screen.getByTestId('claim-case-summary');
    expect(summary.textContent).toContain('报案号');
    expect(summary.textContent).toContain('RP-1');
    expect(summary.textContent).toContain('890000029275');
    expect(summary.textContent).toContain('门诊');
    expect(summary.textContent).toContain('test001');
    // 案件号已在页头展示，速览不重复；金额由金额链统一承载
    expect(summary.textContent).not.toContain('¥');
  });

  it('速览补齐「谁 / 什么病」：脱敏证件号与诊断同屏，且不展示明文证件', () => {
    renderPage();
    const summary = screen.getByTestId('claim-case-summary');
    expect(summary.textContent).toContain('出险人证件');
    // 服务端已脱敏的值原样展示；前端不做二次裁切，也不补全
    expect(summary.textContent).toContain('masked');
    expect(summary.textContent).toContain('诊断 / 科室');
    expect(summary.textContent).toContain('J38.001');
  });

  it('速览前置「赔给谁」：出险人姓名、领款人、受益人都取真实接口数据', async () => {
    renderPage();
    const summary = screen.getByTestId('claim-case-summary');
    await waitFor(() => expect(summary.textContent).toContain('小米一'));
    expect(summary.textContent).toContain('王一加');
    // 领款人带关系，审核能据此判断是否为本人/亲属代领
    expect(summary.textContent).toContain('妻子');
    // 两个同名受益人靠证件尾号区分，不能出现「受益人二、受益人二」这种无法辨别的重复
    expect(summary.textContent).toContain('受益人二');
    expect(summary.textContent).toContain('尾号8751');
    expect(summary.textContent).toContain('尾号4075');
  });

  it('补录按钮带人名，同案重名补证件尾号（不能出现 5 个同名「补录」）', async () => {
    renderPage();
    expandPanel(/人员扩展与影像/);
    await waitFor(() => expect(screen.getByTestId('stakeholder-profile-list')).toBeTruthy());
    const buttons = screen.getAllByTestId('stakeholder-profile-edit');
    expect(buttons.length).toBe(4);
    const labels = buttons.map((b) => b.getAttribute('aria-label') || '');
    expect(labels.some((l) => l.includes('王一加'))).toBe(true);
    // 两个「受益人二」必须靠尾号区分，否则审核员会把份额挂到错的人身上
    expect(labels.filter((l) => l.includes('受益人二')).length).toBe(2);
    expect(labels.some((l) => l.includes('尾号8751'))).toBe(true);
    expect(labels.some((l) => l.includes('尾号4075'))).toBe(true);
  });

  it('身份速览按人/单/事三组呈现，内部时限提到首屏', () => {
    renderPage();
    expect(screen.getByTestId('summary-group-person')).toBeTruthy();
    expect(screen.getByTestId('summary-group-policy')).toBeTruthy();
    expect(screen.getByTestId('summary-group-incident')).toBeTruthy();
    // 内部时限仍在首屏可见：与法定时效同时缺失时合并为一个标签
    expect(screen.getByText('未设时限 · 无法判断超时')).toBeTruthy();
  });

  it('缺口表给每条待办标责任岗位，无归属不写「待分配」', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText(/审核风险雷达/)).toBeTruthy());
    // 合规缺同意记录归合规岗、影像未核验归初审岗、关联案件归核赔岗
    const table = screen.getByLabelText('审核缺口清单');
    expect(table.textContent).toContain('合规岗');
    expect(table.textContent).toContain('初审岗');
    expect(table.textContent).toContain('核赔岗');
    // 「待分配」会被读成有人在等认领；流程自查项本来就没有作业归属，应显示「—」
    expect(table.textContent).not.toContain('待分配');
    expandPanel('审核核对清单');
    const checklist = screen.getByLabelText('审核核对清单');
    expect(checklist.textContent).not.toContain('待分配');
  });

  it('下一最佳动作只推一条，稍后处理写服务端并让位给下一条', async () => {
    const { claimApi } = await import('../services/claimApi');
    const gapApi = claimApi.gapDispositionApi as unknown as {
      record: ReturnType<typeof vi.fn>;
    };
    renderPage();
    await waitFor(() => expect(screen.getByTestId('claim-next-action')).toBeTruthy());
    const first = screen.getByTestId('claim-next-action').textContent || '';
    fireEvent.click(screen.getByTestId('claim-next-action-defer'));
    const after = screen.getByTestId('claim-next-action').textContent || '';
    expect(after).not.toBe(first);
    // 稍后不是本机私有状态：必须写服务端，换设备/交接后仍然生效
    await waitFor(() => expect(gapApi.record).toHaveBeenCalled());
    const [, req] = gapApi.record.mock.calls[0] as [string, { disposition: string; gapKey: string }];
    expect(req.disposition).toBe('DEFERRED');
    // 缺口标识必须带本案前缀：服务端据此挡跨案写入
    expect(req.gapKey).toMatch(new RegExp(`^${head.claimId}:signal:.+$`));
    // 跳过只调整推荐顺序，不改变风险事实：清单里全部条目仍在
    expect(screen.getByText(/审核风险雷达/)).toBeTruthy();
  });

  it('标记已处理写服务端：该条打勾留痕，推荐让位，且不触发任何资金动作', async () => {
    const { claimApi } = await import('../services/claimApi');
    const gapApi = claimApi.gapDispositionApi as unknown as {
      record: ReturnType<typeof vi.fn>;
    };
    renderPage();
    await waitFor(() => expect(screen.getByTestId('claim-next-action')).toBeTruthy());
    fireEvent.click(screen.getByTestId('claim-next-action-done'));
    await waitFor(() => expect(gapApi.record).toHaveBeenCalledTimes(1));
    const [, req] = gapApi.record.mock.calls[0] as [string, { disposition: string }];
    expect(req.disposition).toBe('DONE');
    // 服务端返回后行上留痕：谁在什么时候标为已处理，交接与质检可回答
    await waitFor(() => {
      const table = screen.getByLabelText('审核缺口清单');
      expect(table.textContent).toContain('已处理 · 处理人 u-1');
    });
    // 标题必须与行内「已处理」标记口径一致：不能说「3 项待处理」却有 1 项已处置
    await waitFor(() => {
      expect(screen.getByText(/审核风险雷达/).textContent).toMatch(/共 \d+ 项 · 已处置 1 项/);
    });
    // 风险事实不因处置而减少（审计要求全量留痕），缺口表仍列全部条目
    expect(screen.getByLabelText('审核缺口清单').textContent).not.toContain('项待处理');
    // 处置只写作业状态：金额链路一个字段都不能变
    expect(screen.getByTestId('claim-money-flow').textContent).toContain('90');
  });

  it('风险雷达标题与清单口径分离：服务端已处置项计入「已处置」而非从风险事实里扣掉', async () => {
    const { claimApi } = await import('../services/claimApi');
    const gapApi = claimApi.gapDispositionApi as unknown as { list: ReturnType<typeof vi.fn> };
    // 预置一条服务端 DONE 记录（gapKey 用本案前缀 + 真实信号 id）
    gapApi.list.mockImplementationOnce((claimId: string) => ok([
      {
        gapKey: `${claimId}:signal:consent-missing`,
        gapSource: '案件头 consentRecordId',
        disposition: 'DONE', handlerId: 'u-9', handlerRole: 'COMPLIANCE',
        note: null, handledAt: '2026-12-03T09:09:00Z', version: '1',
      },
    ]));
    renderPage();
    await waitFor(() => {
      expect(screen.getByText(/审核风险雷达/).textContent).toMatch(/共 \d+ 项 · 已处置 1 项/);
    });
    // 「已核对通过」是服务端风险信号通过，不是本地自查勾选——两者口径必须分开
    expect(screen.getByText(/服务端风险信号已通过/)).toBeTruthy();
  });

  it('处置接口不可用时退回本机并在页头显式标注未同步，不假装已保存', async () => {
    const { claimApi } = await import('../services/claimApi');
    const gapApi = claimApi.gapDispositionApi as unknown as {
      record: ReturnType<typeof vi.fn>;
    };
    gapApi.record.mockImplementationOnce(() => Promise.reject(new Error('503')));
    renderPage();
    await waitFor(() => expect(screen.getByTestId('claim-next-action')).toBeTruthy());
    const first = screen.getByTestId('claim-next-action').textContent || '';
    fireEvent.click(screen.getByTestId('claim-next-action-defer'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('503'));
    // 作业不能因此停摆：本机仍跳过该条
    expect(screen.getByTestId('claim-next-action').textContent).not.toBe(first);
  });

  it('干系人读取失败时显示「读取失败」而不是「未登记」', async () => {
    const { claimApi } = await import('../services/claimApi');
    const stakeholderApi = claimApi.stakeholderApi as unknown as { list: ReturnType<typeof vi.fn> };
    stakeholderApi.list.mockImplementationOnce(() => Promise.reject(new Error('503')));
    renderPage();
    const summary = screen.getByTestId('claim-case-summary');
    await waitFor(() => expect(summary.textContent).toContain('读取失败'));
    // 读不到 ≠ 没登记：不能给出「未登记」这种会把审核员引向补件的假事实
    expect(summary.textContent).not.toContain('未登记');
  });

  it('干系人确实为空才显示「未登记」', async () => {
    const { claimApi } = await import('../services/claimApi');
    const stakeholderApi = claimApi.stakeholderApi as unknown as { list: ReturnType<typeof vi.fn> };
    stakeholderApi.list.mockImplementationOnce(() => ok([]));
    renderPage();
    const summary = screen.getByTestId('claim-case-summary');
    await waitFor(() => expect(summary.textContent).toContain('未登记'));
  });

  it('缺口表跳费用不改变筛选；仅异常只保留核减或未核定行', async () => {
    renderPage();
    await screen.findByText('治疗费');
    // 页内「跳至」导航已删除：定位统一由缺口表的动作承担，且「去哪」不得改写「筛什么」
    expect(screen.queryByRole('button', { name: '费用' })).toBeNull();
    expandPanel('审核核对清单');
    fireEvent.click(screen.getByRole('button', { name: '去核对：费用与申请金额一致' }));
    expect(screen.getByText('治疗费')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /仅异常/ }));
    expect(await screen.findByText(/当前没有核减或未核定行/)).toBeTruthy();
    expect(screen.queryByText('治疗费')).toBeNull();
  });
});
