package com.bone.aiorch.domain.tool;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

/** 委托身份：三项身份缺一即拒（缺项意味着审计与降权失效都无法定位到人）。 */
class ToolCallerTest {

  @Test
  void builds_audit_tag() {
    assertThat(new ToolCaller("u1", "agent-a", "7", RiskLevel.R2).auditTag())
        .isEqualTo("7:u1:agent-a");
  }

  @Test
  void rejects_blank_identity_fields() {
    assertThatThrownBy(() -> new ToolCaller(" ", "agent-a", "7", RiskLevel.R0))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("userId");
    assertThatThrownBy(() -> new ToolCaller("u1", null, "7", RiskLevel.R0))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("agentId");
    assertThatThrownBy(() -> new ToolCaller("u1", "agent-a", "", RiskLevel.R0))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("tenantId");
  }

  @Test
  void rejects_missing_ceiling() {
    assertThatThrownBy(() -> new ToolCaller("u1", "agent-a", "7", null))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("riskCeiling");
  }
}
