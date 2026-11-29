package com.bone.claim.domain.model.evidence;

import com.bone.claim.domain.model.evidence.event.EvidenceLockedEvent;
import com.bone.claim.domain.model.evidence.valueobject.DocType;
import com.bone.claim.domain.model.evidence.valueobject.ImageClarity;
import com.bone.claim.domain.model.evidence.valueobject.OcrStatus;
import com.bone.core.annotation.Deleted;
import com.bone.core.domain.TenantAggregateRoot;
import com.bone.core.exception.DomainException;
import com.bone.metadata.sdk.domain.annotation.Column;
import com.bone.metadata.sdk.domain.annotation.Table;
import com.bone.metadata.sdk.domain.annotation.Version;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 证据聚合根（A2，多租户 + 领域事件）。
 *
 * <p>职责：材料登记 → 解析（OCR/LLM 结果回填）→ 锁定。**锁定后证据集不可改**（§4.3 不变量）， 这是理算可复算的前提：理算输入若可在事后被改，"同输入同输出"即失去意义。
 *
 * <p>解析结果只登记**字段与置信度**，影像本体走平台附件服务（STS 直传，§7.2 上传通道纪律）， 本域只持有 {@code fileRef} 引用，不落二进制。
 *
 * <p>重复上传判定：{@code contentHash}（文件内容 SHA256，§9.5）——与案件内已有证据比对， 命中即 409（端点声明），避免同一发票重复入账。
 */
@Getter
@NoArgsConstructor(access = AccessLevel.PRIVATE)
@Table("t_claim_evidence")
public class Evidence extends TenantAggregateRoot<Long> {

  /** 所属案件（聚合间以 ID 引用，不持有对象引用）。 */
  @Column(name = "claim_id", nullable = false)
  private Long claimId;

  /** 材料类型。 */
  @Column(name = "doc_type", nullable = false)
  private String docType;

  /** 附件引用（平台附件服务返回的引用，非物理路径）。 */
  @Column(name = "file_ref", nullable = false)
  private String fileRef;

  /** 文件内容 SHA256（重复上传判定依据，§9.5 uk(claim_id, content_hash)）。 */
  @Column(name = "content_hash", nullable = false)
  private String contentHash;

  /** 解析状态。 */
  @Column(name = "ocr_status", nullable = false)
  private String ocrStatus;

  /** 解析置信度（<0.7 转人工补录，R-MAN-01；与 AI 决策置信度相互独立）。 */
  @Column(name = "ocr_confidence")
  private java.math.BigDecimal ocrConfidence;

  /** 票面验真结果（UNKNOWN/PASS/FAIL/UNVERIFIABLE，后两者禁入快赔，R-FRAUD-06）。 */
  @Column(name = "verify_valid", nullable = false)
  private String verifyValid;

  /**
   * 影像清晰度三态（P0-A，0133 DDL）。列 NOT NULL DEFAULT 'CLEAR'，登记时显式落 CLEAR 与 DDL 默认一致。
   *
   * <p>锁定前由应用服务按本列 fail-closed 检查，非 CLEAR 阻断入理算。
   */
  @Column(name = "clear_type", nullable = false)
  private String clearType;

  /** 解析结果（字段 + 置信度 + 证据坐标，JSON）。 */
  @Column(name = "extracted_json")
  private String extractedJson;

  /** 是否锁定（锁定后不可改）。 */
  @Column(name = "locked", nullable = false)
  private Integer locked;

  @Column(name = "locked_at")
  private Instant lockedAt;

  // 审计列：基类（TenantAggregateRoot）按设计不含审计字段（见其类注释「审计由子类自行声明」），
  // SDK 只映射 @Column 字段——漏声明会让 INSERT 不带 created_at/updated_at，
  // 而 0058 DDL 这两列 NOT NULL 无默认值，登记材料必然 1364。
  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /**
   * 软删标记：DDL 已有 deleted 列，但聚合此前未声明，Repository#deleteById 会走物理删除。
   *
   * <p>影像作业台的批量删除必须可审计、可恢复，因此显式声明该字段让 SDK 走 {@code UPDATE deleted=1}。
   */
  @Deleted private Boolean deleted = false;

