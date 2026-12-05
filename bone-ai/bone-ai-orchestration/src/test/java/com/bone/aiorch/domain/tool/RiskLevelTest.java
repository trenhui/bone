package com.bone.aiorch.domain.tool;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

/** 风险分级：等级序关系、R4 永久封闭、未知编码 fail-closed。 */
class RiskLevelTest {

  @Test
  void lower_level_is_within_higher_ceiling() {
    assertThat(RiskLevel.R0.within(RiskLevel.R2)).isTrue();
    assertThat(RiskLevel.R2.within(RiskLevel.R2)).isTrue();
  }

  @Test
  void higher_level_is_not_within_lower_ceiling() {
    assertThat(RiskLevel.R3.within(RiskLevel.R1)).isFalse();
  }

  @Test
  void missing_ceiling_denies_everything() {
    // 无委托 = 无授权。回退成「默认允许」会让漏配变成静默放行。
    assertThat(RiskLevel.R0.within(null)).isFalse();
  }

  @Test
  void only_r4_is_forbidden_to_agent() {
    assertThat(RiskLevel.R4.isForbiddenToAgent()).isTrue();
    assertThat(RiskLevel.R3.isForbiddenToAgent()).isFalse();
  }

  @Test
  void r3_and_r4_require_human_approval_and_r0_to_r2_autonomous() {
    assertThat(RiskLevel.R0.isAutonomous()).isTrue();
    assertThat(RiskLevel.R2.isAutonomous()).isTrue();
    assertThat(RiskLevel.R3.isAutonomous()).isFalse();
    assertThat(RiskLevel.R4.requiresHumanApproval()).isTrue();
  }

  @Test
  void parses_code_with_case_and_blank_tolerance() {
    assertThat(RiskLevel.fromCode(" r2 ")).isEqualTo(RiskLevel.R2);
  }

  @Test
  void blank_or_unknown_code_fails_closed() {
    assertThatThrownBy(() -> RiskLevel.fromCode(null)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> RiskLevel.fromCode("  ")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> RiskLevel.fromCode("R9"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("未知风险等级");
  }
}
