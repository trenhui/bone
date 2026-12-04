package com.bone.procurement.business.adapter.web.controller;

import com.bone.core.model.ApiResponse;
import com.bone.procurement.business.application.BusinessApplicationService;
import com.bone.procurement.business.domain.gateway.BusinessIdentityPort;
import com.bone.procurement.business.domain.model.business.QuotationComparison;
import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.util.Date;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 业务聚合 HTTP 端点；身份只取登录态，请求体字段仅做一致性校验。 */
@RestController
@RequestMapping("/api/v1/procurement/business")
public class BusinessController {

  private final BusinessApplicationService service;
  private final BusinessIdentityPort identity;

  public BusinessController(BusinessApplicationService service, BusinessIdentityPort identity) {
    this.service = service;
    this.identity = identity;
  }

  @GetMapping("/{rfxNo}/award")
  @PreAuthorize("hasAuthority('procurement:qualification:read')")
  public ApiResponse<AwardView> findAward(
      @PathVariable("rfxNo") String rfxNo,
      @RequestParam(name = "tenantId", required = false) Long tenantId) {
    return service
        .findAward(tenantId, rfxNo)
        .map(BusinessController::view)
        .map(ApiResponse::success)
        .orElseGet(() -> ApiResponse.success(null));
  }

  @PostMapping("/{rfxNo}/award")
  @PreAuthorize("hasAuthority('procurement:rfx:approve')")
  public ApiResponse<AwardView> award(
      @PathVariable("rfxNo") String rfxNo, @Valid @RequestBody AwardRequest request) {
    BusinessIdentityPort.Actor actor = requireActor();
    requireTenant(request.tenantId(), actor);
    if (request.confirmedBy() != null
        && !request.confirmedBy().isBlank()
        && !request.confirmedBy().trim().equals(actor.operator())) {
      throw new IllegalArgumentException("请求确认人与登录态不一致，禁止冒名授标");
    }
    return ApiResponse.success(
        view(
            service.award(
                actor.tenantId(), rfxNo, request.supplierId(), request.reason(), new Date())));
  }

  @PostMapping("/bids")
  @PreAuthorize("hasAuthority('procurement:sourcing-project:write')")
  public ApiResponse<Void> submitBid(@Valid @RequestBody BidRequest request) {
    // 截止时间不在请求体中：以寻源 RFx 的权威截止时间为准，避免客户端自报过期时间。
    service.submitBid(
        request.tenantId(),
        request.bidId(),
        request.rfxNo(),
        request.supplierId(),
        request.sourceRef(),
        new Date());
    return ApiResponse.success(null);
  }

  @PostMapping("/quotations")
  @PreAuthorize("hasAuthority('procurement:sourcing-project:write')")
  public ApiResponse<Void> recordQuotation(@Valid @RequestBody QuotationRequest request) {
    service.recordQuotation(
        request.tenantId(),
        request.quoteId(),
        request.rfxNo(),
        request.supplierId(),
        request.amount(),
        request.currency(),
        request.validUntil(),
        request.aiScore(),
        request.aiRecommendation(),
        new Date());
    return ApiResponse.success(null);
  }

  /** 批量报价：先全量校验再落库，任一行不通过整批拒绝。 */
  @PostMapping("/quotations/batch")
  @PreAuthorize("hasAuthority('procurement:sourcing-project:write')")
  public ApiResponse<BatchResult> recordQuotationsBatch(
      @Valid @RequestBody BatchQuotationRequest request) {
    List<BusinessApplicationService.QuotationInput> inputs =
        request.quotations().stream()
            .map(
                r ->
                    new BusinessApplicationService.QuotationInput(
                        r.quoteId(),
                        r.rfxNo(),
                        r.supplierId(),
                        r.amount(),
                        r.currency(),
                        r.validUntil(),
                        r.aiScore(),
                        r.aiRecommendation()))
            .toList();
    int accepted = service.recordQuotationsBatch(request.tenantId(), inputs, new Date());
    return ApiResponse.success(new BatchResult(accepted));
  }

  /** 报价模板：统一字段口径与校验规则，供供应商批量填报。 */
  @GetMapping("/quotations/template")
  @PreAuthorize("hasAuthority('procurement:sourcing-project:write')")
  public ApiResponse<QuotationTemplateView> quotationTemplate() {
    return ApiResponse.success(QuotationTemplateView.standard());
  }

  /** 阶段一：技术评审。仅开标后可用，评审结论决定能否进入商务比价。 */
  @PostMapping("/quotations/{quoteId}/technical-evaluation")
  @PreAuthorize("hasAuthority('procurement:rfx:approve')")
  public ApiResponse<Void> evaluateTechnical(
      @PathVariable("quoteId") String quoteId,
      @Valid @RequestBody TechnicalEvaluationRequest request) {
    service.recordTechnicalEvaluation(
        request.tenantId(), quoteId, request.status(), request.score(), new Date());
    return ApiResponse.success(null);
  }

  /** 催评：开标后催办未完成技术评审的报价，只留痕不代评。 */
  @PostMapping("/{rfxNo}/evaluation-reminders")
  @PreAuthorize("hasAuthority('procurement:rfx:approve')")
  public ApiResponse<ReminderView> remindEvaluation(
      @PathVariable("rfxNo") String rfxNo, @Valid @RequestBody ReminderRequest request) {
    BusinessIdentityPort.Actor actor = requireActor();
    requireTenant(request.tenantId(), actor);
    return ApiResponse.success(
        reminderView(service.remindEvaluation(actor.tenantId(), rfxNo, new Date())));
  }

