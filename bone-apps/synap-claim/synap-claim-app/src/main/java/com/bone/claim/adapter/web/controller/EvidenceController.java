package com.bone.claim.adapter.web.controller;

import com.bone.claim.adapter.web.assembler.EvidenceAssembler;
import com.bone.claim.adapter.web.dto.response.EvidenceResp;
import com.bone.claim.application.EvidenceApplicationService;
import com.bone.claim.application.EvidenceWorkbenchApplicationService;
import com.bone.claim.domain.model.evidence.valueobject.DocType;
import com.bone.claim.domain.model.evidence.valueobject.DocTypeClassifier;
import com.bone.claim.domain.model.evidence.valueobject.ImageClarity;
import com.bone.claim.domain.model.evidence.valueobject.OcrStatus;
import com.bone.core.model.ApiResponse;
import com.bone.core.security.auth.CurrentOperator;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * A2 证据材料接口（挂在案件下的子资源）。
 *
 * <p>影像本体走平台附件服务 STS 直传（§7.2），本接口只登记 {@code fileRef} 与内容哈希—— 避免 20 份影像同步穿透打爆应用线程池。
 */
@Tag(name = "智能理赔-证据材料", description = "材料登记、解析回填、证据锁定")
@RestController
@RequestMapping("/api/v1/claims/{claimId}/evidences")
@RequiredArgsConstructor
public class EvidenceController {

  private final EvidenceApplicationService evidenceApplicationService;
  private final EvidenceWorkbenchApplicationService evidenceWorkbenchApplicationService;

  /**
   * 影像版式信号（前端 canvas 在 160×120 灰度缩略图上提取，字段缺省时退化为纯文件名分类）。
   *
   * @param inkRatio 偏离背景中位色的前景像素占比
   * @param inkConcentration 前景在最密集 4 格（8×6 网格）的占比，签名高、票据低
   * @param tableLineRatio 含长表格线的行占比，票据/清单高、签名低
   * @param aspectPercent 宽高比百分比（可选）
   */
  public record ImageSignalsReq(
      Double inkRatio, Double inkConcentration, Double tableLineRatio, Integer aspectPercent) {}

  /**
   * 材料登记请求。
   *
   * <p>{@code originalName} 只参与自动分类，不落库；{@code autoClassify=true} 时按「文件名 + 版式信号」融合识别，
   * 用户显式选择的类型优先于自动分类。{@code imageType} 是 TPA 业务元数据，仅作弱证据。
   */
  public record RegisterEvidenceReq(
      @NotBlank(message = "附件引用不能为空") String fileRef,
      @NotBlank(message = "内容哈希不能为空") String contentHash,
      DocType docType,
      String verifyValid,
      String originalName,
      Boolean autoClassify,
      String imageType,
      ImageSignalsReq imageSignals) {}

  /** 存量材料重新分类请求（docType 为空时按文件名 + 版式信号自动识别）。 */
  public record ReclassifyReq(@NotNull(message = "明细不能为空") List<@Valid Item> items) {
    public record Item(
        @NotNull(message = "材料ID不能为空") Long evidenceId,
        String originalName,
        String imageType,
        ImageSignalsReq imageSignals,
        DocType docType) {}
  }

  /** 主动解析请求：单证原文（数电票 PDF 文本层）。 */
  public record ParseEvidenceReq(@NotBlank(message = "单证原文不能为空") String rawText) {}

  /** 解析回填请求（OCR/LLM 回调或人工补录）。 */
  public record ParseResultReq(
      OcrStatus ocrStatus, BigDecimal ocrConfidence, String extractedJson, String verifyValid) {}

  /**
   * 批量标注影像清晰度（P0-A）。
   *
   * <p>不接客户端声明的 operator id：留痕需要操作人时一律由服务端 {@code CurrentOperator.requireId()} 取。
   */
  public record UpdateClarityReq(@NotNull(message = "明细不能为空") List<@Valid Item> items) {
    public record Item(
        @NotNull(message = "证据ID不能为空") Long evidenceId,
        @NotNull(message = "清晰度不能为空") ImageClarity clearType) {}
  }

