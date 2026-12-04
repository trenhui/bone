package com.bone.procurement.fulfillment.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.procurement.fulfillment.domain.model.payment.PaymentRequest;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort.PaymentRecordedEvent;
import java.math.BigDecimal;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 付款 INBOUND TDD：验签失败/无对应请求/金额币种不一致一律不回写。 */
class PaymentInboundServiceTest {

  private FinanceAclPort financeAcl;
  private PaymentRequestApplicationService paymentRequestService;
  private PaymentInboundService inbound;

  @BeforeEach
  void setUp() {
    financeAcl = mock(FinanceAclPort.class);
    paymentRequestService = mock(PaymentRequestApplicationService.class);
    inbound = new PaymentInboundService(financeAcl, paymentRequestService);
  }

  private PaymentRequest requested(String amount, String currency) {
    PaymentRequest request = new PaymentRequest();
    request.setTenantId(1L);
    request.setRequestNo("PAY-INV-1");
    request.setAmount(new BigDecimal(amount));
    request.setCurrency(currency);
    request.setStatus("REQUESTED");
    return request;
  }

  @Test
  void validPaymentEventMarksPaid() {
    PaymentRecordedEvent event =
        new PaymentRecordedEvent(1L, "PAY-INV-1", "PAY-EVT-1", new BigDecimal("10.0000"), "CNY");
    when(financeAcl.verifyAndDecodePayment(eq("raw"), eq("sig"), eq("1")))
        .thenReturn(Optional.of(event));
    when(paymentRequestService.findByNo(1L, "PAY-INV-1"))
        .thenReturn(Optional.of(requested("10.0000", "CNY")));
    PaymentRequest paid = requested("10.0000", "CNY");
    paid.setStatus("PAID");
    when(paymentRequestService.markPaid(1L, "PAY-INV-1", "PAY-EVT-1")).thenReturn(paid);

    PaymentRequest result = inbound.apply("raw", "sig", "1");

    assertThat(result.getStatus()).isEqualTo("PAID");
    verify(paymentRequestService).markPaid(1L, "PAY-INV-1", "PAY-EVT-1");
  }

  @Test
  void badSignatureDoesNotMarkPaid() {
    when(financeAcl.verifyAndDecodePayment(any(), any(), any())).thenReturn(Optional.empty());
    assertThat(inbound.apply("raw", "bad", "1")).isNull();
    verify(paymentRequestService, never()).markPaid(anyLong(), any(), any());
  }

  @Test
  void unknownRequestDoesNotMarkPaid() {
    PaymentRecordedEvent event = new PaymentRecordedEvent(1L, "PAY-INV-1", "PAY-EVT-1", null, null);
    when(financeAcl.verifyAndDecodePayment(any(), any(), any())).thenReturn(Optional.of(event));
    when(paymentRequestService.findByNo(1L, "PAY-INV-1")).thenReturn(Optional.empty());

    assertThat(inbound.apply("raw", "sig", "1")).isNull();
    verify(paymentRequestService, never()).markPaid(anyLong(), any(), any());
  }

  @Test
  void amountOrCurrencyMismatchDoesNotMarkPaid() {
    PaymentRecordedEvent amountMismatch =
        new PaymentRecordedEvent(1L, "PAY-INV-1", "PAY-EVT-1", new BigDecimal("99.0000"), "CNY");
    when(financeAcl.verifyAndDecodePayment(any(), any(), any()))
        .thenReturn(Optional.of(amountMismatch));
    when(paymentRequestService.findByNo(1L, "PAY-INV-1"))
        .thenReturn(Optional.of(requested("10.0000", "CNY")));
    assertThat(inbound.apply("raw", "sig", "1")).isNull();

    PaymentRecordedEvent currencyMismatch =
        new PaymentRecordedEvent(1L, "PAY-INV-1", "PAY-EVT-1", new BigDecimal("10.0000"), "USD");
    when(financeAcl.verifyAndDecodePayment(any(), any(), any()))
        .thenReturn(Optional.of(currencyMismatch));
    assertThat(inbound.apply("raw", "sig", "1")).isNull();
    verify(paymentRequestService, never()).markPaid(anyLong(), any(), any());
  }

  @Test
  void blankTenantDoesNotVerify() {
    assertThat(inbound.apply("raw", "sig", "")).isNull();
    verify(financeAcl, never()).verifyAndDecodePayment(any(), any(), any());
  }
}
