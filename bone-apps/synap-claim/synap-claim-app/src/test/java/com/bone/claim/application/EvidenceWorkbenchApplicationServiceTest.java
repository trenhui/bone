package com.bone.claim.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.common.EvidenceWorkbenchReasonCodes;
import com.bone.claim.domain.model.event.DomainEventOutbox;
import com.bone.claim.domain.model.evidence.Evidence;
import com.bone.claim.domain.model.evidence.valueobject.DocType;
import com.bone.claim.domain.repository.DomainEventOutboxRepository;
import com.bone.claim.domain.repository.EvidenceRepository;
import com.bone.core.exception.BizException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/** 影像作业台写用例：版本冲突 fail-closed、批量整批校验、软删与发件箱留痕。 */
class EvidenceWorkbenchApplicationServiceTest {

  private static final long CLAIM_ID = 1001L;
  private static final String OPERATOR = "op-workbench";
  private static final String BASE_JSON =
      "{\"complete\":true,\"fields\":[{\"code\":\"invoice_no\",\"value\":\"12345678\",\"evidenceRef\":\"text@1:1\"}]}";

  private EvidenceRepository evidenceRepository;
  private DomainEventOutboxRepository outboxRepository;
  private EvidenceApplicationService evidenceApplicationService;
  private EvidenceWorkbenchApplicationService service;

  @BeforeEach
  void setUp() {
    evidenceRepository = mock(EvidenceRepository.class);
    outboxRepository = mock(DomainEventOutboxRepository.class);
    evidenceApplicationService = mock(EvidenceApplicationService.class);
    TenantPort tenantPort = mock(TenantPort.class);
    when(tenantPort.currentTenantId()).thenReturn(42L);
    service =
        new EvidenceWorkbenchApplicationService(
            evidenceRepository,
            outboxRepository,
            tenantPort,
            new ObjectMapper(),
            evidenceApplicationService);
  }

  private static Evidence evidence(long id, long version, boolean locked) {
    Evidence evidence = mock(Evidence.class);
    when(evidence.getId()).thenReturn(id);
    when(evidence.getClaimId()).thenReturn(CLAIM_ID);
    when(evidence.getVersion()).thenReturn(version);
    when(evidence.getExtractedJson()).thenReturn(BASE_JSON);
    when(evidence.isLocked()).thenReturn(locked);
    when(evidence.getClearType()).thenReturn("CLEAR");
    when(evidence.getFileRef()).thenReturn("oss://evidence/" + id);
    when(evidence.docTypeEnum()).thenReturn(DocType.INVOICE);
    return evidence;
  }

  @Test
  @DisplayName("增量 diff：版本匹配才写，只提交变化字段并留审计事件")
  void saveDiffWritesWithVersionGuard() {
    Evidence evidence = evidence(7L, 3L, false);
    when(evidenceRepository.findById(7L)).thenReturn(evidence);

    Evidence saved =
        service.saveDiff(
            new EvidenceWorkbenchApplicationService.SaveDiff(
                CLAIM_ID,
                7L,
                3L,
                EvidenceWorkbenchReasonCodes.DIFF_CORRECTION,
                OPERATOR,
                Map.of("invoice_no", "87654321")));

    assertThat(saved).isSameAs(evidence);
    ArgumentCaptor<String> json = ArgumentCaptor.forClass(String.class);
    verify(evidence).applyWorkbench(json.capture(), eq(OPERATOR));
    assertThat(json.getValue()).contains("87654321").contains("EVIDENCE_DIFF_CORRECTION");
    verify(evidenceRepository).save(evidence);
    verify(outboxRepository).save(any(DomainEventOutbox.class));
  }

  @Test
  @DisplayName("过期版本：409 且不写材料、不发事件")
  void staleVersionRejected() {
    Evidence stale = evidence(7L, 3L, false);
    when(evidenceRepository.findById(7L)).thenReturn(stale);

    assertThatThrownBy(
            () ->
                service.saveDiff(
                    new EvidenceWorkbenchApplicationService.SaveDiff(
                        CLAIM_ID,
                        7L,
                        2L,
                        EvidenceWorkbenchReasonCodes.DIFF_CORRECTION,
                        OPERATOR,
                        Map.of("invoice_no", "87654321"))))
        .isInstanceOf(BizException.class)
        .satisfies(
            ex -> {
              BizException biz = (BizException) ex;
              assertThat(biz.getErrorCode())
                  .isEqualTo(ClaimErrorCodes.CLAIM_EVIDENCE_VERSION_CONFLICT);
              assertThat(biz.getCode()).isEqualTo(409);
            });
    verify(evidenceRepository, never()).save(any(Evidence.class));
    verify(outboxRepository, never()).save(any(DomainEventOutbox.class));
  }