  /** 增量 diff：只提交变化字段，expectedVersion 取材料列表的 version。 */
  public record SaveDiffReq(
      @NotNull(message = "版本号不能为空") Long expectedVersion,
      @NotBlank(message = "原因码不能为空") String reasonCode,
      @NotEmpty(message = "变更字段不能为空") Map<String, String> changes) {}

  /** 发票绑定：票号由服务端从目标发票的解析结果读取，不接受客户端声明。 */
  public record BindInvoiceReq(
      @NotNull(message = "版本号不能为空") Long expectedVersion,
      @NotNull(message = "发票材料ID不能为空") Long invoiceEvidenceId,
      @NotBlank(message = "原因码不能为空") String reasonCode) {}

  /** 批量材料操作：确认弹窗逐项展示后提交，服务端整批校验。 */
  public record BatchEvidenceReq(
      @NotEmpty(message = "材料列表不能为空") List<Long> evidenceIds,
      @NotBlank(message = "原因码不能为空") String reasonCode) {}

  /** 批量 OCR：rawText 为空走图像通道，非空走文本层；不做本地推测。 */
  public record BatchOcrReq(
      @NotEmpty(message = "明细不能为空") List<@Valid OcrItem> items,
      @NotBlank(message = "原因码不能为空") String reasonCode) {
    public record OcrItem(@NotNull(message = "证据ID不能为空") Long evidenceId, String rawText) {}
  }

