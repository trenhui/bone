package com.bone.claim.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.claim.ClaimItem;
import com.bone.claim.domain.model.claim.projection.ClaimHeadProjection;
import com.bone.claim.domain.model.quota.QuotaChangeLog;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 响应视图的证件号掩码钉子：列表/查询/保全记录都不回传明文，实体内部仍持真实值。 */
@DisplayName("响应视图：真实证件号入库，出视图时加星")
class ResponseViewPiiMaskTest {

  private static final String CERT = "110101199001011234";
  private static final String MASKED = "110101********1234";

  @Test
  @DisplayName("案件头投影（列表/查询/待办共用）构造时即加星")
  void claimHeadProjectionMasksCert() {
    ClaimCase claim =
        ClaimCase.draft(
            1L,
            0L,
            2L,
            "P-PII-1",
            7L,
            CERT,
            "OUTPATIENT",
            "",
            "",
            Instant.now(),
            null,
            "idem-head-mask-1",
            "v1",
            List.of(
                ClaimItem.of(
                    1L,
                    0L,
                    1L,
                    "门诊诊查费",
                    "SERVICE",
                    null,
                    BigDecimal.ONE,
                    BigDecimal.ONE,
                    BigDecimal.ONE)));

    assertThat(ClaimHeadProjection.from(claim).insuredIdHash()).isEqualTo(MASKED);
    // 第二证据：掩码发生在视图层，聚合根仍然持有真实证件号供内部关联使用。
    assertThat(claim.getInsuredIdHash()).isEqualTo(CERT);
  }

  @Test
  @DisplayName("额度保全记录视图构造时即加星")
  void quotaChangeViewMasksCert() {
    QuotaChangeLog change =
        QuotaChangeLog.of(
            1L,
            0L,
            2L,
            "P-PII-1",
            CERT,
            QuotaChangeLog.TYPE_INIT,
            BigDecimal.ZERO,
            BigDecimal.TEN,
            "op-1",
            "管理员",
            "",
            Instant.now());

    assertThat(QuotaConfigApplicationService.QuotaChangeView.from(change).insuredIdHash())
        .isEqualTo(MASKED);
    assertThat(change.getInsuredIdHash()).isEqualTo(CERT);
  }
}
