package com.bone.claim.application;

import com.bone.claim.application.port.out.DocumentParsePort;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.domain.model.evidence.Evidence;
import com.bone.claim.domain.model.evidence.valueobject.DocType;
import com.bone.claim.domain.model.evidence.valueobject.DocTypeClassifier;
import com.bone.claim.domain.model.evidence.valueobject.ImageClarity;
import com.bone.claim.domain.model.evidence.valueobject.OcrStatus;
import com.bone.claim.domain.repository.EvidenceRepository;
import com.bone.core.domain.event.DomainEventPublisher;
import com.bone.core.util.DistributedIdGenerator;
import java.math.BigDecimal;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A2 证据应用服务（材料登记 / 解析回填 / 锁定）。
 *
 * <p>编排原则（E-6.4）：只做「加载聚合 → 调聚合行为 → 保存」，金额与状态规则一律在聚合内。
 */
@Service
@RequiredArgsConstructor
public class EvidenceApplicationService {

  private final EvidenceRepository evidenceRepository;
  private final TenantPort tenantPort;
  private final DomainEventPublisher domainEventPublisher;
  private final com.bone.claim.domain.repository.ClaimCaseRepository claimCaseRepository;
  private final DocumentParsePort documentParsePort;

  /** 登记材料入参。 */
  public record RegisterEvidence(
      long claimId, DocType docType, String fileRef, String contentHash, String verifyValid) {}

  /** 存量材料重新分类项：类型为空时按「文件名 + 版式信号」融合识别。 */
  public record ReclassifyItem(
      long evidenceId,
      String originalName,
      String imageType,
      DocTypeClassifier.ImageSignals imageSignals,
      DocType docType) {}

  /** 批量清晰度标注命令（P0-A）。 */
  public record UpdateClarity(List<Item> items) {
    public record Item(long evidenceId, ImageClarity clearType) {}
  }

  /** 解析结果（供工作台展示与解析成功率埋点；{@code reason} 为受控码）。 */
  public record ParseOutcome(
      String status,
      boolean available,
      boolean complete,
      BigDecimal minConfidence,
      int fieldCount,
      String reason) {}

