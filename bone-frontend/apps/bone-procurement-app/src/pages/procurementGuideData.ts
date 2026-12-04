/**
 * 采购流程指引的纯数据层。
 *
 * 内容来源：2017《采购平台操作培训》中的端到端流程、角色分工和任务式帮助；
 * 仅保留对当前系统有用的组织方式，能力状态一律按真实入口标注，未接入环节不提供假链接。
 */
import { allowedPoEvents, allowedPrEvents } from './purchaseView';

export type RoleKey = 'demand' | 'buyer' | 'supplier' | 'finance' | 'legal';
export type Capability = 'ready' | 'partial' | 'unavailable';

export const ROLE_LABELS: Record<RoleKey, string> = {
  demand: '需求方',
  buyer: '采购员',
  supplier: '供应商',
  finance: '财务',
  legal: '法务',
};

export const CAPABILITY_TEXT: Record<Capability, string> = {
  ready: '已接入',
  partial: '部分接入',
  unavailable: '未接入',
};

export interface GuideStep {
  key: string;
  title: string;
  owner: RoleKey[];
  route?: string;
  extraRoute?: string;
  capability: Capability;
  summary: string;
  points: string[];
  rules: string[];
  benchmark?: string;
  stateRules?: 'po' | 'pr';
}

export const GUIDE_STEPS: GuideStep[] = [
  {
    key: 'requisition',
    title: '需求与请购',
    owner: ['demand', 'buyer'],
    route: '/transactions',
    extraRoute: '/catalog',
    capability: 'ready',
    summary:
      '请购行项目是 PR 金额的唯一来源；总额由行合计复算，客户端声明额不一致会被拒绝。审批通过后可转为采购订单。',
    points: [
      '在交易控制台新建请购：填写组织、申请人、用途与行明细。',
      '目录化自助采购：在「目录自助采购」页选品入篮，提交时价格由服务端按目录价注入。',
      '多方式合并提交：目录项、场景套餐与人工行可合并为一张请购单，目录/套餐行仍由服务端计价。',
      '场景套餐：按套数下单，套餐展开为多个目录项行并逐项取目录价。',
      '提交 → 审批 → 转单，每一步由后端状态机裁决。',
      '目录来源且全部行属同一供应商的请购，审批通过后自动下单；多供应商或含人工行时由采购员按行转单。',
      '审批后可一键发起寻源（自动生成项目与 RFx，预算取 PR 总额），或直接转采购订单。',
      '需求池作业：拆分未转单数量为新 PR、转移采购员、改采购类别、取消（须申请人本人确认并填原因）。',
      '主管批量转单：离职/转岗时按原采购员整体把未终结需求转给接手人，终态自动跳过。',
      '转单时行项目、单价与来源 PR 号原样带入订单，保证可追溯。',
    ],
    rules: [
      'PR 总额必须等于逐行舍入后的行合计，否则拒绝（31406）。',
      '资产类请购必须指定资产管理员/收货人，否则拒绝（31424）。',
      '补提必须关联同租户既有原请购单，否则拒绝（31425），避免孤儿需求。',
      '目录项必须启用且在当前有效期内；跨租户目录项等同不存在（31414）。',
      '场景套餐不持有价格，按套数展开后逐项取目录价（31419-31422）。',
      '合并请购至少一行且币种一致；纯人工行必须显式指定币种（31417/31418）。',
      '自动下单需要请购单带法人实体（legalEntityId）；未填时保持 APPROVED，由采购员选择法人后转单。',
      '自动下单失败（如供应商交易资格未开通）整单回滚，审批不生效，不会留下「已批但无法履约」的半态。',
      '取消必须由申请人本人确认并填写原因，否则拒绝（31426）；已转单/已取消等终态不可再取消、拆分、转移或改类别（409）。',
      '批量转单原采购员与接手人必须不同且都存在，否则拒绝；已转单/已取消等终态保持不变。',
      '未知状态码原样显示，空值显示「无法确认」，不臆造中文状态。',
    ],
    stateRules: 'pr',
    benchmark:
      '已实现目录化自助采购与场景套餐（协议价目录、服务端计价、有效期/停用门禁、按套数展开）、多方式合并提交与单供应商审批后自动下单；需求池作业台（拆分行/转移/改类别/申请人确认取消）已落地；项目型请购须绑定项目编号（PROJECT 类型）、人工请购（MANUAL 类型）两条路径均已落地，空值默认 STANDARD。',
  },
  {
    key: 'sourcing',
    title: '寻源与定价',
    owner: ['buyer', 'supplier'],
    route: '/sourcing',
    capability: 'ready',
    summary:
      '截止前可投标与报价且报价互相不可见；截止后自动开标才可查看比较与具名人工授标，AI 建议只作建议。',
    points: [
      '投标/报价的截止时间只取 RFx 权威值，客户端自报时间不生效。',
      '截止前比价接口 seal-closed；截止后展示有效报价与不可比报价的原因。',
      '支持批量报价与模板导入，减少多行询价重复录入。',
      '两阶段评标：技术评审未通过的报价不进入商务比价。',
      '人工授标需显式确认，AI 不自动定标。',
      '过程操作：改截止（只可顺延）、新一轮、撤回、作废回需求池（返回来源 PR）、转移负责人、催评留痕、比价审批留痕。',
    ],
    rules: [
      'RFx 未发布、已截止或不存在时，投标/报价/比价一律拒绝（fail-closed）。',
      '截止时间只允许单调向后顺延；撤回后不可再收标；已授标或终态项目不可转移负责人。',
      '作废回需求池会记录原因并返回来源 PR 号，独立寻源返回空。',
      '催评只在开标后可用，记录催评人、时间与当次待评审报价数；催评不代替评审结论。',
      '取数失败或能力未启用时显示「无法确认」，不回放旧判词。',
    ],
    benchmark:
      '密封报价、截止后开标、批量报价/模板、两阶段评标与 RFx 六种过程操作（改截止/新一轮/撤回/作废回需求池/转移/比价审批）均已落地，过程节点全部结构化留痕。',
  },
  {
    key: 'contract',
    title: '合同审查与履行',
    owner: ['buyer', 'legal'],
    route: '/contracts',
    capability: 'ready',
    summary:
      '合同分两块：AI 审查回答「条款是否可签」，合同履行回答「价格从哪来、额度还能不能用」。',
    points: [
      '在合同履行页新建合同并维护价格清单，生效后方可下单。',
      '价格清单按生效/失效日形成多版本；同一物料出现多条价格时标「同品多价」供复核。',
      '合同订单只能按清单内物料与有效价格下单，额度占用在同一事务内完成。',
      'AI 审查披露与人工终决见合同审查入口。',
    ],
    rules: [
      'AI 不碰钱：最终决策由人做出。',
      'UNDETERMINED 不得压成「AI 未参与」。',
      '合同非生效状态、价格过期、低于起订量或额度不足均拒绝下单。',
    ],
  },
  {
    key: 'purchase-order',
    title: '采购订单',
    owner: ['buyer'],
    route: '/transactions',
    capability: 'ready',
    summary:
      '支持直接建单、请购转单与合同下单三种来源；金额、税率与资格校验由后端守卫裁决。',
    points: [
      '从请购转单或按合同价格下单，价格与行项目均有来源单可追溯。',
      '订单下达后进入收货 → 开票 → 付款链路，状态以后端事实为准。',
    ],
    rules: [
      '资格未开通、法人不匹配、金额与行合计不一致、缺价格快照均会被后端拒绝。',
      '未收货订单可改单或取消：改单金额只能下调且不超过原始金额；取消时自动释放合同额度。',
      '已收货订单须先退接收，才能改单/取消/关闭。',
      '403 表示无权限，404 表示能力未启用或数据不存在。',
    ],
    stateRules: 'po',
    benchmark:
      '培训材料规定订单金额只能改小且不小于已接收金额；当前系统已实现「只能下调、不超过原始金额、已收货须先退接收」，改单审批留痕（改单人、前后金额、行数、原因）已落地，可按 PO 号回溯全部改单历史。',
  },
  {
    key: 'fulfillment',
    title: '发货与接收',
    owner: ['supplier', 'demand'],
    route: '/receiving-payments',
    capability: 'ready',
    summary:
      '确认收货（GR）与退接收已闭环：收货数量不得超过订单数量，累计收货金额回写 PO 并推进状态。',
    points: [
      '在「收货与付款」页确认收货，按 PO 行录入数量。',
      '退接收由收货人发起，冲减已收货数量与金额。',
    ],
    rules: [
      '超量收货会被拒绝（31507）；收货单号幂等，重复提交不重复回写。',
      '收货/退货只改履约事实，不裁决付款。',
    ],
    benchmark:
      '培训材料要求发货金额不大于可执行订单金额；当前 ASN 创建时已按 PO 行净价×发货数量计算发货金额，并校验不得超过 PO 可执行金额（行金额合计，31511），数量与金额双重校验均已落地。',
  },
  {
    key: 'invoice-payment',
    title: '开票与付款',
    owner: ['finance', 'supplier'],
    route: '/receiving-payments',
    capability: 'ready',
    summary:
      '发票匹配通过后自动生成付款请求，采购域只发起请求；付款完成由 Finance 验签事件回写。',
    points: [
      '在「收货与付款」页查看付款请求与金额。',
      'Finance 付款完成事件经 HMAC-SHA256 验签后回写，请求状态更新为已付款。',
    ],
    rules: [
      '后付型发票必须已收货：未收货开票拒绝（31508），超过已收货金额拒绝（31509）。',
      '一张发票只生成一条付款请求（幂等），重复匹配事件不重复建单。',
      '验签失败、无对应付款请求、金额或币种不一致时一律不置为已付款（fail-closed）。',
    ],
    benchmark:
      '培训材料区分后付型、里程碑型、结算型三种开票号生成逻辑；当前 InvoiceType 已实现 POST_PAYMENT/MILESTONE/SETTLEMENT 三型，后付型受已收货金额约束，里程碑型与结算型受 PO 未开票余额约束。',
  },
  {
    key: 'supplier',
    title: '供应商治理',
    owner: ['buyer', 'finance'],
    route: '/supplier-onboarding',
    extraRoute: '/supplier-risk',
    capability: 'ready',
    summary: '准入与绩效/风险两条线，贯穿寻源前后。',
    points: ['供应商准入页查看资格与认证信息。', '风险与绩效页查看评分与预警处置。'],
    rules: ['取数失败显示「无法确认」，不把缺失数据解释成低风险。'],
    benchmark:
      '培训材料覆盖注册、入库、变更、淘汰、拉黑、重新启用的生命周期与跨品类认证；当前系统已实现 Supplier 合作资格（PROSPECT→ONBOARDING→ACTIVE→SUSPENDED/CORRECTIVE→EXITED）与 Vendor 交易付款资格（PENDING→ACTIVE→PAYMENT_BLOCKED→INACTIVE）双状态机，变更通过 Golden Record 合并重登记承载；跨品类认证已落库为供应商品类认证（发证/续期/到期停供/准入校验），见「能力认证」页。',
  },
  {
    key: 'competence',
    title: '角色与品类准入',
    owner: ['buyer', 'finance', 'legal'],
    route: '/competence',
    capability: 'ready',
    summary:
      '承担采购员/财务/法务角色或某品类职责前须通过对应权限考试；供应商须持有有效品类认证才可供货。',
    points: [
      '在「能力认证」页建卷（题目 JSON 含 correctIndex）并发布，发布后题目冻结。',
      '答题只提交选项序号，由后端自动阅卷并按及格分判定。',
      '供应商跨品类认证支持发证、续期与到期停供；寻源/下单前可先做准入校验。',
    ],
    rules: [
      '仅 PUBLISHED 考试可答题，未发布或已归档一律拒绝。',
      '答题数量必须与题目数量一致，否则拒绝。',
      '认证到期即 EXPIRED，准入校验返回不可供货；续期后恢复。',
      '无对应考试时默认放行，避免因未配置阻断业务；判卷与准入裁决均在后端。',
    ],
    benchmark:
      '培训材料要求转岗/跨品类前完成权限考试并取得主管确认；当前系统已落地「通过考试」资格查询与「跨品类」供应商品类认证，均为结构化数据而非培训签到表。',
  },
];

