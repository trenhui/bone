package com.bone.procurement.fulfillment.domain.model.invoice;

import com.bone.procurement.fulfillment.domain.FulfillmentErrorCodes;
import com.bone.procurement.fulfillment.domain.FulfillmentErrors;

/** 开票号三型：后付（收货驱动）、里程碑、周期结算。未知类型 fail-closed。 */
public enum InvoiceType {
  /** 后付：必须已收货，金额 ≤ 已收货金额。 */
  POST_PAYMENT,
  /** 里程碑：凭合同里程碑开票，不要求已收货，但仍受 PO 未开票余额约束。 */
  MILESTONE,
  /** 结算：按周期汇总开票，不要求已收货，但仍受 PO 未开票余额约束。 */
  SETTLEMENT;

  public static InvoiceType of(String raw) {
    if (raw == null || raw.isBlank()) {
      return POST_PAYMENT;
    }
    try {
      return valueOf(raw.trim().toUpperCase(java.util.Locale.ROOT));
    } catch (IllegalArgumentException e) {
      throw FulfillmentErrors.of(FulfillmentErrorCodes.INVOICE_TYPE_INVALID, "未知开票类型：" + raw);
    }
  }
}