  /** 催评历史：按 RFx 回溯催评人/时间/当次待评数量。 */
  @GetMapping("/{rfxNo}/evaluation-reminders")
  @PreAuthorize("hasAuthority('procurement:qualification:read')")
  public ApiResponse<List<ReminderView>> listEvaluationReminders(
      @PathVariable("rfxNo") String rfxNo,
      @RequestParam(name = "tenantId", required = false) Long tenantId) {
    return ApiResponse.success(
        service.listEvaluationReminders(tenantId, rfxNo).stream()
            .map(BusinessController::reminderView)
            .toList());
  }

  @PostMapping("/capa")
  @PreAuthorize("hasAuthority('procurement:qualification:write')")
  public ApiResponse<Void> createCapa(@Valid @RequestBody CapaRequest request) {
    service.createCapa(
        request.tenantId(),
        request.capaNo(),
        request.supplierId(),
        request.issue(),
        request.owner(),
        request.dueAt());
    return ApiResponse.success(null);
  }

  @PostMapping("/capa/{capaNo}/close")
  @PreAuthorize("hasAuthority('procurement:qualification:write')")
  public ApiResponse<Void> closeCapa(
      @PathVariable("capaNo") String capaNo, @Valid @RequestBody CloseCapaRequest request) {
    service.closeCapa(request.tenantId(), capaNo, request.evidence(), new Date());
    return ApiResponse.success(null);
  }

  @GetMapping("/{rfxNo}/quotations")
  @PreAuthorize("hasAuthority('procurement:qualification:read')")
  public ApiResponse<List<QuotationComparison>> quotations(
      @PathVariable("rfxNo") String rfxNo,
      @RequestParam(name = "tenantId", required = false) Long tenantId,
      @RequestParam(name = "budgetCurrency") String budgetCurrency) {
    return ApiResponse.success(
        service.compareQuotations(tenantId, rfxNo, budgetCurrency, new Date()));
  }

  private BusinessIdentityPort.Actor requireActor() {
    BusinessIdentityPort.Actor actor = identity.current();
    if (actor == null
        || actor.tenantId() == null
        || actor.operator() == null
        || actor.operator().isBlank()) {
      throw new IllegalArgumentException("人工操作需要登录态身份与租户上下文");
    }
    return actor;
  }

  private static void requireTenant(Long requested, BusinessIdentityPort.Actor actor) {
    if (requested != null && !requested.equals(actor.tenantId())) {
      throw new IllegalArgumentException("请求租户与登录态不一致，禁止跨租户操作");
    }
  }

  private static AwardView view(com.bone.procurement.business.domain.model.business.Award award) {
    return new AwardView(
        award.tenantId(),
        award.rfxNo(),
        award.supplierId(),
        award.confirmedBy(),
        award.confirmedAt(),
        award.reason());
  }

  private static ReminderView reminderView(
      com.bone.procurement.business.domain.model.business.EvaluationReminder reminder) {
    return new ReminderView(
        reminder.reminderNo(),
        reminder.rfxNo(),
        reminder.pendingCount(),
        reminder.remindedBy(),
        reminder.remindedAt());
  }

  public record BidRequest(
      Long tenantId, String bidId, String rfxNo, String supplierId, String sourceRef) {}

  public record QuotationRequest(
      Long tenantId,
      String quoteId,
      String rfxNo,
      String supplierId,
      BigDecimal amount,
      String currency,
      Date validUntil,
      BigDecimal aiScore,
      String aiRecommendation) {}

  public record TechnicalEvaluationRequest(Long tenantId, String status, BigDecimal score) {}

  public record BatchQuotationRequest(Long tenantId, List<QuotationRow> quotations) {}

  public record QuotationRow(
      String quoteId,
      String rfxNo,
      String supplierId,
      BigDecimal amount,
      String currency,
      Date validUntil,
      BigDecimal aiScore,
      String aiRecommendation) {}

  public record BatchResult(int accepted) {}

  public record TemplateColumn(
      String field, String label, boolean required, String type, String example) {}

  public record QuotationTemplateView(
      String format, List<TemplateColumn> columns, List<String> rules) {

    public static QuotationTemplateView standard() {
      return new QuotationTemplateView(
          "JSON/CSV",
          List.of(
              new TemplateColumn("quoteId", "报价编号", true, "string", "Q-2026-0001"),
              new TemplateColumn("rfxNo", "RFx 编号", true, "string", "RFX-PR-2026-0001"),
              new TemplateColumn("supplierId", "供应商 partyId", true, "string", "SUP-1001"),
              new TemplateColumn("amount", "报价总额", true, "decimal", "128000.0000"),
              new TemplateColumn("currency", "币种 ISO-4217", true, "string", "CNY"),
              new TemplateColumn("validUntil", "有效期止", true, "datetime", "2026-12-31T23:59:59Z"),
              new TemplateColumn("aiScore", "AI 建议评分", false, "decimal", "0.86"),
              new TemplateColumn("aiRecommendation", "AI 建议引用", false, "string", "COST_OPTIMAL")),
          List.of("有效期必须晚于提交时间", "同一 RFx 下同一供应商只能出现一次", "报价金额必须大于 0", "RFx 必须处于投标窗口内，开标前报价密封不可见"));
    }
  }

  public record CapaRequest(
      Long tenantId, String capaNo, String supplierId, String issue, String owner, Date dueAt) {}

  public record CloseCapaRequest(Long tenantId, String evidence) {}

  public record AwardRequest(Long tenantId, String supplierId, String reason, String confirmedBy) {}

  public record ReminderRequest(Long tenantId) {}

  public record ReminderView(
      String reminderNo, String rfxNo, int pendingCount, String remindedBy, Date remindedAt) {}

  public record AwardView(
      Long tenantId,
      String rfxNo,
      String supplierId,
      String confirmedBy,
      Date confirmedAt,
      String reason) {}
}