export interface FaqItem {
  question: string;
  answer: string;
  route?: string;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: '如何新建采购订单？',
    answer: '进入交易控制台，点击「新建采购订单」；提交与下达由后端状态机裁决。',
    route: '/transactions',
  },
  {
    question: '如何从目录快速请购？',
    answer: '进入「目录自助采购」页选品入篮，填写组织与申请人后提交；单价由服务端按目录价计算。',
    route: '/catalog',
  },
  {
    question: '如何查看报价与人工授标？',
    answer: '进入寻源工作台查看报价比较；授标需具名人工确认，AI 建议不自动生效。',
    route: '/sourcing',
  },
  {
    question: '如何确认 AI 是否参与了决策？',
    answer: '查看合同审查披露页；未知状态保留原始码，不显示成「AI 未参与」。',
    route: '/contract-review',
  },
  {
    question: '如何查看履约进度？',
    answer: '进入履约协同页查看当前记录；未接入的字段显示「无法确认」。',
    route: '/fulfillment',
  },
  {
    question: '如何查看供应商准入与风险？',
    answer: '分别进入供应商准入与风险与绩效页面；无权限时显示 403 降级文案。',
    route: '/supplier-risk',
  },
  {
    question: '开票和付款入口在哪里？',
    answer: '进入「收货与付款」页查看付款请求；付款结果以 Finance 回写为准，采购域不裁决付款。',
    route: '/receiving-payments',
  },
  {
    question: '403 / 404 提示是什么意思？',
    answer: '403 是无权限访问该入口，404 是该能力未启用或数据不存在；系统不把降级显示成成功。',
  },
  {
    question: '转岗或接手新品类前要做什么？',
    answer: '先在「能力认证」页通过对应角色/品类权限考试，再查一次资格状态；未通过不具备操作资格。',
    route: '/competence',
  },
  {
    question: '供应商能供哪些品类怎么确认？',
    answer: '在「能力认证」页按供应商查询品类认证；只有 ACTIVE 认证才可供货，过期需先续期。',
    route: '/competence',
  },
];