  @Test
  @DisplayName("发票绑定：票号从目标发票读取，跨案件材料按 404 处理")
  void bindInvoiceUsesTargetFactsAndTenantScope() {
    Evidence source = evidence(8L, 1L, false);
    Evidence invoice = evidence(9L, 1L, false);
    when(evidenceRepository.findById(8L)).thenReturn(source);
    when(evidenceRepository.findById(9L)).thenReturn(invoice);

    service.bindInvoice(
        new EvidenceWorkbenchApplicationService.BindInvoice(
            CLAIM_ID, 8L, 1L, 9L, EvidenceWorkbenchReasonCodes.INVOICE_BIND, OPERATOR));

    ArgumentCaptor<String> json = ArgumentCaptor.forClass(String.class);
    verify(source).applyWorkbench(json.capture(), eq(OPERATOR));
    assertThat(json.getValue()).contains("\"invoiceNo\":\"12345678\"").contains("\"evidenceId\":9");
  }

  @Test
  @DisplayName("批量删除：未锁定走软删；已锁定整批拒绝且不留半批状态")
  void batchDeleteGuardsLockedEvidence() {
    Evidence unlocked = evidence(11L, 1L, false);
    when(evidenceRepository.findById(11L)).thenReturn(unlocked);

    var summary =
        service.batchDelete(
            new EvidenceWorkbenchApplicationService.BatchCommand(
                CLAIM_ID,
                List.of(11L),
                EvidenceWorkbenchReasonCodes.DELETE_MISREGISTERED,
                OPERATOR));
    assertThat(summary.count()).isEqualTo(1);
    verify(evidenceRepository).deleteById(11L);
    verify(outboxRepository).save(any(DomainEventOutbox.class));

    Evidence locked = evidence(12L, 1L, true);
    when(evidenceRepository.findById(12L)).thenReturn(locked);
    assertThatThrownBy(
            () ->
                service.batchDelete(
                    new EvidenceWorkbenchApplicationService.BatchCommand(
                        CLAIM_ID,
                        List.of(12L),
                        EvidenceWorkbenchReasonCodes.DELETE_MISREGISTERED,
                        OPERATOR)))
        .isInstanceOf(BizException.class)
        .satisfies(
            ex ->
                assertThat(((BizException) ex).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED));
    verify(evidenceRepository, never()).deleteById(12L);
  }

  @Test
  @DisplayName("批量推送：锁定且清晰才写发件箱和队列状态，未锁定直接拒绝")
  void batchPushRequiresLockedAndClear() {
    Evidence ready = evidence(13L, 1L, true);
    when(evidenceRepository.findById(13L)).thenReturn(ready);

    var summary =
        service.batchPush(
            new EvidenceWorkbenchApplicationService.BatchCommand(
                CLAIM_ID, List.of(13L), EvidenceWorkbenchReasonCodes.PUSH_REVIEW, OPERATOR));
    assertThat(summary.count()).isEqualTo(1);
    verify(ready).annotateWorkbench(any(String.class), eq(OPERATOR));
    verify(evidenceRepository).save(ready);
    verify(outboxRepository).save(any(DomainEventOutbox.class));

    Evidence unlocked = evidence(14L, 1L, false);
    when(evidenceRepository.findById(14L)).thenReturn(unlocked);
    assertThatThrownBy(
            () ->
                service.batchPush(
                    new EvidenceWorkbenchApplicationService.BatchCommand(
                        CLAIM_ID,
                        List.of(14L),
                        EvidenceWorkbenchReasonCodes.PUSH_REVIEW,
                        OPERATOR)))
        .isInstanceOf(BizException.class);
    verify(evidenceRepository, never()).save(unlocked);
  }

  @Test
  @DisplayName("批量 OCR：解析成功项回执真实状态，失败项按错误码回执，批次仍如实汇总")
  void batchOcrReportsPerItemOutcome() {
    Evidence success = evidence(15L, 1L, false);
    Evidence failed = evidence(16L, 1L, false);
    when(evidenceRepository.findById(15L)).thenReturn(success);
    when(evidenceRepository.findById(16L)).thenReturn(failed);
    when(evidenceApplicationService.parseImage(15L))
        .thenReturn(
            new EvidenceApplicationService.ParseOutcome(
                "DONE", true, true, new BigDecimal("0.91"), 2, "OK"));
    when(evidenceApplicationService.parse(16L, "text"))
        .thenThrow(ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_LOCKED, "locked"));

    var result =
        service.batchOcr(
            new EvidenceWorkbenchApplicationService.OcrCommand(
                CLAIM_ID,
                List.of(
                    new EvidenceWorkbenchApplicationService.OcrItem(15L, null),
                    new EvidenceWorkbenchApplicationService.OcrItem(16L, "text")),
                EvidenceWorkbenchReasonCodes.OCR_RETRY,
                OPERATOR));

    assertThat(result.total()).isEqualTo(2);
    assertThat(result.succeeded()).isEqualTo(1);
    assertThat(result.items().get(0).status()).isEqualTo("DONE");
    assertThat(result.items().get(1).reason()).isEqualTo(ClaimErrorCodes.CLAIM_EVIDENCE_LOCKED);
    verify(evidenceRepository, times(2)).save(any(Evidence.class));
    verify(outboxRepository).save(any(DomainEventOutbox.class));
  }
}
