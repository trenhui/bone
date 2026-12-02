package com.bone.procurement.fulfillment.adapter.web.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.core.model.ApiResponse;
import com.bone.procurement.fulfillment.application.FinanceMatchInboundService;
import com.bone.procurement.fulfillment.domain.model.invoice.InvoiceSubmission;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.access.prepost.PreAuthorize;

/** Webhook 契约 TDD：租户取头不采信 body、验签失败零数据回显、默认关闭与权限码声明。 */
class FinanceMatchControllerContractTest {

  private FinanceMatchInboundService inbound;
  private FinanceMatchWebhookController controller;

  @BeforeEach
  void setUp() {
    inbound = mock(FinanceMatchInboundService.class);
    controller = new FinanceMatchWebhookController(inbound);
  }

  @Test
  void tenantFromHeaderNotBody() {
    String raw = "{\"tenant_id\":999,\"vendor_id\":\"HACK\",\"matchStatus\":\"MATCHED\"}";
    when(inbound.apply(eq(raw), eq("sig"), eq("1"))).thenReturn(null);
    ApiResponse<?> response = controller.receive(raw, "sig", "1");
    assertThat(response).isNotNull();
    verify(inbound).apply(eq(raw), eq("sig"), eq("1"));
  }

  @Test
  void failedVerificationReturnsNoBusinessData() {
    when(inbound.apply(any(), any(), any())).thenReturn(null);
    ApiResponse<?> response = controller.receive("raw", "bad", "1");
    assertThat(response).isNotNull();
    assertThat(response.getData()).isNull();
  }

  @Test
  void validEventReturnsNoBusinessData() {
    InvoiceSubmission inv = new InvoiceSubmission();
    inv.setStatus("MATCHED");
    when(inbound.apply(any(), any(), any())).thenReturn(inv);
    ApiResponse<?> response = controller.receive("raw", "sig", "1");
    // Webhook 回执：即便回写成功也不回显发票实体（防 PII/租户信息泄露）
    assertThat(response.getData()).isNull();
  }

  @Test
  void endpointIsDefaultOffAndAuthorized() throws Exception {
    ConditionalOnProperty cond =
        FinanceMatchWebhookController.class.getAnnotation(ConditionalOnProperty.class);
    assertThat(cond).isNotNull();
    assertThat(cond.prefix()).isEqualTo("bone.procurement.finance-acl");
    assertThat(cond.havingValue()).isEqualTo("true");
    PreAuthorize pre =
        FinanceMatchWebhookController.class
            .getMethod("receive", String.class, String.class, String.class)
            .getAnnotation(PreAuthorize.class);
    assertThat(pre).isNotNull();
    assertThat(pre.value()).contains("procurement:fulfillment:write");
  }
}