/** 故障定级与 SLA：响应/规避时限是承诺下限，超时升级到主管。 */
export interface SlaLevel {
  level: string;
  name: string;
  example: string;
  response: string;
  workaround: string;
}

export const SLA_LEVELS: SlaLevel[] = [
  {
    level: 'P1',
    name: '阻断交易',
    example: '下单/收货/付款全链路不可用，或资金类数据错误',
    response: '15 分钟内响应，2 小时内给出规避方案',
    workaround: '暂停相关单据操作，保留截图与单据号，走人工应急通道',
  },
  {
    level: 'P2',
    name: '主流程受损',
    example: '单个模块不可用，但存在替代路径（如目录下单改用人工请购）',
    response: '1 小时内响应，1 个工作日内规避',
    workaround: '切换替代入口，记录降级操作',
  },
  {
    level: 'P3',
    name: '个别功能异常',
    example: '查询/导出/提示文案异常，不影响交易结果',
    response: '1 个工作日内响应，3 个工作日内修复',
    workaround: '按页面降级文案操作，不臆造成功',
  },
  {
    level: 'P4',
    name: '咨询与建议',
    example: '规则理解、权限申请、操作指引',
    response: '2 个工作日内答复',
    workaround: '先查本页 FAQ 与流程指引',
  },
];

