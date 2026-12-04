package com.bone.procurement.fulfillment.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.procurement.fulfillment.domain.model.invoice.InvoiceSubmission;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort.FinanceMatchEvent;
import com.bone.procurement.fulfillment.domain.port.PoQueryPort;
import com.bone.procurement.fulfillment.domain.port.ToleranceConfigPort;
import com.bone.procurement.fulfillment.domain.port.VendorIdentityPort;
import com.bone.procurement.fulfillment.domain.repository.InvoiceSubmissionRepository;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** IR 例外联动 TDD：EXCEPTION/REVIEW 只生成例外且 BLOCKED；MATCHED 不生成；重复事件不重复生成。 */
class FinanceMatchIrExceptionTest {

  private InvoiceSubmissionRepository repo;
  private FinanceAclPort financeAcl;
  private IrExceptionService irException;
  private InvoiceSubmissionApplicationService service;
  private InvoiceSubmission invoice;

  @BeforeEach
  void setUp() {
    repo = mock(InvoiceSubmissionRepository.class);
    financeAcl = mock(FinanceAclPort.class);
    irException = mock(IrExceptionService.class);
    service =
        new InvoiceSubmissionApplicationService(
            repo,
            mock(PoQueryPort.class),
            mock(VendorIdentityPort.class),
            mock(ToleranceConfigPort.class),
            financeAcl,
            irException,
            mock(ReceivedAmountCalculator.class));
    invoice = new InvoiceSubmission();
    invoice.setTenantId(1L);
    invoice.setInvoiceNo("INV-IR");
    invoice.setVendorPartyId("V-A");
    invoice.setStatus("MATCH_PENDING");
    when(financeAcl.isAvailable()).thenReturn(true);
    when(repo.findByDedupKey(any(), any(), any())).thenReturn(Optional.of(invoice));
  }

  private FinanceMatchEvent event(String status, String eventId) {
    return new FinanceMatchEvent(1L, "INV-IR", "V-A", status, eventId);
  }

  @Test
  void exceptionGeneratesIrAndBlocks() {
    InvoiceSubmission result = service.receiveFinanceMatch(1L, event("EXCEPTION", "E-1"));
    assertThat(result.getStatus()).isEqualTo("BLOCKED");
    verify(irException, times(1)).raise(any(), anyString(), anyString(), anyString(), anyString());
  }

  @Test
  void reviewGeneratesIrAndBlocks() {
    InvoiceSubmission result = service.receiveFinanceMatch(1L, event("REVIEW", "E-2"));
    assertThat(result.getStatus()).isEqualTo("BLOCKED");
    verify(irException, times(1)).raise(any(), anyString(), anyString(), anyString(), anyString());
  }

  @Test
  void matchedDoesNotGenerateIr() {
    InvoiceSubmission result = service.receiveFinanceMatch(1L, event("MATCHED", "E-3"));
    assertThat(result.getStatus()).isEqualTo("MATCHED");
    verify(irException, never()).raise(any(), any(), any(), any(), any());
  }

  @Test
  void duplicateEventDoesNotRegenerateIr() {
    // 真实重复送达：第一次生成例外，第二次同一 eventId 必须零副作用
    service.receiveFinanceMatch(1L, event("EXCEPTION", "E-DUP"));
    service.receiveFinanceMatch(1L, event("EXCEPTION", "E-DUP"));
    verify(irException, times(1)).raise(any(), anyString(), anyString(), anyString(), anyString());
  }
}