  /**
   * 登记材料（重；复内容哈希 → 409）。
   *
   * <p>重复判定在应用服务做而非依赖 DB 唯一键：唯一键是最后防线（防并发绕过）， 但业务语义需要「返回首次结果」而非抛 DB 异常（§10.3 幂等口径）。
   */
  @Transactional
  public long register(RegisterEvidence command) {
    long tenantId = tenantPort.currentTenantId();
    List<Evidence> existing = evidenceRepository.findByClaimId(command.claimId());
    boolean duplicated =
        existing.stream()
            .anyMatch(
                e ->
                    e.getContentHash() != null && e.getContentHash().equals(command.contentHash()));
    if (duplicated) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_DUPLICATED, command.claimId());
    }
    if (existing.size() >= 20) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_LIMIT_EXCEEDED, command.claimId());
    }

    Evidence evidence =
        Evidence.register(
            DistributedIdGenerator.generateLongId(),
            tenantId,
            command.claimId(),
            command.docType(),
            command.fileRef(),
            command.contentHash(),
            command.verifyValid());
    evidenceRepository.insert(evidence);
    domainEventPublisher.publishFrom(evidence);
    return evidence.getId();
  }

  /**
   * 存量材料重新分类（自动识别或人工指定）。
   *
   * <p>只改材料类型，不碰 OCR 结果/验真/清晰度；按案件 ID 校验归属，防止跨案件改类型。
   */
  @Transactional
  public int reclassify(long claimId, List<ReclassifyItem> items) {
    int updated = 0;
    for (ReclassifyItem item : items) {
      Evidence evidence = load(item.evidenceId());
      if (evidence.getClaimId() != null && evidence.getClaimId() != claimId) {
        throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_NOT_FOUND, item.evidenceId());
      }
      DocType next =
          item.docType() != null
              ? item.docType()
              : DocTypeClassifier.classifyDetailed(
                      new DocTypeClassifier.ClassificationInput(
                          item.originalName(), item.imageType(), item.imageSignals(), null))
                  .docType();
      evidence.reclassify(next);
      evidenceRepository.save(evidence);
      domainEventPublisher.publishFrom(evidence);
      updated++;
    }
    return updated;
  }

  /**
   * 签收兜底分类（补偿 A1 申报式签收 vs A2 影像后置上传的时序差）。
   *
   * <p><b>为什么只处理 OTHER</b>：主分类发生在材料登记时（前端上传版式信号，能把 hash 文件名的签名图归为 SIGNATURE）。
   * 签收事件发生在建案阶段、通常此时还没有影像；对 TPA 导入等"先有证据后签收"的场景，登记时若未提供文件名会落 OTHER。 本方法在签收时对仍为 OTHER
   * 的证据用可得信息再评估一次。绝不重分类已明确类型的证据——签收时拿不到版式信号， 全量重算会把登记时靠内容信号分好的签名图打回 OTHER（破坏性回归）。fileRef 可能携带 hash
   * 文件名以外的语义， 例如 {@code .../{原文件名}}；若能解析则作为文件名再试一次，否则保持 OTHER 由人工在材料页确认。
   */
  @Transactional(propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW)
  public int autoClassifyOnAcceptance(long claimId) {
    int updated = 0;
    for (Evidence evidence : evidenceRepository.findByClaimId(claimId)) {
      if (evidence.docTypeEnum() != DocType.OTHER) {
        continue;
      }
      String fileNameFromRef = deriveFileName(evidence.getFileRef());
      if (fileNameFromRef == null) {
        continue;
      }
      DocType result =
          DocTypeClassifier.classifyDetailed(
                  new DocTypeClassifier.ClassificationInput(
                      fileNameFromRef, null, DocTypeClassifier.ImageSignals.EMPTY, null))
              .docType();
      if (result != DocType.OTHER) {
        evidence.reclassify(result);
        evidenceRepository.save(evidence);
        domainEventPublisher.publishFrom(evidence);
        updated++;
      }
    }
    return updated;
  }

  /** 从 fileRef 末段提取可能的文件名；纯 UUID/hash 引用（无扩展名）返回 null。 */
  private static String deriveFileName(String fileRef) {
    if (fileRef == null || fileRef.isBlank()) {
      return null;
    }
    String last = fileRef.substring(fileRef.lastIndexOf('/') + 1);
    // 形如 0-20261125-uuid.jpg 的 objectName 末段是 UUID，不含业务语义；只认带明确中文/票据关键词的名字
    return last.matches(".*[\\p{Han}].*|.*\\.(pdf|doc|docx|xls|xlsx)$") ? last : null;
  }

  /**
   * 主动解析（感知层入口）：把单证原文交给 {@link DocumentParsePort} 抽成结构化事实后回填。
   *
   * <p>与 {@link #markParsed} 的分工：本方法由域内触发，字段级置信度与原文坐标由解析器产出； {@code markParsed} 保留给外部 OCR/LLM
   * 回调与人工补录（调用方自报结果）。 文本层缺失或关键字段不齐一律落 {@code FAILED}/{@code MANUAL}，绝不默写缺失值。
   */
  @Transactional
  public ParseOutcome parse(long evidenceId, String rawText) {
    Evidence evidence = load(evidenceId);
    DocumentParsePort.ParsedDocument document =
        documentParsePort.parse(evidence.docTypeEnum(), rawText);

    OcrStatus status;
    BigDecimal confidence;
    if (!document.available()) {
      // 传 null 而非 0：markParsed 会在 <0.7 时把状态覆盖成 MANUAL，
      // 而「没有文本层」必须保持 FAILED（人工补录入口），两者不是同一件事。
      status = OcrStatus.FAILED;
      confidence = null;
    } else if (!document.complete()) {
      status = OcrStatus.MANUAL;
      confidence = document.minConfidence();
    } else {
      status = OcrStatus.DONE;
      confidence = document.minConfidence();
    }

    String mergedJson =
        EvidenceWorkbenchJson.preserveWorkbench(
            evidence.getExtractedJson(), document.extractedJson());
    evidence.markParsed(status, confidence, mergedJson, null);
    evidenceRepository.save(evidence);
    domainEventPublisher.publishFrom(evidence);
    return new ParseOutcome(
        evidence.ocrStatusEnum().name(),
        document.available(),
        document.complete(),
        document.minConfidence(),
        document.fields().size(),
        document.reason());
  }

  /**
   * 图像件解析（D2）：按 {@code fileRef} 路由到图像感知通道。
   *
   * <p>与 {@link #parse} 同一状态映射：available=false（门控关缺省码 IMAGE_NOT_SUPPORTED / 网关不可用 / 契约违反 / mock）一律落
   * {@code FAILED} 转人工补录；绝不把图像件交给文本层 兜底冒充解析成功。图像解析不是决策图节点——五节点 DAG 拓扑不变；模型参与与降级口径经 {@code
   * ParseOutcome.reason}（受控归因码）原样落证据层审计，供健康度归因消费。
   */
  @Transactional
  public ParseOutcome parseImage(long evidenceId) {
    Evidence evidence = load(evidenceId);
    DocumentParsePort.ParsedDocument document =
        documentParsePort.parseImage(evidence.docTypeEnum(), evidence.getFileRef());

    OcrStatus status;
    BigDecimal confidence;
    if (!document.available()) {
      status = OcrStatus.FAILED;
      confidence = null;
    } else if (!document.complete()) {
      status = OcrStatus.MANUAL;
      confidence = document.minConfidence();
    } else {
      status = OcrStatus.DONE;
      confidence = document.minConfidence();
    }

    String mergedJson =
        EvidenceWorkbenchJson.preserveWorkbench(
            evidence.getExtractedJson(), document.extractedJson());
    evidence.markParsed(status, confidence, mergedJson, null);
    evidenceRepository.save(evidence);
    domainEventPublisher.publishFrom(evidence);
    return new ParseOutcome(
        evidence.ocrStatusEnum().name(),
        document.available(),
        document.complete(),
        document.minConfidence(),
        document.fields().size(),
        document.reason());
  }

  /** 解析结果回填（OCR/LLM 回调入口）。 */
  @Transactional
  public void markParsed(
      long evidenceId,
      OcrStatus status,
      BigDecimal confidence,
      String extractedJson,
      String verifyValid) {
    Evidence evidence = load(evidenceId);
    String mergedJson =
        EvidenceWorkbenchJson.preserveWorkbench(evidence.getExtractedJson(), extractedJson);
    evidence.markParsed(status, confidence, mergedJson, verifyValid);
    evidenceRepository.save(evidence);
    domainEventPublisher.publishFrom(evidence);
  }

  /** 批量标注影像清晰度（P0-A）：逐条加载 → 聚合内改态 → 保存 → 发事件。 */
  @Transactional
  public int updateClarity(UpdateClarity command) {
    int updated = 0;
    for (UpdateClarity.Item item : command.items()) {
      Evidence evidence = load(item.evidenceId());
      evidence.markClarity(item.clearType(), java.time.Instant.now());
      evidenceRepository.save(evidence);
      domainEventPublisher.publishFrom(evidence);
      updated++;
    }
    return updated;
  }

  /** 人工补录。 */
  @Transactional
  public void fillManually(long evidenceId, String extractedJson, String operatorId) {
    Evidence evidence = load(evidenceId);
    evidence.fillManually(extractedJson, operatorId);
    evidenceRepository.save(evidence);
    domainEventPublisher.publishFrom(evidence);
  }

  /**
   * 锁定案件证据集（理算前置）。
   *
   * <p>逐份锁定并为每份发 {@code EvidenceLockedEvent}（聚合内发），事件数为案件证据份数—— 消费方按 {@code claimId} 聚合即可，无需单条处理。
   *
   * <p><b>P0-A 写入期兜底</b>：锁定前逐份读 {@code clear_type}，只要有一份非 CLEAR（含未知受控码，{@link
   * ImageClarity#fromCode} fail-closed 归 INCOMPLETE）就整批拒绝，携带不清晰证据 ID 明细返回 422——
   * 不让「看图不清却已锁定出金」发生。校验在任何 {@code save}/{@code publish} 之前，拒绝时不留半锁定状态。
   */
  @Transactional
  public int lockAll(long claimId, String operatorId) {
    List<Evidence> evidences = evidenceRepository.findByClaimId(claimId);
    if (evidences.isEmpty()) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_NOT_FOUND, claimId);
    }
    List<Long> blockedIds =
        evidences.stream()
            .filter(e -> ImageClarity.fromCode(e.getClearType()) != ImageClarity.CLEAR)
            .map(Evidence::getId)
            .toList();
    if (!blockedIds.isEmpty()) {
      throw ClaimErrors.of(
          ClaimErrorCodes.SC_CLAIM_EVIDENCE_UNCLEAR_BLOCKS_LOCK, "存在不清晰/不完整影像，证据ID: " + blockedIds);
    }
    for (Evidence evidence : evidences) {
      evidence.lock(operatorId, evidences.size());
      evidenceRepository.save(evidence);
      domainEventPublisher.publishFrom(evidence);
    }
    reflowEvidenceSubmitting(claimId, operatorId);
    // 案件级事件（一次锁定一条）：供自动决策触发器串联「材料齐备 → 审核」，
    // 逐份 EvidenceLockedEvent 仍是审计事件，不被当作 N 次决策触发点。
    domainEventPublisher.publish(
        new com.bone.claim.domain.model.evidence.event.EvidenceSetLockedEvent(
            claimId,
            tenantPort.currentTenantId(),
            evidences.size(),
            operatorId,
            java.time.Instant.now()));
    return evidences.size();
  }

  /**
   * 补录完成回流（21 → 10）：案件处于 {@code EVIDENCE_SUBMITTING}（核赔员要求补件）且证据集被 再次锁定时，视为「补录完成」——聚合的 {@code
   * evidenceSubmitted} 是唯一合法回流入口。
   *
   * <p>此前 {@code evidenceSubmitted} 只有聚合方法与应用服务方法、没有任何适配器调用它： 补件在界面上传完成后案件永远停在 21，仅能等 30
   * 天超期关单——补件循环是条死路。 「补齐并锁定」正是补录完成的业务时点（§4.3 锁定后证据集不可改）。
   */
  private void reflowEvidenceSubmitting(long claimId, String operatorId) {
    var claim = claimCaseRepository.findById(claimId);
    if (claim != null
        && com.bone.claim.domain.model.claim.valueobject.ClaimStatus.EVIDENCE_SUBMITTING
            == claim.status()) {
      claim.evidenceSubmitted(operatorId);
      claimCaseRepository.save(claim);
      domainEventPublisher.publishFrom(claim);
    }
  }

  @Transactional(readOnly = true)
  public List<Evidence> listByClaim(long claimId) {
    return evidenceRepository.findByClaimId(claimId);
  }

  private Evidence load(long evidenceId) {
    Evidence evidence = evidenceRepository.findById(evidenceId);
    if (evidence == null) {
      throw ClaimErrors.supplier(ClaimErrorCodes.CLAIM_EVIDENCE_NOT_FOUND, evidenceId).get();
    }
    return evidence;
  }
}