/** 工单必填要素：缺一项就无法定位，直接退回补充。 */
export const TICKET_TEMPLATE = `【采购工单】
- 故障等级：P1/P2/P3/P4
- 发生时间：
- 角色与账号：
- 单据号（PR/PO/RFx/发票/收货单）：
- 操作步骤：
- 期望结果 / 实际结果：
- 截图或错误码：
- 是否已尝试替代路径：`;

/** 近期变更点：用于培训与灰度沟通，只写「操作无变化 / 变化点」。 */
export interface ChangeNote {
  area: string;
  noChange: string;
  change: string;
}

export const CHANGE_NOTES: ChangeNote[] = [
  {
    area: '请购',
    noChange: '提交 → 审批 → 转单的主链路不变。',
    change: '资产类请购必须选资产管理员/收货人；补提须关联原 PR；可合并目录、套餐与人工行提交。',
  },
  {
    area: '寻源',
    noChange: '发布 RFx → 投标/报价 → 比价 → 人工授标不变。',
    change: '新增改截止（只可顺延）、新一轮、撤回、作废回需求池、转移负责人、比价审批留痕。',
  },
  {
    area: '订单与履约',
    noChange: '下单 → 发货 → 收货 → 开票 → 付款不变。',
    change: '改单必须填原因并留痕；已收货须先退接收才能改单/取消。',
  },
  {
    area: '准入',
    noChange: '供应商注册与准入审核不变。',
    change: '新增角色权限考试与供应商品类认证，转岗/跨品类前须通过或持有有效认证。',
  },
];

export function stepsForRole(role: RoleKey | 'all'): GuideStep[] {
  return role === 'all' ? GUIDE_STEPS : GUIDE_STEPS.filter((s) => s.owner.includes(role));
}

/** 状态→动作来自 purchaseView 的真实投影，不在指引里另写一套规则。 */
export function stateTransitionRules(kind: 'po' | 'pr'): string[] {
  const states =
    kind === 'po'
      ? ['DRAFT', 'SUBMITTED', 'APPROVED', 'SENT', 'CANCELLED', 'CLOSED']
      : ['DRAFT', 'SUBMITTED', 'APPROVED', 'CONVERTED'];
  return states.map((state) => {
    const events = kind === 'po' ? allowedPoEvents(state) : allowedPrEvents(state);
    return `${state} → ${events.length ? events.map((e) => e.label).join('、') : '无前端动作入口'}`;
  });
}
