/**
 * 理赔材料类型展示口径（与后端 DocType 枚举一一对应）。
 *
 * 原先在 EvidenceUploadPage 与 EvidenceGallery 各硬编码一份，新增类型时必然漏改一处；
 * 统一从本文件导出，分类树、上传下拉与工作台标签共用。
 */
export const DOC_TYPES: { value: string; label: string }[] = [
  { value: 'INVOICE', label: '发票' },
  { value: 'LIST', label: '费用清单' },
  { value: 'MEDICAL_RECORD', label: '病历' },
  { value: 'MEDICAL_SETTLEMENT', label: '医保结算单' },
  { value: 'ID_CARD', label: '身份证' },
  { value: 'BANK_CARD', label: '银行卡' },
  { value: 'PRESCRIPTION', label: '处方' },
  { value: 'POLICY', label: '保单' },
  { value: 'DISCHARGE_SUMMARY', label: '出院小结' },
  { value: 'SIGNATURE', label: '签名' },
  { value: 'OTHER', label: '其他' },
];

/** 上传下拉专属：AUTO 是前端伪类型，不发给后端 DocType，而是转成 autoClassify=true。 */
export const DOC_TYPE_UPLOAD_OPTIONS: { value: string; label: string }[] = [
  { value: 'AUTO', label: '自动识别（按影像内容）' },
  ...DOC_TYPES,
];

export const docTypeLabel = (value?: string): string =>
  DOC_TYPES.find((item) => item.value === value)?.label ?? value ?? '-';

/**
 * 影像分类的业务分组（纯前端作业分组，不改后端 DocType 口径）。
 *
 * 参考 TPA 影像详情页把 46 项细分归到「普康影像分类 / 其他资料 / 个人影像库」三段，
 * 本系统不新增后端枚举，只把既有 11 类按审核作业习惯聚合，避免分类筛选树过长。
 * 新增 DocType 时必须同时归入某一组，否则它只会出现在「全部影像」而漏出分组筛选。
 */
export interface DocTypeGroup {
  key: string;
  label: string;
  types: readonly string[];
}

export const DOC_TYPE_GROUPS: readonly DocTypeGroup[] = [
  { key: 'IDENTITY', label: '身份与账户', types: ['ID_CARD', 'BANK_CARD', 'SIGNATURE', 'POLICY'] },
  {
    key: 'MEDICAL',
    label: '医疗单证',
    types: ['MEDICAL_RECORD', 'DISCHARGE_SUMMARY', 'PRESCRIPTION', 'MEDICAL_SETTLEMENT'],
  },
  { key: 'EXPENSE', label: '费用凭证', types: ['INVOICE', 'LIST'] },
  { key: 'OTHER', label: '其他资料', types: ['OTHER'] },
];

/** 单个类型属于哪个展示分组；未知类型落「其他资料」，保证永不从分组视图消失。 */
export const docTypeGroupOf = (value?: string): string =>
  DOC_TYPE_GROUPS.find((group) => group.types.includes(value ?? ''))?.key ?? 'OTHER';
