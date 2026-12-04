package com.bone.procurement.fulfillment.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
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

/** Finance 匹配结果回写的 application TDD：状态迁移、租户锚定、event_id 幂等、跨供应商拒绝。 */
class FinanceMatchApplicationServiceTest {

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
    invoice = pending("INV-1", "V-A", 1L, null);
    when(financeAcl.isAvailable()).thenReturn(true);
    when(repo.findByDedupKey(any(), any(), any())).thenReturn(Optional.of(invoice));
  }

  private InvoiceSubmission pending(String no, String vendor, Long tenant, String eventId) {
    InvoiceSubmission inv = new InvoiceSubmission();
    inv.setTenantId(tenant);
    inv.setInvoiceNo(no);
    inv.setVendorPartyId(vendor);
    inv.setStatus("MATCH_PENDING");
    inv.setFinanceEventId(eventId);
    return inv;
  }

  private FinanceMatchEvent event(Long tenant, String status, String eventId) {
    return new FinanceMatchEvent(tenant, "INV-1", "V-A", status, eventId);
  }

  @Test
  void matchedResultWritesMatchedAndRecordsEventId() {
    InvoiceSubmission result = service.receiveFinanceMatch(1L, event(1L, "MATCHED", "E-1"));
    assertThat(result.getStatus()).isEqualTo("MATCHED");
    assertThat(result.getFinanceEventId()).isEqualTo("E-1");
    verify(repo, times(1)).save(invoice);
  }

  @Test
  void exceptionResultBlocks() {
    InvoiceSubmission result = service.receiveFinanceMatch(1L, event(1L, "EXCEPTION", "E-2"));
    assertThat(result.getStatus()).isEqualTo("BLOCKED");
  }

  @Test
  void reviewResultBlocks() {
    InvoiceSubmission result = service.receiveFinanceMatch(1L, event(1L, "REVIEW", "E-3"));
    assertThat(result.getStatus()).isEqualTo("BLOCKED");
  }

  @Test
  void duplicateEventIdIsIdempotent() {
    invoice.setFinanceEventId("E-DUP");
    service.receiveFinanceMatch(1L, event(1L, "MATCHED", "E-DUP"));
    verify(repo, times(0)).save(any());
    assertThat(invoice.getStatus()).isEqualTo("MATCH_PENDING");
  }

  @Test
  void tenantMismatchIsRejected() {
    assertThatThrownBy(() -> service.receiveFinanceMatch(1L, event(2L, "MATCHED", "E-4")))
        .isInstanceOf(RuntimeException.class);
    verify(repo, times(0)).save(any());
  }

  @Test
  void vendorMismatchIsRejected() {
    when(repo.findByDedupKey(any(), any(), any())).thenReturn(Optional.empty());
    assertThatThrownBy(() -> service.receiveFinanceMatch(1L, event(1L, "MATCHED", "E-5")))
        .isInstanceOf(RuntimeException.class);
    verify(repo, times(0)).save(any());
  }

  @Test
  void replayingOldEventAfterNewerEventDoesNotWriteAgain() {
    // E1=EXCEPTION → BLOCKED；E2=REVIEW → BLOCKED；重放 E1(MATCHED) 必须零副作用
    service.receiveFinanceMatch(1L, event(1L, "EXCEPTION", "E-OLD"));
    service.receiveFinanceMatch(1L, event(1L, "REVIEW", "E-NEW"));
    int before =
        org.mockito.Mockito.mockingDetails(repo).getInvocations().stream()
            .filter(i -> "save".equals(i.getMethod().getName()))
            .toList()
            .size();
    service.receiveFinanceMatch(1L, event(1L, "MATCHED", "E-OLD"));
    int after =
        org.mockito.Mockito.mockingDetails(repo).getInvocations().stream()
            .filter(i -> "save".equals(i.getMethod().getName()))
            .toList()
            .size();
    assertThat(after).isEqualTo(before);
    assertThat(invoice.getStatus()).isEqualTo("BLOCKED");
  }

  @Test
  void financeUnavailableKeepsPending() {
    when(financeAcl.isAvailable()).thenReturn(false);
    InvoiceSubmission result = service.receiveFinanceMatch(1L, event(1L, "MATCHED", "E-6"));
    assertThat(result.getStatus()).isEqualTo("MATCH_PENDING");
    verify(repo, times(0)).save(any());
  }

  @Test
  void unknownStatusKeepsPending() {
    InvoiceSubmission result = service.receiveFinanceMatch(1L, event(1L, "UNKNOWN", "E-7"));
    assertThat(result.getStatus()).isEqualTo("MATCH_PENDING");
    verify(repo, times(0)).save(any());
  }
}
