package com.bone.claim.application;

import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.common.EvidenceWorkbenchReasonCodes;
import com.bone.claim.domain.model.event.DomainEventOutbox;
import com.bone.claim.domain.model.evidence.Evidence;
import com.bone.claim.domain.model.evidence.valueobject.ImageClarity;
import com.bone.claim.domain.repository.DomainEventOutboxRepository;
import com.bone.claim.domain.repository.EvidenceRepository;
import com.bone.core.annotation.NoDomainEvent;
import com.bone.core.exception.BizException;
import com.bone.core.util.DistributedIdGenerator;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 影像专家作业台写用例。
 *
 * <p>与 {@link EvidenceApplicationService} 分工：后者管登记/解析/锁定的主链路，本服务只做作业台的四种写操作 （增量
 * diff、发票绑定、批量删除、批量推送/OCR）。元数据统一落在 {@code extracted_json.workbench}， 批量事件写既有 {@code
 * t_domain_event_outbox}，不新增列、不伪造投递成功。
 */
@Service
@NoDomainEvent
@RequiredArgsConstructor
public class EvidenceWorkbenchApplicationService {

  private static final Set<String> REASON_CODES =
      Set.of(
          EvidenceWorkbenchReasonCodes.DIFF_CORRECTION,
          EvidenceWorkbenchReasonCodes.DIFF_SUPPLEMENT,
          EvidenceWorkbenchReasonCodes.INVOICE_BIND,
          EvidenceWorkbenchReasonCodes.DELETE_MISREGISTERED,
          EvidenceWorkbenchReasonCodes.DELETE_REPLACED,
          EvidenceWorkbenchReasonCodes.PUSH_REVIEW,
          EvidenceWorkbenchReasonCodes.OCR_RETRY);

  private static final String AGGREGATE_EVIDENCE = "Evidence";
  private static final String EVENT_DIFF_SAVED = "EVIDENCE_DIFF_SAVED";
  private static final String EVENT_INVOICE_BOUND = "EVIDENCE_INVOICE_BOUND";
  private static final String EVENT_BATCH_DELETED = "EVIDENCE_BATCH_DELETED";
  private static final String EVENT_EVIDENCE_PUSH = "EVIDENCE_PUSH";
  private static final String EVENT_BATCH_OCR = "EVIDENCE_BATCH_OCR";

  private final EvidenceRepository evidenceRepository;
  private final DomainEventOutboxRepository outboxRepository;
  private final TenantPort tenantPort;
  private final ObjectMapper objectMapper;
  private final EvidenceApplicationService evidenceApplicationService;

  /** 增量 diff 命令：{@code expectedVersion} 来自列表响应，过期即 409，不静默覆盖他人改动。 */
  public record SaveDiff(
      long claimId,
      long evidenceId,
      Long expectedVersion,
      String reasonCode,
      String operatorId,
      Map<String, String> changes) {}

  /** 发票绑定命令：票号从目标发票材料的解析字段读取，不由客户端声明。 */
  public record BindInvoice(
      long claimId,
      long evidenceId,
      Long expectedVersion,
      long invoiceEvidenceId,
      String reasonCode,
      String operatorId) {}

  /** 批量命令：先整批校验再写，拒绝时不留半批状态。 */
  public record BatchCommand(
      long claimId, List<Long> evidenceIds, String reasonCode, String operatorId) {}

  /** 批量 OCR 项：rawText 非空走文本层，空则走图像通道；两者都不伪造解析成功。 */
  public record OcrItem(long evidenceId, String rawText) {}

  public record OcrCommand(
      long claimId, List<OcrItem> items, String reasonCode, String operatorId) {}

  public record BatchSummary(String batchId, int count, List<Long> evidenceIds) {}

  public record OcrItemResult(
      long evidenceId, boolean success, String status, boolean available, String reason) {}

  public record OcrBatchResult(
      String batchId, int total, int succeeded, List<OcrItemResult> items) {}

  /** 保存增量 diff：只改请求给出的字段，锁定材料拒绝写入。 */
  @Transactional
  public Evidence saveDiff(SaveDiff command) {
    assertReasonCode(command.reasonCode());
    Evidence evidence = load(command.claimId(), command.evidenceId());
    assertVersion(evidence, command.expectedVersion());
    Instant now = Instant.now();
    String nextJson =
        EvidenceWorkbenchJson.applyDiff(
            evidence.getExtractedJson(),
            command.changes(),
            command.reasonCode(),
            command.operatorId(),
            now);
    evidence.applyWorkbench(nextJson, command.operatorId());
    evidenceRepository.save(evidence);
    appendOutbox(
        EVENT_DIFF_SAVED,
        command.claimId(),
        Map.of(
            "evidenceId", command.evidenceId(),
            "reasonCode", command.reasonCode(),
            "operatorId", command.operatorId(),
            "at", now.toString()));
    return evidence;
  }

