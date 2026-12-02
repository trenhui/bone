package com.bone.claim.domain.model.claim.projection;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 详情投影的 currentOwnerRole 派生口径。
 *
 * <p>与 externalStatus 同源的 fail-soft：状态是脏值/空值时返回 null 而不是抛异常—— 详情链路是读侧，一条脏历史数据不该让整个案件详情
 * 500；前端据此降级为「待分配」。
 */
class ClaimWithItemsProjectionOwnerRoleTest {

  @Test
  @DisplayName("合法状态派生岗位名，与 ClaimStatus.ownerRole() 同源")
  void derivesOwnerRole() {
    ClaimWithItemsProjection row = new ClaimWithItemsProjection();
    row.setStatus("PRE_EXAMINED");
    assertThat(row.currentOwnerRole()).isEqualTo("PRE_EXAM");

    row.setStatus("REVIEWING");
    assertThat(row.currentOwnerRole()).isEqualTo("REVIEW");

    row.setStatus("CLOSED_REJECTED");
    assertThat(row.currentOwnerRole()).isEqualTo("NONE");
  }

  @Test
  @DisplayName("空状态与未知状态返回 null，不抛异常污染读链路")
  void failSoftOnBadStatus() {
    ClaimWithItemsProjection row = new ClaimWithItemsProjection();
    assertThat(row.currentOwnerRole()).isNull();

    row.setStatus("NOT_A_REAL_STATUS");
    assertThat(row.currentOwnerRole()).isNull();
  }
}
