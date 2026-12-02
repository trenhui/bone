package com.bone.procurement.fulfillment.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.procurement.fulfillment.domain.model.invoice.InvoiceSubmission;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort.FinanceMatchEvent;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** INBOUND 应用服务 TDD：验签失败/错租户零回写；合法事件委托回写；body 冒名不采信。 */
class FinanceMatchInboundServiceTest {

  private FinanceAclPort financeAcl;
  private InvoiceSubmissionApplicationService invoiceService;
  private FinanceMatchInboundService inbound;

  @BeforeEach
  void setUp() {
    financeAcl = mock(FinanceAclPort.class);
    invoiceService = mock(InvoiceSubmissionApplicationService.class);
    inbound = new FinanceMatchInboundService(financeAcl, invoiceService);
  }

  @Test
  void validEventIsDecodedAndDelegated() {
    FinanceMatchEvent event = new FinanceMatchEvent(1L, "INV-1", "V-A", "MATCHED", "E-1");
    when(financeAcl.verifyAndDecode(eq("raw"), eq("sig"), eq("1"))).thenReturn(Optional.of(event));
    InvoiceSubmission inv = new InvoiceSubmission();
    inv.setStatus("MATCHED");
    when(invoiceService.receiveFinanceMatch(1L, event)).thenReturn(inv);

    InvoiceSubmission result = inbound.apply("raw", "sig", "1");

    assertThat(result.getStatus()).isEqualTo("MATCHED");
    verify(invoiceService).receiveFinanceMatch(1L, event);
  }

  @Test
  void badSignatureDoesNotDelegate() {
    when(financeAcl.verifyAndDecode(any(), any(), any())).thenReturn(Optional.empty());
    inbound.apply("raw", "bad", "1");
    verify(invoiceService, never()).receiveFinanceMatch(anyLong(), any());
  }

  @Test
  void blankTenantDoesNotDelegate() {
    inbound.apply("raw", "sig", "");
    verify(financeAcl, never()).verifyAndDecode(any(), any(), any());
    verify(invoiceService, never()).receiveFinanceMatch(anyLong(), any());
  }
}
