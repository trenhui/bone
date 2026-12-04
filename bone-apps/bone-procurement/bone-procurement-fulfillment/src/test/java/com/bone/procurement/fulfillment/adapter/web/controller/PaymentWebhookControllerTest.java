package com.bone.procurement.fulfillment.adapter.web.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.core.model.ApiResponse;
import com.bone.procurement.fulfillment.application.PaymentInboundService;
import com.bone.procurement.fulfillment.domain.model.payment.PaymentRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.access.prepost.PreAuthorize;

/** 付款 Webhook 契约：租户取头、默认关闭、权限码声明、回执不回显付款事实。 */
class PaymentWebhookControllerTest {

  private PaymentInboundService inbound;
  private PaymentWebhookController controller;

  @BeforeEach
  void setUp() {
    inbound = mock(PaymentInboundService.class);
    controller = new PaymentWebhookController(inbound);
  }

  @Test
  void tenantFromHeaderNotBody() {
    String raw = "{\"tenant_id\":999,\"requestNo\":\"PAY-1\"}";
    when(inbound.apply(eq(raw), eq("sig"), eq("1"))).thenReturn(null);

    ApiResponse<?> response = controller.receive(raw, "sig", "1");

    assertThat(response.getData()).isNull();
    verify(inbound).apply(eq(raw), eq("sig"), eq("1"));
  }

  @Test
  void paidEventReturnsNoBusinessData() {
    PaymentRequest paid = new PaymentRequest();
    paid.setStatus("PAID");
    when(inbound.apply(any(), any(), any())).thenReturn(paid);

    ApiResponse<?> response = controller.receive("raw", "sig", "1");

    assertThat(response.getData()).isNull();
  }

  @Test
  void endpointIsDefaultOffAndAuthorized() throws Exception {
    ConditionalOnProperty cond =
        PaymentWebhookController.class.getAnnotation(ConditionalOnProperty.class);
    assertThat(cond).isNotNull();
    assertThat(cond.prefix()).isEqualTo("bone.procurement.finance-acl");
    assertThat(cond.havingValue()).isEqualTo("true");
    PreAuthorize pre =
        PaymentWebhookController.class
            .getMethod("receive", String.class, String.class, String.class)
            .getAnnotation(PreAuthorize.class);
    assertThat(pre).isNotNull();
    assertThat(pre.value()).contains("procurement:fulfillment:write");
  }
}
