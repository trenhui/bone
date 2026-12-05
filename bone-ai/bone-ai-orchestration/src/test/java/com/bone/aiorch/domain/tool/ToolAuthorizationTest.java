package com.bone.aiorch.domain.tool;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

/** 授权判定：真子集语义 + R4 恒拒 + 上限缺失拒。 */
class ToolAuthorizationTest {

  private static ToolContract tool(RiskLevel level) {
    return new ToolContract(
        "t", "1.0.0", "测试工具", level, true, 1000, "{\"type\":\"object\"}", "{\"type\":\"object\"}");
  }

  @Test
  void permits_tool_at_or_below_ceiling() {
    assertThat(ToolAuthorization.permits(tool(RiskLevel.R1), RiskLevel.R2)).isTrue();
    assertThat(ToolAuthorization.permits(tool(RiskLevel.R2), RiskLevel.R2)).isTrue();
  }

  @Test
  void denies_tool_above_ceiling() {
    assertThat(ToolAuthorization.permits(tool(RiskLevel.R2), RiskLevel.R1)).isFalse();
  }

  @Test
  void denies_r4_even_when_ceiling_is_r4() {
    // 关键用例：上限配到 R4 也不能让签署类工具对 Agent 开放，否则「调高配置」就成了绕过审批的手段。
    assertThat(ToolAuthorization.permits(tool(RiskLevel.R4), RiskLevel.R4)).isFalse();
  }

  @Test
  void denies_when_ceiling_missing_or_contract_missing() {
    assertThat(ToolAuthorization.permits(tool(RiskLevel.R0), null)).isFalse();
    assertThat(ToolAuthorization.permits(null, RiskLevel.R4)).isFalse();
  }

  @Test
  void ensure_denial_message_carries_consequence() {
    assertThatThrownBy(() -> ToolAuthorization.ensure(tool(RiskLevel.R4), RiskLevel.R4))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("永久封闭");
    assertThatThrownBy(() -> ToolAuthorization.ensure(tool(RiskLevel.R3), RiskLevel.R1))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("高于委托上限");
  }
}
