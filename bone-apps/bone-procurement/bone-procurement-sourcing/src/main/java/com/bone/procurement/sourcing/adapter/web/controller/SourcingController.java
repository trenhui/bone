package com.bone.procurement.sourcing.adapter.web.controller;

import com.bone.core.model.ApiResponse;
import com.bone.procurement.sourcing.application.SourcingApplicationService;
import com.bone.procurement.sourcing.domain.gateway.AwardIdentityPort;
import com.bone.procurement.sourcing.domain.gateway.AwardIdentityPort.AwardIdentity;
import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.util.Date;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 寻源 HTTP 端点（对齐 openapi.yaml §02 卷占位路径）。 */
@RestController
@RequestMapping("/api/v1/procurement")
public class SourcingController {

  private final SourcingApplicationService service;
  private final AwardIdentityPort awardIdentity;

  public SourcingController(SourcingApplicationService service, AwardIdentityPort awardIdentity) {
    this.service = service;
    this.awardIdentity = awardIdentity;
  }

  @PostMapping("/sourcing-projects")
  @PreAuthorize("hasAuthority('procurement:sourcing-project:write')")
  public ApiResponse<Long> createProject(@Valid @RequestBody CreateSourcingProjectRequest request) {
    return ApiResponse.success(
        service.createProject(
            request.tenantId(),
            request.projectNo(),
            request.categoryId(),
            request.budgetAmount(),
            request.currency(),
            request.strategy(),
            request.ownerId(),
            request.rfxNo(),
            request.rfxType(),
            request.dueAt(),
            request.prNo()));
  }

  @PostMapping("/rfx/{rfxNo}/publish")
  @PreAuthorize("hasAuthority('procurement:rfx:approve')")
  public ApiResponse<Void> publishRfx(
      @PathVariable("rfxNo") String rfxNo, @Valid @RequestBody PublishRfxRequest request) {
    service.publishRfx(request.tenantId(), rfxNo);
    return ApiResponse.success(null);
  }

  /** 人工授标：确认人只取登录态，请求体字段仅做一致性校验，不参与赋值。 */
  @PostMapping("/rfx/{rfxNo}/award")
  @PreAuthorize("hasAuthority('procurement:rfx:approve')")
  public ApiResponse<Void> awardRfx(
      @PathVariable("rfxNo") String rfxNo, @Valid @RequestBody AwardRfxRequest request) {
    AwardIdentity identity = awardIdentity.current();
    if (identity == null
        || identity.tenantId() == null
        || identity.operator() == null
        || identity.operator().isBlank()) {
      throw new IllegalArgumentException("人工授标需要登录态身份与租户上下文，禁止匿名终决");
    }
    if (request.tenantId() != null && !request.tenantId().equals(identity.tenantId())) {
      throw new IllegalArgumentException("请求租户与登录态不一致，禁止跨租户授标");
    }
    if (request.confirmedBy() != null
        && !request.confirmedBy().isBlank()
        && !request.confirmedBy().trim().equals(identity.operator())) {
      throw new IllegalArgumentException("请求确认人与登录态不一致，禁止冒名授标");
    }
    service.awardByRfxNo(identity.tenantId(), rfxNo, identity.operator());
    return ApiResponse.success(null);
  }

  public record AwardRfxRequest(Long tenantId, String confirmedBy) {}

  /** 改截止时间：只允许向后顺延。 */
  @PostMapping("/rfx/{rfxNo}/due-at")
  @PreAuthorize("hasAuthority('procurement:rfx:approve')")
  public ApiResponse<Date> extendDueAt(
      @PathVariable("rfxNo") String rfxNo, @Valid @RequestBody DueAtRequest request) {
    if (request.dueAt() == null) {
      throw new IllegalArgumentException("新截止时间不能为空");
    }
    return ApiResponse.success(service.extendDueAt(request.tenantId(), rfxNo, request.dueAt()));
  }

