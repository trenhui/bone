package com.bone.procurement.fulfillment.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.procurement.fulfillment.domain.model.payment.PaymentRequest;
import com.bone.procurement.fulfillment.domain.repository.PaymentRequestRepository;
import java.math.BigDecimal;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** 付款请求：匹配通过才生成、一票一请求、付款状态回写幂等。 */
@ExtendWith(MockitoExtension.class)
class PaymentRequestApplicationServiceTest {

  @Mock PaymentRequestRepository repository;

  private PaymentRequestApplicationService service;

  @BeforeEach
  void setUp() {
    service = new PaymentRequestApplicationService(repository);
  }

  @Test
  void 匹配通过生成REQUESTED请求() {
    when(repository.findByInvoice(1L, "INV-1")).thenReturn(Optional.empty());
    when(repository.save(any())).thenReturn(9L);

    PaymentRequest request =
        service.createOnMatch(1L, "INV-1", "PO-1", new BigDecimal("10.0000"), "CNY");

    assertThat(request.getRequestNo()).isEqualTo("PAY-INV-1");
    assertThat(request.getStatus()).isEqualTo("REQUESTED");
    assertThat(request.getAmount()).isEqualByComparingTo("10.0000");
    verify(repository).save(request);
  }

  @Test
  void 同一发票重复匹配不重复建单() {
    PaymentRequest existing = new PaymentRequest();
    existing.setInvoiceNo("INV-1");
    existing.setStatus("REQUESTED");
    when(repository.findByInvoice(1L, "INV-1")).thenReturn(Optional.of(existing));

    PaymentRequest result =
        service.createOnMatch(1L, "INV-1", "PO-1", new BigDecimal("10.0000"), "CNY");

    assertThat(result).isSameAs(existing);
    verify(repository, never()).save(any());
  }

  @Test
  void 付款回写幂等() {
    PaymentRequest request = new PaymentRequest();
    request.setRequestNo("PAY-INV-1");
    request.setStatus("REQUESTED");
    when(repository.findByNo(1L, "PAY-INV-1")).thenReturn(Optional.of(request));

    PaymentRequest paid = service.markPaid(1L, "PAY-INV-1", "PAY-EVT-1");

    assertThat(paid.getStatus()).isEqualTo("PAID");
    assertThat(paid.getFinanceEventId()).isEqualTo("PAY-EVT-1");
    verify(repository).save(request);
  }
}
