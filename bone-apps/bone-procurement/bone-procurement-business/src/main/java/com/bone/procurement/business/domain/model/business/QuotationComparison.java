package com.bone.procurement.business.domain.model.business;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Objects;

/** 只读比价投影；不可比报价保留原因码但不进入有效候选排序。 */
public record QuotationComparison(
    String quoteId,
    String supplierId,
    BigDecimal amount,
    String currency,
    boolean comparable,
    String reasonCode,
    String aiRecommendation) {

  public static List<QuotationComparison> compare(
      List<Quotation> quotations, String budgetCurrency, Date now) {
    Objects.requireNonNull(quotations, "报价列表");
    Objects.requireNonNull(budgetCurrency, "预算币种");
    Objects.requireNonNull(now, "当前时间");

    // 两阶段评标：一旦该 RFx 出现任一技术评审结论，商务比价只纳入技术通过者；
    // 未评审的报价不进入候选，避免「未评先中」。全为 PENDING 时保持纯价格比价的兼容行为。
    boolean technicalStageActive =
        quotations.stream().anyMatch(q -> !Quotation.TECHNICAL_PENDING.equals(q.technicalStatus()));
    List<QuotationComparison> candidates =
        quotations.stream()
            .map(q -> project(q, budgetCurrency, now, technicalStageActive))
            .toList();
    List<QuotationComparison> sorted =
        candidates.stream()
            .filter(QuotationComparison::comparable)
            .sorted(Comparator.comparing(QuotationComparison::amount))
            .toList();
    List<QuotationComparison> incomparable =
        candidates.stream().filter(c -> !c.comparable()).toList();
    return java.util.stream.Stream.concat(sorted.stream(), incomparable.stream()).toList();
  }

  private static QuotationComparison project(
      Quotation q, String budgetCurrency, Date now, boolean technicalStageActive) {
    if (technicalStageActive) {
      if (Quotation.TECHNICAL_FAILED.equals(q.technicalStatus())) {
        return new QuotationComparison(
            q.quoteId(),
            q.supplierId(),
            q.amount(),
            q.currency(),
            false,
            "TECHNICAL_FAILED",
            q.aiRecommendation());
      }
      if (Quotation.TECHNICAL_PENDING.equals(q.technicalStatus())) {
        return new QuotationComparison(
            q.quoteId(),
            q.supplierId(),
            q.amount(),
            q.currency(),
            false,
            "TECHNICAL_PENDING",
            q.aiRecommendation());
      }
    }
    if (!budgetCurrency.equalsIgnoreCase(q.currency())) {
      return new QuotationComparison(
          q.quoteId(),
          q.supplierId(),
          q.amount(),
          q.currency(),
          false,
          "CURRENCY_MISMATCH",
          q.aiRecommendation());
    }
    if (!now.before(q.validUntil())) {
      return new QuotationComparison(
          q.quoteId(),
          q.supplierId(),
          q.amount(),
          q.currency(),
          false,
          "EXPIRED",
          q.aiRecommendation());
    }
    return new QuotationComparison(
        q.quoteId(), q.supplierId(), q.amount(), q.currency(), true, null, q.aiRecommendation());
  }
}