  /** 新一轮：同项目追加新 RFx，旧轮次不可变。 */
  @PostMapping("/rfx/{rfxNo}/new-round")
  @PreAuthorize("hasAuthority('procurement:rfx:approve')")
  public ApiResponse<RfxNoView> newRound(
      @PathVariable("rfxNo") String rfxNo, @Valid @RequestBody NewRoundRequest request) {
    return ApiResponse.success(
        new RfxNoView(
            service.startNewRound(
                request.tenantId(),
                rfxNo,
                request.newRfxNo(),
                request.rfxType(),
                request.dueAt())));
  }

  /** 撤回 RFx：撤回后不可再收标。 */
  @PostMapping("/rfx/{rfxNo}/withdraw")
  @PreAuthorize("hasAuthority('procurement:rfx:approve')")
  public ApiResponse<Void> withdraw(
      @PathVariable("rfxNo") String rfxNo, @Valid @RequestBody TenantRequest request) {
    service.withdrawRfx(request.tenantId(), rfxNo);
    return ApiResponse.success(null);
  }

  /** 作废回需求池：返回来源 PR 号，供需求池重新分配。 */
  @PostMapping("/rfx/{rfxNo}/void-to-demand-pool")
  @PreAuthorize("hasAuthority('procurement:rfx:approve')")
  public ApiResponse<PrNoView> voidToDemandPool(
      @PathVariable("rfxNo") String rfxNo, @Valid @RequestBody TenantRequest request) {
    return ApiResponse.success(new PrNoView(service.voidToDemandPool(request.tenantId(), rfxNo)));
  }

  /** 转移负责人：授标前可转移。 */
  @PostMapping("/sourcing-projects/{projectNo}/transfer")
  @PreAuthorize("hasAuthority('procurement:sourcing-project:write')")
  public ApiResponse<Void> transfer(
      @PathVariable("projectNo") String projectNo, @Valid @RequestBody TransferRequest request) {
    service.transferProject(request.tenantId(), projectNo, request.newOwner());
    return ApiResponse.success(null);
  }

  /** 比价审批：确认人只取登录态，请求体仅做一致性校验。 */
  @PostMapping("/rfx/{rfxNo}/comparison-approval")
  @PreAuthorize("hasAuthority('procurement:rfx:approve')")
  public ApiResponse<Void> comparisonApproval(
      @PathVariable("rfxNo") String rfxNo, @Valid @RequestBody AwardRfxRequest request) {
    AwardIdentity identity = awardIdentity.current();
    if (identity == null
        || identity.tenantId() == null
        || identity.operator() == null
        || identity.operator().isBlank()) {
      throw new IllegalArgumentException("比价审批需要登录态身份与租户上下文");
    }
    if (request.tenantId() != null && !request.tenantId().equals(identity.tenantId())) {
      throw new IllegalArgumentException("请求租户与登录态不一致，禁止跨租户审批");
    }
    if (request.confirmedBy() != null
        && !request.confirmedBy().isBlank()
        && !request.confirmedBy().trim().equals(identity.operator())) {
      throw new IllegalArgumentException("请求确认人与登录态不一致，禁止冒名审批");
    }
    service.approveComparison(identity.tenantId(), rfxNo, identity.operator());
    return ApiResponse.success(null);
  }

  public record DueAtRequest(Long tenantId, Date dueAt) {}

  public record NewRoundRequest(Long tenantId, String newRfxNo, String rfxType, Date dueAt) {}

  public record TenantRequest(Long tenantId) {}

  public record TransferRequest(Long tenantId, String newOwner) {}

  public record CreateSourcingProjectRequest(
      Long tenantId,
      String projectNo,
      String categoryId,
      BigDecimal budgetAmount,
      String currency,
      String strategy,
      String ownerId,
      String rfxNo,
      String rfxType,
      Date dueAt,
      String prNo) {}

  public record PublishRfxRequest(Long tenantId) {}

  /** 新一轮返回体：避免 ApiResponse.success(String) 被当作 message 导致 data 为空。 */
  public record RfxNoView(String rfxNo) {}

  /** 作废回需求池返回体：来源 PR 号可为空（独立寻源）。 */
  public record PrNoView(String prNo) {}
}
