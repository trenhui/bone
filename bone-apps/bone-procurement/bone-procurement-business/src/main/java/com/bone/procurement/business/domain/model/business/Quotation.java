package com.bone.procurement.business.domain.model.business;

import java.math.BigDecimal;
import java.util.Date;
import java.util.Objects;

/** 报价事实；AI 评分与推荐只作为建议字段，不产生授标或淘汰结论。 */
public record Quotation(
    Long tenantId,
    String quoteId,
    String rfxNo,
    String supplierId,
    BigDecimal amount,
    String currency,
    Date validUntil,
    BigDecimal aiScore,
    String aiRecommendation,
    /** 技术评审结论：PENDING（未评）/ PASSED / FAILED。 */
    String technicalStatus,
    /** 技术评分 0-100，可选；不参与商务比价排序。 */
    BigDecimal technicalScore) {

  public static final String TECHNICAL_PENDING = "PENDING";
  public static final String TECHNICAL_PASSED = "PASSED";
  public static final String TECHNICAL_FAILED = "FAILED";

  public Quotation {
    if (tenantId == null || tenantId <= 0) {
      throw new IllegalArgumentException("缺失登录态租户，fail-closed");
    }
    for (String required : new String[] {quoteId, rfxNo, supplierId, currency}) {
      if (required == null || required.isBlank()) {
        throw new IllegalArgumentException("报价必备字段不得为空");
      }
    }
    Objects.requireNonNull(amount, "报价金额");
    Objects.requireNonNull(validUntil, "报价有效期");
    if (technicalStatus == null || technicalStatus.isBlank()) {
      technicalStatus = TECHNICAL_PENDING;
    } else {
      technicalStatus = technicalStatus.trim().toUpperCase(java.util.Locale.ROOT);
    }
    if (!TECHNICAL_PENDING.equals(technicalStatus)
        && !TECHNICAL_PASSED.equals(technicalStatus)
        && !TECHNICAL_FAILED.equals(technicalStatus)) {
      throw new IllegalArgumentException("未知技术评审结论：" + technicalStatus);
    }
    if (technicalScore != null
        && (technicalScore.signum() < 0 || technicalScore.compareTo(new BigDecimal("100")) > 0)) {
      throw new IllegalArgumentException("技术评分必须在 0-100 之间");
    }
  }

  /** 技术评审只改评审字段，报价事实（金额/币种/有效期）不可变。 */
  public Quotation withTechnicalResult(String status, BigDecimal score) {
    return new Quotation(
        tenantId,
        quoteId,
        rfxNo,
        supplierId,
        amount,
        currency,
        validUntil,
        aiScore,
        aiRecommendation,
        status,
        score);
  }
}
