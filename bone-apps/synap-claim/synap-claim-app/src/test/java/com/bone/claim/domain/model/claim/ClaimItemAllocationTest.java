package com.bone.claim.domain.model.claim;

import static org.assertj.core.api.Assertions.assertThat;

import com.bone.claim.domain.model.claim.valueobject.ItemCategory;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 初审核定分摊：守恒（不丢不超）、逐行不超额、尾差只落最后一行。 */
class ClaimItemAllocationTest {

  @Test
  @DisplayName("累计比例法：Σ合理费用 == 核定额，单行不超过明细金额")
  void conservesApprovedAmount() {
    List<ClaimItem> items = List.of(item(1L, "100"), item(2L, "100"), item(3L, "100"));

    boolean changed = ClaimItemAllocation.allocate(items, new BigDecimal("100"));

    assertThat(changed).isTrue();
    assertThat(items)
        .extracting(ClaimItem::getValidAmount)
        .containsExactly(new BigDecimal("33.33"), new BigDecimal("33.34"), new BigDecimal("33.33"));
    assertThat(items)
        .extracting(ClaimItem::getInvalidAmount)
        .containsExactly(new BigDecimal("66.67"), new BigDecimal("66.66"), new BigDecimal("66.67"));
    assertThat(sum(items, ClaimItem::getValidAmount)).isEqualByComparingTo("100");
  }

  @Test
  @DisplayName("核定额超过明细总额时按总额封顶，不产生凭空赔付")
  void capsAtItemTotal() {
    List<ClaimItem> items = List.of(item(1L, "10"), item(2L, "20"));

    ClaimItemAllocation.allocate(items, new BigDecimal("999"));

    assertThat(items.get(0).getValidAmount()).isEqualByComparingTo("10");
    assertThat(items.get(1).getValidAmount()).isEqualByComparingTo("20");
    assertThat(sum(items, ClaimItem::getInvalidAmount)).isEqualByComparingTo("0");
  }

  @Test
  @DisplayName("分钱场景尾差由最后一行吸收：1 分钱只落到一行")
  void tailAbsorbsRounding() {
    List<ClaimItem> items = List.of(item(1L, "0.01"), item(2L, "0.01"), item(3L, "0.01"));

    ClaimItemAllocation.allocate(items, new BigDecimal("0.02"));

    assertThat(items)
        .extracting(ClaimItem::getValidAmount)
        .containsExactly(new BigDecimal("0.01"), new BigDecimal("0.00"), new BigDecimal("0.01"));
    assertThat(sum(items, ClaimItem::getValidAmount)).isEqualByComparingTo("0.02");
  }

  @Test
  @DisplayName("未核定/零核定/空明细不产生空写库，也不越权定价")
  void noAllocationWhenNotApplicable() {
    List<ClaimItem> items = List.of(item(1L, "10"));
    assertThat(ClaimItemAllocation.allocate(items, null)).isFalse();
    assertThat(ClaimItemAllocation.allocate(items, BigDecimal.ZERO)).isFalse();
    assertThat(ClaimItemAllocation.allocate(List.of(), BigDecimal.TEN)).isFalse();
    assertThat(items.get(0).getValidAmount()).isEqualByComparingTo("0");
    assertThat(items.get(0).getInvalidAmount()).isEqualByComparingTo("0");
  }

  private static ClaimItem item(long id, String amount) {
    return ClaimItem.of(
        id,
        0L,
        266400019001L,
        "治疗费",
        "Z554",
        ItemCategory.SERVICE,
        BigDecimal.ONE,
        new BigDecimal(amount),
        new BigDecimal(amount));
  }

  private static BigDecimal sum(
      List<ClaimItem> items, java.util.function.Function<ClaimItem, BigDecimal> getter) {
    return items.stream().map(getter).reduce(BigDecimal.ZERO, BigDecimal::add);
  }
}
