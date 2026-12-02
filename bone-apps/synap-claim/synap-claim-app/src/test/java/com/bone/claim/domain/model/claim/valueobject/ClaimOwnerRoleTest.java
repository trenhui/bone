package com.bone.claim.domain.model.claim.valueobject;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 状态 → 责任岗位映射：审核详情页缺口表「谁负责」的唯一真源。
 *
 * <p>为什么要钉全 16 个状态：映射写错的表现不是报错，而是「把初审单挂给核赔岗」—— 审核员照着错误岗位找人，单子就压在那。新增/改状态必须同步本测试，否则漏映射会静默落到 NONE。
 */
class ClaimOwnerRoleTest {

  @Test
  @DisplayName("16 个状态全部有明确岗位，无遗漏落到 NONE（除终态拒赔）")
  void everyStatusHasExplicitOwner() {
    assertThat(ClaimStatus.DRAFT.ownerRole()).isEqualTo(ClaimOwnerRole.INTAKE);
    assertThat(ClaimStatus.ACCEPTED.ownerRole()).isEqualTo(ClaimOwnerRole.INTAKE);
    assertThat(ClaimStatus.EVIDENCE_SUBMITTING.ownerRole()).isEqualTo(ClaimOwnerRole.INTAKE);

    assertThat(ClaimStatus.PENDING_PRE_EXAM.ownerRole()).isEqualTo(ClaimOwnerRole.PRE_EXAM);
    assertThat(ClaimStatus.PRE_EXAMINING.ownerRole()).isEqualTo(ClaimOwnerRole.PRE_EXAM);
    assertThat(ClaimStatus.AUTO_PRE_EXAMINING.ownerRole()).isEqualTo(ClaimOwnerRole.PRE_EXAM);
    assertThat(ClaimStatus.PRE_EXAMINED.ownerRole()).isEqualTo(ClaimOwnerRole.PRE_EXAM);

    assertThat(ClaimStatus.PENDING_ADJUST.ownerRole()).isEqualTo(ClaimOwnerRole.ADJUST);
    assertThat(ClaimStatus.ADJUSTING.ownerRole()).isEqualTo(ClaimOwnerRole.ADJUST);
    assertThat(ClaimStatus.ADJUSTED.ownerRole()).isEqualTo(ClaimOwnerRole.ADJUST);

    assertThat(ClaimStatus.REVIEWING.ownerRole()).isEqualTo(ClaimOwnerRole.REVIEW);
    assertThat(ClaimStatus.RE_REVIEW_PENDING.ownerRole()).isEqualTo(ClaimOwnerRole.REVIEW);
    assertThat(ClaimStatus.RE_REVIEW_PASSED.ownerRole()).isEqualTo(ClaimOwnerRole.REVIEW);

    assertThat(ClaimStatus.FINISHED.ownerRole()).isEqualTo(ClaimOwnerRole.FUND);
    assertThat(ClaimStatus.APPEALING.ownerRole()).isEqualTo(ClaimOwnerRole.APPEAL);
    assertThat(ClaimStatus.CLOSED_REJECTED.ownerRole()).isEqualTo(ClaimOwnerRole.NONE);
  }

  @Test
  @DisplayName("复核三态（44/43/46）都归核赔岗，不因独立复审通过而错归资金")
  void reReviewStaysWithReview() {
    assertThat(ClaimStatus.RE_REVIEW_PASSED.ownerRole()).isEqualTo(ClaimOwnerRole.REVIEW);
    assertThat(ClaimStatus.RE_REVIEW_PENDING.ownerRole()).isEqualTo(ClaimOwnerRole.REVIEW);
    assertThat(ClaimStatus.REVIEWING.ownerRole()).isEqualTo(ClaimOwnerRole.REVIEW);
  }
}
