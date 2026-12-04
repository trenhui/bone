/**
 * 采购交易页面的纯可测逻辑。
 *
 * 只做只读投影：状态→允许事件、错误降级、错误对象归一、金额格式化。
 * 所有业务前置条件仍由后端守卫裁决，前端不内置规则、不本地推进状态。
 */

export type PurchaseEventOption = { event: string; label: string };

/** PO 状态 → 可显示事件（与后端 PoStatus 迁移表同语义）。履约段与终态无入口。 */
const PO_EVENTS: Record<string, PurchaseEventOption[]> = {
  DRAFT: [
    { event: 'SUBMIT', label: '提交' },
    { event: 'CANCEL', label: '取消' },
  ],
  SUBMITTED: [
    { event: 'APPROVE', label: '审批通过' },
    { event: 'CANCEL', label: '取消' },
  ],
  APPROVED: [
    { event: 'SEND', label: '下达' },
    { event: 'CANCEL', label: '取消' },
  ],
  // SENT 及履约保留状态、CANCELLED/CLOSED：无事件入口
};

/** PR 状态 → 可显示事件。 */
const PR_EVENTS: Record<string, PurchaseEventOption[]> = {
  DRAFT: [{ event: 'SUBMIT', label: '提交' }],
  SUBMITTED: [{ event: 'APPROVE', label: '审批通过' }],
  APPROVED: [{ event: 'CONVERT', label: '转采购订单' }],
};

export function allowedPoEvents(state?: string): PurchaseEventOption[] {
  return (state && PO_EVENTS[state]) || [];
}

export function allowedPrEvents(state?: string): PurchaseEventOption[] {
  return (state && PR_EVENTS[state]) || [];
}

/** 错误码 → 可读提示。未知码原样返回，不臆造中文。 */
const ERROR_MESSAGES: Record<string, string> = {
  '31003': '供应商交易资格未开通，无法建单',
  '31004': '法人实体不匹配，禁止跨法人下单',
  '31402': '订单总额与行金额合计不一致',
  '31405': '缺少价格快照输入，无法下达',
  '31414': '目录项不存在或不属于本租户',
  '31415': '目录项未启用或不在有效期内',
  '31416': '目录项已存在（同租户同目录同物料唯一）',
  '31417': '请购数量或目录项参数不合法',
  '31418': '请购币种与目录币种不一致',
  '31419': '套餐不存在或不属于本租户',
  '31420': '套餐未启用或不在有效期内',
  '31421': '套餐已存在（同租户套餐编号唯一）',
  '31422': '套餐组成或套数参数不合法',
  '31423': '改单必须填写原因',
  '31424': '资产类请购必须指定资产管理员/收货人',
  '31425': '补提关联的原请购单不存在',
  '31507': '收货数量超过订单数量',
  '31508': '后付型发票必须已收货',
  '31509': '发票金额超过已收货金额',
  '31510': '未知开票类型',
  '31511': '发货金额超过可执行订单金额',
  '404': '能力未启用或数据不存在',
  '403': '无权限执行该操作',
};

export function degradeMessage(code: string, raw?: string): string {
  return ERROR_MESSAGES[code] ?? (raw && raw.trim() ? raw : code);
}

/** 从 axios/信封错误中提取稳定错误码。 */
export function fromApiError(err: unknown): string {
  if (!err || typeof err !== 'object') return 'UNKNOWN';
  const e = err as {
    response?: { status?: number; data?: { code?: number | string; errorCode?: string } };
    code?: number | string;
  };
  const errorCode = e.response?.data?.errorCode;
  if (errorCode) return String(errorCode);
  const code = e.response?.data?.code ?? e.response?.status ?? e.code;
  return code != null ? String(code) : 'UNKNOWN';
}

/** 未知状态码原样返回；空值显示「无法确认」。 */
export function safeStateProjection(state?: string): string {
  return state && state.trim() ? state : '无法确认';
}

/** 按币种四位小数格式化金额；无值返回「无法确认」。 */
export function formatMoney(amount?: string, currency?: string): string {
  if (amount == null || amount === '') return '无法确认';
  const n = Number(amount);
  if (!Number.isFinite(n)) return amount;
  return `${n.toFixed(4)} ${currency ?? ''}`.trim();
}

/** 从 qiankun 全局上下文读取租户；缺失按 0 处理（由后端鉴权裁决）。 */
export function resolveTenant(): number {
  const globalCtx = (typeof window !== 'undefined' ? window : undefined) as unknown as
    | { __BONE_GLOBAL_CONTEXT__?: { tenantId?: string | number } }
    | undefined;
  const n = Number(globalCtx?.__BONE_GLOBAL_CONTEXT__?.tenantId ?? 0);
  return Number.isFinite(n) ? n : 0;
}
