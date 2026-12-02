package com.bone.claim.domain.model.stakeholder;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 角色词汇表：中文名与核对顺序只能有一个真源，否则前端与服务端迟早漂移。 */
class StakeholderRoleTest {

  @Test
  @DisplayName("角色中文名与审核顺序收在枚举里")
  void labelAndOrderAreDomainFacts() {
    assertThat(StakeholderRole.INSURED.label()).isEqualTo("出险人");
    assertThat(StakeholderRole.PAYEE.label()).isEqualTo("领款人");
    assertThat(StakeholderRole.BENEFICIARY.label()).isEqualTo("受益人");
    assertThat(StakeholderRole.INSURED.reviewOrder())
        .isLessThan(StakeholderRole.PAYEE.reviewOrder())
        .isLessThan(StakeholderRole.BENEFICIARY.reviewOrder());
  }

  @Test
  @DisplayName("容错解析：大小写/空白归一，未知角色不冒充已知角色")
  void tolerantParsing() {
    assertThat(StakeholderRole.fromCode(" payee ")).contains(StakeholderRole.PAYEE);
    assertThat(StakeholderRole.fromCode(null)).isEmpty();
    assertThat(StakeholderRole.fromCode("CUSTOM")).isEmpty();
    assertThat(StakeholderRole.labelOf("CUSTOM")).isEqualTo("CUSTOM");
    assertThat(StakeholderRole.orderOf("CUSTOM")).isEqualTo(StakeholderRole.UNKNOWN_ORDER);
  }
}
