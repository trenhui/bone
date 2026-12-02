package com.bone.claim.domain.model.stakeholder;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;

/**
 * 受益人受领份额（借鉴 TPA SaaS 的 benefit_percentage + related_benefit_id）。
 *
 * <p><b>边界（必须先看）</b>：份额在这里是<b>合同权利的记录与校验</b>，不是出金指令。结算单金额仍由理算/核赔决定，本值对象既不参与分账计算，也不得被支付链路当作「自动按份额打款」的依据——不同保司对份额与领款人的组合口径不同，系统代算就是错赔。本类不提供任何“按份额拆金额”的方法，是有意为之。
 *
 * <p><b>空值语义</b>：{@code null} 百分比表示「未登记份额」（存量历史数据都是这种），不是 0%。0 与未登记必须分开：0%
 * 是一个显式的、可校验的声明，未登记则不参与合计校验。
 *
 * <p><b>值域</b>：0 ≤ p ≤ 100，两位小数；关联受益行 ID 为空表示「不依赖其他受益行」。
 *
 * @param percentage 受领百分比（0..100；null=未登记）
 * @param relatedBenefitId 关联的同一案件受益干系人行 ID（可空）
 */
public record BenefitShare(BigDecimal percentage, Long relatedBenefitId) {

  public static final BenefitShare EMPTY = new BenefitShare(null, null);

  public BenefitShare {
    if (percentage != null) {
      // 先判原始值再舍入：100.001 必须先被判越界，不能被 HALF_UP 抹成合法的 100.00。
      // 越界值保留原精度，让 valid() 与写入前校验看得到真实值，不静默修正用户的输入。
      boolean outOfRange =
          percentage.signum() < 0 || percentage.compareTo(BigDecimal.valueOf(100)) > 0;
      if (!outOfRange) {
        percentage = percentage.setScale(2, RoundingMode.HALF_UP);
      }
    }
  }

  /** 空百分比 = 未登记，不参与份额合计校验。 */
  public boolean unregistered() {
    return percentage == null;
  }

  /** 值域是否合法（含未登记视为合法）。 */
  public boolean valid() {
    if (percentage == null) {
      return true;
    }
    return percentage.signum() >= 0 && percentage.compareTo(BigDecimal.valueOf(100)) <= 0;
  }

  /** 展示用百分比文本；未登记返回空串。 */
  public String display() {
    return percentage == null ? "" : percentage.toPlainString() + "%";
  }

  @Override
  public boolean equals(Object other) {
    if (this == other) {
      return true;
    }
    if (!(other instanceof BenefitShare that)) {
      return false;
    }
    return Objects.equals(percentage, that.percentage)
        && Objects.equals(relatedBenefitId, that.relatedBenefitId);
  }

  @Override
  public int hashCode() {
    return Objects.hash(percentage, relatedBenefitId);
  }
}
