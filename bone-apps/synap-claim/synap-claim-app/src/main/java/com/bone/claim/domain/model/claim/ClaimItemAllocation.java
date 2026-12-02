package com.bone.claim.domain.model.claim;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

/**
 * 初审核定金额按明细分摊（领域规则，从应用服务回迁）。
 *
 * <p><b>为什么属于领域</b>：分摊口径是业务不变量而非编排步骤——Σ 合理费用必须等于 min(案件核定额, Σ 明细金额)，
 * 且每行不超过该行明细金额（否则理算基准会把没发生的费用算进去）。放在应用服务里，改初审/复核两条路径时就可能出现两套口径。
 *
 * <p><b>算法：累计比例 + 尾差吸收</b>。每行目标 = round(核定额 × 累计金额 / 总金额, 2)，行份额 = 相邻目标差； 最后一行直接吃下剩余额度。逐行独立四舍五入会带来
 * 1 分钱级别的偏差，累计法把偏差挤到最后一行，守恒恒成立。
 *
 * <p><b>不改聚合持久化</b>：这里只改 {@link ClaimItem} 的领域状态，保存仍由应用服务在同一事务内逐行完成。
 */
public final class ClaimItemAllocation {

  private static final int SCALE = 2;

  private ClaimItemAllocation() {}

  /**
   * 把核定额分摊到明细。
   *
   * @return 是否真的写入了状态；false 表示无需分摊（未核定/零核定/空明细/总额非正），调用方不应产生空写库
   */
  public static boolean allocate(List<ClaimItem> items, BigDecimal approvedAmount) {
    if (items == null
        || items.isEmpty()
        || approvedAmount == null
        || approvedAmount.signum() <= 0) {
      return false;
    }
    BigDecimal total = BigDecimal.ZERO;
    for (ClaimItem item : items) {
      total = total.add(item.getAmount());
    }
    if (total.signum() <= 0) {
      return false;
    }
    BigDecimal approved = approvedAmount.min(total);
    BigDecimal amountCum = BigDecimal.ZERO;
    BigDecimal assignedCum = BigDecimal.ZERO;
    for (int i = 0; i < items.size(); i++) {
      ClaimItem item = items.get(i);
      amountCum = amountCum.add(item.getAmount());
      boolean last = i == items.size() - 1;
      BigDecimal targetCum =
          last ? approved : approved.multiply(amountCum).divide(total, SCALE, RoundingMode.HALF_UP);
      BigDecimal share = targetCum.subtract(assignedCum);
      if (share.signum() < 0) {
        share = BigDecimal.ZERO; // 前序四舍五入超拨时兜底，由最后一行吸收
      }
      if (share.compareTo(item.getAmount()) > 0) {
        share = item.getAmount();
      }
      item.approveValidAmount(share);
      assignedCum = assignedCum.add(share);
    }
    return true;
  }
}