  /** 绑定同案发票：目标必须是 INVOICE 类型，跨案件/不存在按 404 处理，不泄露存在性。 */
  @Transactional
  public Evidence bindInvoice(BindInvoice command) {
    assertReasonCode(command.reasonCode());
    Evidence evidence = load(command.claimId(), command.evidenceId());
    assertVersion(evidence, command.expectedVersion());
    if (command.evidenceId() == command.invoiceEvidenceId()) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED, "材料不能绑定自身为发票");
    }
    Evidence invoice = load(command.claimId(), command.invoiceEvidenceId());
    if (invoice.docTypeEnum() != com.bone.claim.domain.model.evidence.valueobject.DocType.INVOICE) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED, "目标材料不是发票类型");
    }
    Instant now = Instant.now();
    String nextJson =
        EvidenceWorkbenchJson.bindInvoice(
            evidence.getExtractedJson(),
            invoice.getExtractedJson(),
            invoice.getId(),
            command.reasonCode(),
            command.operatorId(),
            now);
    evidence.applyWorkbench(nextJson, command.operatorId());
    evidenceRepository.save(evidence);
    appendOutbox(
        EVENT_INVOICE_BOUND,
        command.claimId(),
        Map.of(
            "evidenceId", command.evidenceId(),
            "invoiceEvidenceId", command.invoiceEvidenceId(),
            "reasonCode", command.reasonCode(),
            "operatorId", command.operatorId(),
            "at", now.toString()));
    return evidence;
  }

  /** 批量删除：只允许删未锁定材料；SDK 按实体 {@code @Deleted} 走软删，保留哈希去重事实。 */
  @Transactional
  public BatchSummary batchDelete(BatchCommand command) {
    assertReasonCode(command.reasonCode());
    List<Evidence> evidences = loadAll(command.claimId(), command.evidenceIds());
    List<Long> locked = evidences.stream().filter(Evidence::isLocked).map(Evidence::getId).toList();
    if (!locked.isEmpty()) {
      throw ClaimErrors.of(
          ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED, "已锁定材料禁止删除: " + locked);
    }
    String batchId = newBatchId();
    for (Evidence evidence : evidences) {
      evidenceRepository.deleteById(evidence.getId());
    }
    appendOutbox(
        EVENT_BATCH_DELETED,
        command.claimId(),
        Map.of(
            "batchId", batchId,
            "evidenceIds", command.evidenceIds(),
            "reasonCode", command.reasonCode(),
            "operatorId", command.operatorId()));
    return new BatchSummary(batchId, evidences.size(), command.evidenceIds());
  }

  /** 批量推送：只推已锁定且清晰的影像；每条材料写一笔发件箱事件，由既有中继投递/重试，绝不当场假报成功。 */
  @Transactional
  public BatchSummary batchPush(BatchCommand command) {
    assertReasonCode(command.reasonCode());
    List<Evidence> evidences = loadAll(command.claimId(), command.evidenceIds());
    List<Long> notReady =
        evidences.stream()
            .filter(
                e -> !e.isLocked() || ImageClarity.fromCode(e.getClearType()) != ImageClarity.CLEAR)
            .map(Evidence::getId)
            .toList();
    if (!notReady.isEmpty()) {
      throw ClaimErrors.of(
          ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED, "仅已锁定且清晰的影像可推送，不就绪材料: " + notReady);
    }
    String batchId = newBatchId();
    Instant now = Instant.now();
    for (Evidence evidence : evidences) {
      String nextJson =
          EvidenceWorkbenchJson.markPush(
              evidence.getExtractedJson(),
              batchId,
              command.reasonCode(),
              command.operatorId(),
              now);
      evidence.annotateWorkbench(nextJson, command.operatorId());
      evidenceRepository.save(evidence);
      appendOutbox(
          EVENT_EVIDENCE_PUSH,
          command.claimId(),
          Map.of(
              "batchId", batchId,
              "claimId", command.claimId(),
              "evidenceId", evidence.getId(),
              "fileRef", evidence.getFileRef() == null ? "" : evidence.getFileRef(),
              "reasonCode", command.reasonCode(),
              "operatorId", command.operatorId(),
              "at", now.toString()));
    }
    return new BatchSummary(batchId, evidences.size(), command.evidenceIds());
  }

  /**
   * 批量 OCR：逐条调用既有解析入口，失败项按受控原因回执，不把整批失败吞成成功。
   *
   * <p>解析产物由感知层 fail-closed 决定；本服务只追加批次归因，不改写 confidence/status。
   */
  @Transactional
  public OcrBatchResult batchOcr(OcrCommand command) {
    assertReasonCode(command.reasonCode());
    if (command.items() == null || command.items().isEmpty()) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED, "OCR 批次为空");
    }
    String batchId = newBatchId();
    List<OcrItemResult> results = new ArrayList<>();
    for (OcrItem item : command.items()) {
      Evidence evidence = load(command.claimId(), item.evidenceId());
      boolean success = false;
      String status = "FAILED";
      boolean available = false;
      String reason;
      try {
        EvidenceApplicationService.ParseOutcome outcome =
            item.rawText() == null || item.rawText().isBlank()
                ? evidenceApplicationService.parseImage(item.evidenceId())
                : evidenceApplicationService.parse(item.evidenceId(), item.rawText());
        success = true;
        status = outcome.status();
        available = outcome.available();
        reason = outcome.reason();
      } catch (BizException ex) {
        reason = ex.getErrorCode();
      }
      Instant at = Instant.now();
      Evidence refreshed = evidenceRepository.findById(item.evidenceId());
      if (refreshed != null) {
        String nextJson =
            EvidenceWorkbenchJson.markOcr(
                refreshed.getExtractedJson(),
                batchId,
                success,
                reason,
                command.reasonCode(),
                command.operatorId(),
                at);
        refreshed.annotateWorkbench(nextJson, command.operatorId());
        evidenceRepository.save(refreshed);
      }
      results.add(new OcrItemResult(item.evidenceId(), success, status, available, reason));
    }
    long succeeded = results.stream().filter(OcrItemResult::success).count();
    appendOutbox(
        EVENT_BATCH_OCR,
        command.claimId(),
        Map.of(
            "batchId", batchId,
            "reasonCode", command.reasonCode(),
            "operatorId", command.operatorId(),
            "succeeded", succeeded,
            "total", results.size()));
    return new OcrBatchResult(batchId, results.size(), (int) succeeded, List.copyOf(results));
  }

  private void assertReasonCode(String reasonCode) {
    if (!REASON_CODES.contains(reasonCode)) {
      throw ClaimErrors.of(
          ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED, "原因码不在受控字典: " + reasonCode);
    }
  }

  private Evidence load(long claimId, long evidenceId) {
    Evidence evidence = evidenceRepository.findById(evidenceId);
    if (evidence == null
        || evidence.getClaimId() == null
        || evidence.getClaimId().longValue() != claimId) {
      throw ClaimErrors.supplier(ClaimErrorCodes.CLAIM_EVIDENCE_NOT_FOUND, evidenceId).get();
    }
    return evidence;
  }

  private List<Evidence> loadAll(long claimId, List<Long> evidenceIds) {
    if (evidenceIds == null || evidenceIds.isEmpty()) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED, "批次为空");
    }
    List<Evidence> evidences = new ArrayList<>();
    for (Long id : evidenceIds) {
      if (id != null) {
        evidences.add(load(claimId, id));
      }
    }
    if (evidences.isEmpty()) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED, "批次为空");
    }
    return evidences;
  }

  private static void assertVersion(Evidence evidence, Long expectedVersion) {
    if (expectedVersion == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_DIFF_INVALID, "expectedVersion 不能为空");
    }
    if (!Objects.equals(evidence.getVersion(), expectedVersion)) {
      throw ClaimErrors.of(
          ClaimErrorCodes.CLAIM_EVIDENCE_VERSION_CONFLICT,
          "evidenceId="
              + evidence.getId()
              + ", expected="
              + expectedVersion
              + ", actual="
              + evidence.getVersion());
    }
  }

  private String newBatchId() {
    return String.valueOf(DistributedIdGenerator.generateLongId());
  }

  private void appendOutbox(String eventType, long claimId, Map<String, Object> payload) {
    Map<String, Object> enriched = new LinkedHashMap<>(payload);
    enriched.put("eventType", eventType);
    DomainEventOutbox outbox =
        DomainEventOutbox.of(
            tenantPort.currentTenantId(), AGGREGATE_EVIDENCE, claimId, eventType, toJson(enriched));
    outboxRepository.save(outbox);
  }

  private String toJson(Map<String, Object> payload) {
    try {
      return objectMapper.writeValueAsString(payload);
    } catch (JsonProcessingException ex) {
      throw new IllegalStateException("影像作业台事件序列化失败", ex);
    }
  }
}
