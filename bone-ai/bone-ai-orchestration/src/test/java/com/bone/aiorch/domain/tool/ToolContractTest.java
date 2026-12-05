package com.bone.aiorch.domain.tool;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

/** 能力契约：构造即校验（缺项在装配期暴露，而不是等模型调用时才 500）。 */
class ToolContractTest {

  private static ToolContract valid() {
    return new ToolContract(
        "contract.get",
        "1.0.0",
        "按 id 读取合同",
        RiskLevel.R0,
        true,
        2000,
        "{\"type\":\"object\"}",
        "{\"type\":\"object\"}");
  }

  @Test
  void builds_key_with_version() {
    assertThat(valid().key()).isEqualTo("contract.get@1.0.0");
  }

  @Test
  void r4_is_not_agent_callable() {
    ToolContract sign =
        new ToolContract(
            "contract.sign",
            "1.0.0",
            "签署",
            RiskLevel.R4,
            false,
            2000,
            "{\"type\":\"object\"}",
            "{\"type\":\"object\"}");
    assertThat(sign.agentCallable()).isFalse();
    assertThat(valid().agentCallable()).isTrue();
  }

  @Test
  void rejects_blank_name() {
    assertThatThrownBy(
            () ->
                new ToolContract(
                    " ",
                    "1.0.0",
                    "d",
                    RiskLevel.R0,
                    true,
                    1000,
                    "{\"type\":\"object\"}",
                    "{\"type\":\"object\"}"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("name");
  }

  @Test
  void rejects_missing_risk_level() {
    assertThatThrownBy(
            () ->
                new ToolContract(
                    "contract.get",
                    "1.0.0",
                    "d",
                    null,
                    true,
                    1000,
                    "{\"type\":\"object\"}",
                    "{\"type\":\"object\"}"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("riskLevel");
  }

  @Test
  void rejects_non_positive_timeout() {
    assertThatThrownBy(
            () ->
                new ToolContract(
                    "contract.get",
                    "1.0.0",
                    "d",
                    RiskLevel.R0,
                    true,
                    0,
                    "{\"type\":\"object\"}",
                    "{\"type\":\"object\"}"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("timeoutMs");
  }

  @Test
  void rejects_timeout_above_cap() {
    assertThatThrownBy(
            () ->
                new ToolContract(
                    "contract.get",
                    "1.0.0",
                    "d",
                    RiskLevel.R0,
                    true,
                    ToolContract.MAX_TIMEOUT_MS + 1,
                    "{\"type\":\"object\"}",
                    "{\"type\":\"object\"}"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("上限");
  }

  @Test
  void rejects_at_sign_in_name() {
    // '@' 是 name@version 的分隔符，允许它会让注册键产生歧义（a@b@1.0 vs a@b + 1.0）。
    assertThatThrownBy(
            () ->
                new ToolContract(
                    "a@b",
                    "1.0.0",
                    "d",
                    RiskLevel.R0,
                    true,
                    1000,
                    "{\"type\":\"object\"}",
                    "{\"type\":\"object\"}"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("@");
  }

  @Test
  void rejects_funding_action_registered_below_r4() {
    // 核心用例：把付款类动作登记成 R2，等于让「自动执行 + 事后确认」覆盖资金动作。
    assertThatThrownBy(
            () ->
                new ToolContract(
                    "payment.release",
                    "1.0.0",
                    "放款",
                    RiskLevel.R2,
                    false,
                    1000,
                    "{\"type\":\"object\"}",
                    "{\"type\":\"object\"}"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("至少 R3");

    assertThatThrownBy(
            () ->
                new ToolContract(
                    "contract.sign",
                    "1.0.0",
                    "签署",
                    RiskLevel.R3,
                    false,
                    1000,
                    "{\"type\":\"object\"}",
                    "{\"type\":\"object\"}"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("必须 R4");
  }

  @Test
  void allows_funding_action_at_r4() {
    ToolContract transfer =
        new ToolContract(
            "payment.transfer",
            "1.0.0",
            "转账",
            RiskLevel.R4,
            false,
            1000,
            "{\"type\":\"object\"}",
            "{\"type\":\"object\"}");
    assertThat(transfer.agentCallable()).isFalse();
  }

  @Test
  void read_tool_on_funding_noun_is_not_affected() {
    // 判据只看最后一段动词：payment.status.get 是 R0 查询，不应被敏感词误拦。
    ToolContract read =
        new ToolContract(
            "payment.status.get",
            "1.0.0",
            "查询付款状态",
            RiskLevel.R0,
            true,
            1000,
            "{\"type\":\"object\"}",
            "{\"type\":\"object\"}");
    assertThat(read.riskLevel()).isEqualTo(RiskLevel.R0);
  }
}