  @Version
  @Column(name = "version")
  private Long version;

  private Evidence(
      Long id,
      Long tenantId,
      Long claimId,
      DocType docType,
      String fileRef,
      String contentHash,
      String verifyValid) {
    setId(id);
    setTenantId(tenantId);
    this.claimId = claimId;
    this.docType = docType.name();
    this.fileRef = fileRef;
    this.contentHash = contentHash;
    this.ocrStatus = OcrStatus.PENDING.name();
    this.verifyValid = verifyValid;
    // 列 NOT NULL DEFAULT 'CLEAR'（0133 DDL）：登记即未标注，按 DDL 默认落 CLEAR；
    // 留 null 会让 INSERT 带上 NULL 触发约束 400（与 extracted_json 同一类坑）。
    this.clearType = ImageClarity.CLEAR.name();
    // 解析结果列是 NOT NULL DEFAULT ''（见 0058 DDL）：登记时尚未解析，必须显式落 ''。
    // 留 null 会让 SDK 的 insert 带上 NULL，DB 直接 400「数据违反完整性约束」——
    // 表现是「材料一上传就失败」，但错误文案与根因（少初始化一个字段）毫不相干。
    this.extractedJson = "";
    this.locked = 0;
    Instant now = Instant.now();
    this.createdAt = now;
    this.updatedAt = now;
  }

  /**
   * 登记材料（工厂方法）。
   *
   * @param verifyValid 票面验真结果；{@code null} 视为 UNKNOWN
   */
  public static Evidence register(
      Long id,
      Long tenantId,
      Long claimId,
      DocType docType,
      String fileRef,
      String contentHash,
      String verifyValid) {
    if (docType == null) {
      throw new DomainException("材料类型不能为空");
    }
    if (fileRef == null || fileRef.isBlank()) {
      throw new DomainException("附件引用不能为空");
    }
    if (contentHash == null || contentHash.isBlank()) {
      throw new DomainException("文件内容哈希不能为空（重复上传判定依赖它）");
    }
    return new Evidence(
        id,
        tenantId,
        claimId,
        docType,
        fileRef,
        contentHash,
        verifyValid == null || verifyValid.isBlank() ? "UNKNOWN" : verifyValid);
  }

  /** 重新归类材料类型（锁定后禁止修改；不触碰 OCR/验真/清晰度状态）。 */
  public void reclassify(DocType next) {
    requireUnlocked("证据已锁定，禁止修改材料类型");
    if (next == null) {
      throw new DomainException("材料类型不能为空");
    }
    if (!next.name().equals(this.docType)) {
      this.docType = next.name();
      this.updatedAt = java.time.Instant.now();
    }
  }

  /**
   * 回填解析结果。
   *
   * <p>置信度 <0.7 一律置 {@link OcrStatus#MANUAL}（转人工补录，R-MAN-01）；验真不通过
   * （FAIL/UNVERIFIABLE）不阻断登记，但由快赔规约在自动通过前置中拦截——聚合不替规约做放行决策。
   */
  public void markParsed(
      OcrStatus status, java.math.BigDecimal confidence, String extractedJson, String verifyValid) {
    requireUnlocked("证据已锁定，禁止回填解析结果");
    if (status == null) {
      throw new DomainException("解析状态不能为空");
    }
    this.ocrStatus = status.name();
    this.ocrConfidence = confidence;
    // 列 NOT NULL：调用方只回填状态/置信度（不传 json）时必须落 ''，否则 insert/update 触发约束 400
    this.extractedJson = extractedJson == null ? "" : extractedJson;
    if (verifyValid != null && !verifyValid.isBlank()) {
      this.verifyValid = verifyValid;
    }
    if (confidence != null && confidence.compareTo(new java.math.BigDecimal("0.7")) < 0) {
      this.ocrStatus = OcrStatus.MANUAL.name();
    }
    this.updatedAt = Instant.now();
  }

