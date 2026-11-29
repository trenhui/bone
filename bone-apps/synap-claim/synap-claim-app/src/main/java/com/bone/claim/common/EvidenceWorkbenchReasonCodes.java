package com.bone.claim.common;

/**
 * 影像作业台受控原因码字典。
 *
 * <p>写操作必须带原因码并原样落作业台审计轨迹；前端下拉与后端校验共用这套码， 避免「界面写中文、后端记另一套」导致事后无法归因。原因码不是错误码，不进入 HTTP 状态映射。
 */
public final class EvidenceWorkbenchReasonCodes {

  /** 人工修正解析字段（增量 diff）。 */
  public static final String DIFF_CORRECTION = "EVIDENCE_DIFF_CORRECTION";

  /** 解析结果补充录入后保存。 */
  public static final String DIFF_SUPPLEMENT = "EVIDENCE_DIFF_SUPPLEMENT";

  /** 将材料关联到同案发票。 */
  public static final String INVOICE_BIND = "EVIDENCE_INVOICE_BIND";

  /** 误登记材料删除。 */
  public static final String DELETE_MISREGISTERED = "EVIDENCE_DELETE_MISREGISTERED";

  /** 材料补传后替换旧件。 */
  public static final String DELETE_REPLACED = "EVIDENCE_DELETE_REPLACED";

  /** 批量推送下游审核/理算。 */
  public static final String PUSH_REVIEW = "EVIDENCE_PUSH_REVIEW";

  /** 批量补跑 OCR。 */
  public static final String OCR_RETRY = "EVIDENCE_OCR_RETRY";

  private EvidenceWorkbenchReasonCodes() {}
}
