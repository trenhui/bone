/**
 * 影像作业台受控原因码与本地只读解析。
 *
 * 原因码与后端 `EvidenceWorkbenchReasonCodes` 一一对应；前端只负责选择与展示，
 * 不把中文说明当作审计码提交。
 */

export const EVIDENCE_REASONS = {
  DIFF_CORRECTION: 'EVIDENCE_DIFF_CORRECTION',
  DIFF_SUPPLEMENT: 'EVIDENCE_DIFF_SUPPLEMENT',
  INVOICE_BIND: 'EVIDENCE_INVOICE_BIND',
  DELETE_MISREGISTERED: 'EVIDENCE_DELETE_MISREGISTERED',
  DELETE_REPLACED: 'EVIDENCE_DELETE_REPLACED',
  PUSH_REVIEW: 'EVIDENCE_PUSH_REVIEW',
  OCR_RETRY: 'EVIDENCE_OCR_RETRY',
} as const;

export type EvidenceReasonCode = (typeof EVIDENCE_REASONS)[keyof typeof EVIDENCE_REASONS];

export const REASON_OPTIONS: Array<{ value: EvidenceReasonCode; label: string }> = [
  { value: EVIDENCE_REASONS.DIFF_CORRECTION, label: '人工修正解析字段' },
  { value: EVIDENCE_REASONS.DIFF_SUPPLEMENT, label: '解析结果补充' },
  { value: EVIDENCE_REASONS.INVOICE_BIND, label: '关联同案发票' },
  { value: EVIDENCE_REASONS.DELETE_MISREGISTERED, label: '误登记删除' },
  { value: EVIDENCE_REASONS.DELETE_REPLACED, label: '补传替换旧件' },
  { value: EVIDENCE_REASONS.PUSH_REVIEW, label: '推送下游审核' },
  { value: EVIDENCE_REASONS.OCR_RETRY, label: '批量补跑 OCR' },
];

export const REASON_LABEL = (code?: string): string =>
  REASON_OPTIONS.find((option) => option.value === code)?.label ?? code ?? '';

export interface EvidenceFieldView {
  code: string;
  value: string;
  evidenceRef: string;
}

/**
 * 读取 `extracted_json.fields`：坏 JSON / 非数组一律空列表，与后端 EvidenceFieldReader 的 fail-closed 口径一致。
 * 这里不生成任何字段，只把服务端已有事实投影给编辑框。
 */
export function parseEvidenceFields(extractedJson?: string): EvidenceFieldView[] {
  if (!extractedJson) return [];
  try {
    const parsed: unknown = JSON.parse(extractedJson);
    if (typeof parsed !== 'object' || parsed === null || !('fields' in parsed)) return [];
    const fields = (parsed as { fields?: unknown }).fields;
    if (!Array.isArray(fields)) return [];
    return fields
      .filter(
        (field): field is Record<string, unknown> =>
          typeof field === 'object' && field !== null,
      )
      .map((field) => ({
        code: String(field.code ?? ''),
        value: String(field.value ?? ''),
        evidenceRef: String(field.evidenceRef ?? ''),
      }))
      .filter((field) => field.code.length > 0);
  } catch {
    return [];
  }
}
