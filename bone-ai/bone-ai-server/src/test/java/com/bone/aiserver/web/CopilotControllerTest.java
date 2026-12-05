package com.bone.aiserver.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.ai.gateway.application.LlmGatewayApplicationService;
import com.bone.ai.gateway.config.LlmGatewayProperties;
import com.bone.ai.gateway.domain.LlmRequest;
import com.bone.ai.gateway.domain.LlmResponse;
import com.bone.core.tenant.context.TenantContext;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

class CopilotControllerTest {

  private final LlmGatewayApplicationService llm = mock(LlmGatewayApplicationService.class);
  private final LlmGatewayProperties props = new LlmGatewayProperties();

  private CopilotController controller() {
    props.setModel("deepseek-flash");
    return new CopilotController(llm, props);
  }

  private void stubAnswer() {
    when(llm.invoke(any()))
        .thenReturn(new LlmResponse("建议内容", "deepseek-flash", "STOP", null, "req-1"));
  }

  @Test
  void ask_usesServerOwnedPromptAndReturnsRealResponse() {
    stubAnswer();
    CopilotController.AskResponse result =
        controller()
            .ask(new CopilotController.AskRequest("采购 100 台电脑", "采购", "trace-1", "42"), null)
            .getData();

    assertThat(result.answer()).isEqualTo("建议内容");
    assertThat(result.traceId()).isEqualTo("trace-1");
    assertThat(result.requestId()).isEqualTo("req-1");
    assertThat(result.domain()).isEqualTo("采购");
    assertThat(result.model()).isEqualTo("deepseek-flash");

    var captor = org.mockito.ArgumentCaptor.forClass(LlmRequest.class);
    verify(llm).invoke(captor.capture());
    LlmRequest sent = captor.getValue();
    assertThat(sent.model()).isEqualTo("deepseek-flash");
    assertThat(sent.scenario()).isEqualTo("copilot");
    assertThat(sent.messages()).hasSize(2);
    assertThat(sent.messages().get(0).role()).isEqualTo("system");
    assertThat(sent.messages().get(0).content()).contains("采购协同域", "不得声称已执行");
    assertThat(sent.messages().get(1).content()).isEqualTo("采购 100 台电脑");
  }

  @Test
  void ask_prefersGatewayTenant_andClearsContext() {
    stubAnswer();
    AtomicReference<String> seen = new AtomicReference<>();
    when(llm.invoke(any()))
        .thenAnswer(
            inv -> {
              seen.set(TenantContext.getTenantId());
              return new LlmResponse("ok", "m", "STOP", null, null);
            });

    controller().ask(new CopilotController.AskRequest("目标", "通用", null, "42"), "99");
    assertThat(seen.get()).isEqualTo("99");
    assertThat(TenantContext.getTenantId()).isNull();
  }

  @Test
  void ask_rejectsEmptyOrOversizedGoal() {
    assertThatThrownBy(
            () -> controller().ask(new CopilotController.AskRequest("  ", "通用", null, "1"), null))
        .isInstanceOf(IllegalArgumentException.class);
    String tooLong = "x".repeat(2001);
    assertThatThrownBy(
            () ->
                controller().ask(new CopilotController.AskRequest(tooLong, "通用", null, "1"), null))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void ask_requiresTenantContext() {
    assertThatThrownBy(
            () -> controller().ask(new CopilotController.AskRequest("目标", "通用", null, null), null))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("租户上下文");
  }
}