  @Operation(summary = "登记材料", description = "登记已上传至附件服务的材料；同内容哈希重复登记返回 409")
  @ApiResponses({
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "201",
        description = "登记成功"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "400",
        description = "SC_CLAIM_EVIDENCE_LIMIT_EXCEEDED: 单案件 ≤20 份"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "409",
        description = "SC_CLAIM_EVIDENCE_DUPLICATED: 重复材料")
  })
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @ResponseStatus(HttpStatus.CREATED)
  @PostMapping
  public ApiResponse<Long> register(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Valid @RequestBody RegisterEvidenceReq request) {
    long id =
        evidenceApplicationService.register(
            new EvidenceApplicationService.RegisterEvidence(
                claimId,
                effectiveDocType(request).docType(),
                request.fileRef(),
                request.contentHash(),
                request.verifyValid()));
    return ApiResponse.success(HttpStatus.CREATED.value(), id);
  }

  /**
   * 决定登记类型：用户显式选择 > 融合自动分类 > OTHER（不再默认发票）。
   *
   * <p>自动分类输入 = 原始文件名 + 上传时提取的影像版式信号 + TPA imageType 元数据。证据不足时分类器落 OTHER
   * 而非冒充发票——由人工在材料页改类型，避免"签名/费用清单被默认成发票"的稳定误判。
   */
  private static DocTypeClassifier.ClassificationResult effectiveDocType(
      RegisterEvidenceReq request) {
    if (request.docType() != null) {
      return new DocTypeClassifier.ClassificationResult(request.docType(), 0, 0, "人工指定");
    }
    DocTypeClassifier.ImageSignals signals = toSignals(request.imageSignals());
    DocTypeClassifier.ClassificationInput input =
        new DocTypeClassifier.ClassificationInput(
            request.originalName(), request.imageType(), signals, null);
    return DocTypeClassifier.classifyDetailed(input);
  }

  private static DocTypeClassifier.ImageSignals toSignals(ImageSignalsReq req) {
    if (req == null) {
      return DocTypeClassifier.ImageSignals.EMPTY;
    }
    return new DocTypeClassifier.ImageSignals(
        req.inkRatio(), req.inkConcentration(), req.tableLineRatio(), req.aspectPercent());
  }

  @Operation(summary = "存量材料重新分类", description = "按原始文件名或显式类型重新归类；已锁定材料拒绝修改，返回实际更新条数")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/reclassify")
  public ApiResponse<Integer> reclassify(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Valid @RequestBody ReclassifyReq request) {
    List<EvidenceApplicationService.ReclassifyItem> items =
        request.items().stream()
            .map(
                item ->
                    new EvidenceApplicationService.ReclassifyItem(
                        item.evidenceId(),
                        item.originalName(),
                        item.imageType(),
                        toSignals(item.imageSignals()),
                        item.docType()))
            .toList();
    return ApiResponse.success(evidenceApplicationService.reclassify(claimId, items));
  }

  @Operation(
      summary = "主动解析单证",
      description = "感知层入口：提交数电票 PDF 文本层，返回字段级置信度与原文坐标；" + "文本层缺失或关键字段不齐时 fail-closed 转人工补录")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/{evidenceId}/parse")
  public ApiResponse<EvidenceApplicationService.ParseOutcome> parse(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Parameter(description = "材料ID") @PathVariable long evidenceId,
      @Valid @RequestBody ParseEvidenceReq request) {
    return ApiResponse.success(evidenceApplicationService.parse(evidenceId, request.rawText()));
  }

  @Operation(
      summary = "图像件解析",
      description =
          "按 fileRef 路由到图像感知通道，返回字段级置信度与受控归因码。"
              + "门控关闭 / 网关不可用 / 输出契约违反 / mock 拒绝一律 available=false，"
              + "落 FAILED 转人工补录；绝不把图像件交给文本层兜底冒充解析成功。"
              + "本端点只打通此前零调用方的 parseImage 能力，不宣称 OCR+NLP 自动录入已达成。")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/{evidenceId}/parse-image")
  public ApiResponse<EvidenceApplicationService.ParseOutcome> parseImage(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Parameter(description = "材料ID") @PathVariable long evidenceId) {
    return ApiResponse.success(evidenceApplicationService.parseImage(evidenceId));
  }

  @Operation(summary = "回填解析结果", description = "OCR/LLM 解析回调；置信度 <0.7 自动置 MANUAL 转人工补录")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/{evidenceId}/parse-result")
  public ApiResponse<Void> markParsed(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Parameter(description = "材料ID") @PathVariable long evidenceId,
      @Valid @RequestBody ParseResultReq request) {
    evidenceApplicationService.markParsed(
        evidenceId,
        request.ocrStatus() == null ? OcrStatus.DONE : request.ocrStatus(),
        request.ocrConfidence(),
        request.extractedJson(),
        request.verifyValid());
    return ApiResponse.success();
  }

  @Operation(
      summary = "批量标注影像清晰度",
      description = "三态 CLEAR/UNCLEAR/INCOMPLETE；非 CLEAR 的影像会在锁定时 fail-closed 阻断入理算")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/clarity")
  public ApiResponse<Integer> updateClarity(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Valid @RequestBody UpdateClarityReq request) {
    List<EvidenceApplicationService.UpdateClarity.Item> items =
        request.items().stream()
            .map(
                item ->
                    new EvidenceApplicationService.UpdateClarity.Item(
                        item.evidenceId(), item.clearType()))
            .toList();
    return ApiResponse.success(
        evidenceApplicationService.updateClarity(
            new EvidenceApplicationService.UpdateClarity(items)));
  }

  @Operation(summary = "锁定证据集", description = "理算前置（§4.3）：锁定后材料不可改，保证理算可复算")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/lock")
  public ApiResponse<Integer> lock(@Parameter(description = "案件ID") @PathVariable long claimId) {
    return ApiResponse.success(
        evidenceApplicationService.lockAll(claimId, CurrentOperator.requireId()));
  }

  @Operation(summary = "增量保存解析字段", description = "只提交变化字段；版本过期返回 409，锁定材料拒绝写入；原因码落作业台审计轨迹")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/{evidenceId}/diff")
  public ApiResponse<EvidenceResp> saveDiff(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Parameter(description = "材料ID") @PathVariable long evidenceId,
      @Valid @RequestBody SaveDiffReq request) {
    var saved =
        evidenceWorkbenchApplicationService.saveDiff(
            new EvidenceWorkbenchApplicationService.SaveDiff(
                claimId,
                evidenceId,
                request.expectedVersion(),
                request.reasonCode(),
                CurrentOperator.requireId(),
                request.changes()));
    return ApiResponse.success(
        EvidenceResp.of(
            saved,
            com.bone.claim.application.EvidenceWorkbenchJson.view(saved.getExtractedJson())));
  }

  @Operation(summary = "绑定同案发票", description = "票号从目标发票解析结果读取；跨案件、非发票类型或版本过期均拒绝")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/{evidenceId}/invoice-binding")
  public ApiResponse<EvidenceResp> bindInvoice(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Parameter(description = "材料ID") @PathVariable long evidenceId,
      @Valid @RequestBody BindInvoiceReq request) {
    var saved =
        evidenceWorkbenchApplicationService.bindInvoice(
            new EvidenceWorkbenchApplicationService.BindInvoice(
                claimId,
                evidenceId,
                request.expectedVersion(),
                request.invoiceEvidenceId(),
                request.reasonCode(),
                CurrentOperator.requireId()));
    return ApiResponse.success(
        EvidenceResp.of(
            saved,
            com.bone.claim.application.EvidenceWorkbenchJson.view(saved.getExtractedJson())));
  }

  @Operation(summary = "批量删除材料", description = "整批校验后软删未锁定材料；已锁定材料返回 422 且不产生半批删除")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/batch/delete")
  public ApiResponse<EvidenceWorkbenchApplicationService.BatchSummary> batchDelete(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Valid @RequestBody BatchEvidenceReq request) {
    return ApiResponse.success(
        evidenceWorkbenchApplicationService.batchDelete(
            new EvidenceWorkbenchApplicationService.BatchCommand(
                claimId,
                request.evidenceIds(),
                request.reasonCode(),
                CurrentOperator.requireId())));
  }

  @Operation(summary = "批量推送材料", description = "仅已锁定且清晰的影像可推；每条写发件箱事件，由既有中继投递，不假报外部成功")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/batch/push")
  public ApiResponse<EvidenceWorkbenchApplicationService.BatchSummary> batchPush(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Valid @RequestBody BatchEvidenceReq request) {
    return ApiResponse.success(
        evidenceWorkbenchApplicationService.batchPush(
            new EvidenceWorkbenchApplicationService.BatchCommand(
                claimId,
                request.evidenceIds(),
                request.reasonCode(),
                CurrentOperator.requireId())));
  }

  @Operation(summary = "批量 OCR", description = "逐条走既有文本层/图像解析通道，失败项按受控原因逐条回执，绝不吞错成成功")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/batch/ocr")
  public ApiResponse<EvidenceWorkbenchApplicationService.OcrBatchResult> batchOcr(
      @Parameter(description = "案件ID") @PathVariable long claimId,
      @Valid @RequestBody BatchOcrReq request) {
    List<EvidenceWorkbenchApplicationService.OcrItem> items =
        request.items().stream()
            .map(
                item ->
                    new EvidenceWorkbenchApplicationService.OcrItem(
                        item.evidenceId(), item.rawText()))
            .toList();
    return ApiResponse.success(
        evidenceWorkbenchApplicationService.batchOcr(
            new EvidenceWorkbenchApplicationService.OcrCommand(
                claimId, items, request.reasonCode(), CurrentOperator.requireId())));
  }

  @Operation(summary = "材料列表", description = "案件下已登记材料（含解析状态与置信度）")
  @PreAuthorize("hasAuthority('claim:claims:read')")
  @GetMapping
  public ApiResponse<List<EvidenceResp>> list(
      @Parameter(description = "案件ID") @PathVariable long claimId) {
    return ApiResponse.success(
        EvidenceAssembler.toResp(evidenceApplicationService.listByClaim(claimId)));
  }
}