  /** 人工补录（替代解析结果，同样受锁定约束）。 */
  public void fillManually(String extractedJson, String operatorId) {
    requireUnlocked("证据已锁定，禁止人工补录");
    if (operatorId == null || operatorId.isBlank()) {
      throw new DomainException("补录人不能为空");
    }
    this.ocrStatus = OcrStatus.MANUAL.name();
    // 同上：列 NOT NULL，空补录落 '' 而非 null
    this.extractedJson = extractedJson == null ? "" : extractedJson;
    this.updatedAt = Instant.now();
  }

  /** 锁定证据集（理算前置，§4.3 不变量；发 {@link EvidenceLockedEvent}）。 */
  public void lock(String operatorId, int evidenceCount) {
    if (this.locked != null && this.locked == 1) {
      return; // 幂等：重复锁定无副作用
    }
    this.locked = 1;
    this.lockedAt = Instant.now();
    this.updatedAt = Instant.now();
    addDomainEvent(
        new EvidenceLockedEvent(claimId, getTenantId(), evidenceCount, operatorId, Instant.now()));
  }

  public boolean isLocked() {
    return locked != null && locked == 1;
  }

  public DocType docTypeEnum() {
    return DocType.valueOf(docType);
  }

  public OcrStatus ocrStatusEnum() {
    return OcrStatus.valueOf(ocrStatus);
  }

  /**
   * 验真结果回填（材料阶段前置，与解析状态正交）。
   *
   * <p>刻意不走 {@link #markParsed}：验真只改 {@code verify_valid}，不得顺带把已完成的 {@code ocr_status=DONE}
   * 重置成解析中，也不得覆盖字段级置信度与原文坐标。
   */
  public void markVerified(String verifyValid) {
    requireUnlocked("证据已锁定，禁止回填验真结果");
    if (verifyValid == null || verifyValid.isBlank()) {
      throw new DomainException("验真结果不能为空");
    }
    this.verifyValid = verifyValid;
    this.updatedAt = Instant.now();
  }

  /**
   * 标注影像清晰度三态（P0-A）。
   *
   * <p>与 {@link #markParsed}、{@link #markVerified} 同受锁定约束：锁定后证据集不可改（§4.3 不变量），
   * 否则「已锁定出金」与「事后改判清晰」可以拼出一条无留痕的放行路径。{@code now} 由调用方注入以便测试钉住时间。
   */
  public void markClarity(ImageClarity clarity, Instant now) {
    requireUnlocked("证据已锁定，禁止改清晰度");
    if (clarity == null) {
      throw new DomainException("影像清晰度不能为空");
    }
    this.clearType = clarity.name();
    this.updatedAt = now;
  }

  /**
   * 写入影像作业台元数据（增量 diff / 发票绑定）：锁定后证据集不可改，故这里是 fail-closed 的。
   *
   * <p>元数据只追加在 {@code extracted_json} 的 workbench 键内，不新增列、不覆盖解析字段以外的业务事实。
   */
  public void applyWorkbench(String workbenchJson, String operatorId) {
    requireUnlocked("证据已锁定，禁止修改影像作业信息");
    replaceWorkbenchJson(workbenchJson, operatorId);
  }

  /**
   * 追加投递状态等只读审计元数据：允许锁定后写入，因为推送本身发生在锁定之后。
   *
   * <p>只改作业台元数据与 updated_at，不改字段事实、类型、验真与清晰度。
   */
  public void annotateWorkbench(String workbenchJson, String operatorId) {
    replaceWorkbenchJson(workbenchJson, operatorId);
  }

  private void replaceWorkbenchJson(String workbenchJson, String operatorId) {
    if (operatorId == null || operatorId.isBlank()) {
      throw new DomainException("操作人不能为空");
    }
    this.extractedJson = workbenchJson == null ? "" : workbenchJson;
    this.updatedAt = Instant.now();
  }

  /** 验真是否可用于快赔（PASS 方可，其余转人工，R-FRAUD-06 从严）。 */
  public boolean isVerifyPassed() {
    return "PASS".equals(verifyValid);
  }

  private void requireUnlocked(String message) {
    if (isLocked()) {
      throw new DomainException(message);
    }
  }
}
