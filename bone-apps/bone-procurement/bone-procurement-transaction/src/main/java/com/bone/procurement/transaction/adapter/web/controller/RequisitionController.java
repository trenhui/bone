package com.bone.procurement.transaction.adapter.web.controller;

import com.bone.core.model.ApiResponse;
import com.bone.core.model.PageResult;
import com.bone.procurement.transaction.application.RequisitionApplicationService;
import com.bone.procurement.transaction.application.command.ConvertRequisitionLinesCommand;
import com.bone.procurement.transaction.application.command.CreateRequisitionCommand;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionLine;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 请购单 HTTP 端点（能力开关关闭时不注册）。 */
@RestController
@RequestMapping("/api/v1/procurement/requisitions")
@ConditionalOnProperty(
    prefix = "bone.procurement.transaction",
    name = "enabled",
    havingValue = "true")
public class RequisitionController {

  private final RequisitionApplicationService service;

  public RequisitionController(RequisitionApplicationService service) {
    this.service = service;
  }

  @PostMapping("")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> create(@Valid @RequestBody CreateRequisitionCommand cmd) {
    return ApiResponse.success(service.create(cmd));
  }

  @PostMapping("/{no}/convert")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> convert(
      @PathVariable("no") String no, @RequestBody ConvertRequest request) {
    return ApiResponse.success(
        service.convert(request.tenantId(), no, request.vendorPartyId(), request.legalEntityId()));
  }

  /** 需求池按行部分转单：只转指定行/数量，剩余继续留在需求池。 */
  @PostMapping("/{no}/convert-lines")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> convertLines(
      @PathVariable("no") String no, @Valid @RequestBody ConvertRequisitionLinesCommand cmd) {
    return ApiResponse.success(service.convertLines(no, cmd));
  }

  @GetMapping({"", "/"})
  @PreAuthorize("hasAuthority('procurement:requisition:read')")
  public ApiResponse<PageResult<Requisition>> list(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam(value = "status", required = false) String status,
      @RequestParam(value = "page", defaultValue = "1") int page,
      @RequestParam(value = "size", defaultValue = "20") int size) {
    return ApiResponse.success(service.list(tenantId, status, page, size));
  }

  /** 我提交的（审批中心「我提交」）。 */
  @GetMapping("/mine")
  @PreAuthorize("hasAuthority('procurement:requisition:read')")
  public ApiResponse<PageResult<Requisition>> mine(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam(value = "status", required = false) String status,
      @RequestParam(value = "page", defaultValue = "1") int page,
      @RequestParam(value = "size", defaultValue = "20") int size) {
    return ApiResponse.success(service.mySubmissions(tenantId, status, page, size));
  }

  /** 待我审批的（审批中心「待我审批」，已排除本人提交）。 */
  @GetMapping("/pending-approval")
  @PreAuthorize("hasAuthority('procurement:requisition:read')")
  public ApiResponse<PageResult<Requisition>> pendingApproval(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam(value = "page", defaultValue = "1") int page,
      @RequestParam(value = "size", defaultValue = "20") int size) {
    return ApiResponse.success(service.pendingApproval(tenantId, page, size));
  }

  /** 我处理过的（审批中心「我处理」）。 */
  @GetMapping("/handled-by-me")
  @PreAuthorize("hasAuthority('procurement:requisition:read')")
  public ApiResponse<PageResult<Requisition>> handledByMe(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam(value = "page", defaultValue = "1") int page,
      @RequestParam(value = "size", defaultValue = "20") int size) {
    return ApiResponse.success(service.handledByMe(tenantId, page, size));
  }

  @GetMapping("/{no}")
  @PreAuthorize("hasAuthority('procurement:requisition:read')")
  public ApiResponse<Requisition> detail(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(
        service
            .findByNo(tenantId, no)
            .orElseThrow(() -> new IllegalArgumentException("请购单不存在：" + no)));
  }

  @GetMapping("/{no}/lines")
  @PreAuthorize("hasAuthority('procurement:requisition:read')")
  public ApiResponse<List<RequisitionLine>> lines(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.lines(tenantId, no));
  }

  @PostMapping("/{no}/submit")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> submit(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.submit(tenantId, no));
  }

  @PostMapping("/{no}/approve")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> approve(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.approve(tenantId, no));
  }

  @PostMapping("/{no}/cancel")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> cancel(
      @PathVariable("no") String no, @Valid @RequestBody CancelRequisitionRequest request) {
    return ApiResponse.success(
        service.cancel(request.tenantId(), no, request.reason(), request.requesterConfirmed()));
  }

  /** 拆分需求：切出未转单数量为一张新 PR（DRAFT，关联原 PR）。 */
  @PostMapping("/{no}/split-line")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> splitLine(
      @PathVariable("no") String no, @Valid @RequestBody SplitLineRequest request) {
    return ApiResponse.success(
        service.splitLine(request.tenantId(), no, request.lineNo(), request.quantity()));
  }

  /** 转移采购员：终态不可转移。 */
  @PostMapping("/{no}/transfer")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> transfer(
      @PathVariable("no") String no, @Valid @RequestBody TransferRequisitionRequest request) {
    return ApiResponse.success(service.transfer(request.tenantId(), no, request.newBuyerId()));
  }

  /** 改采购类别：终态不可改。 */
  @PostMapping("/{no}/category")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> changeCategory(
      @PathVariable("no") String no, @Valid @RequestBody ChangeCategoryRequest request) {
    return ApiResponse.success(
        service.changeCategory(request.tenantId(), no, request.categoryId()));
  }

  public record ConvertRequest(Long tenantId, String vendorPartyId, Long legalEntityId) {}

  public record CancelRequisitionRequest(
      Long tenantId, String reason, boolean requesterConfirmed) {}

  public record SplitLineRequest(Long tenantId, Integer lineNo, java.math.BigDecimal quantity) {}

  public record TransferRequisitionRequest(Long tenantId, Long newBuyerId) {}

  public record ChangeCategoryRequest(Long tenantId, String categoryId) {}

  /** 主管批量转单：离职/转岗时批量把原采购员名下未终结需求转给接手人，返回转移条数。 */
  @PostMapping("/bulk-transfer")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Integer> bulkTransfer(@Valid @RequestBody BulkTransferRequest request) {
    return ApiResponse.success(
        service.transferBuyerBulk(request.tenantId(), request.fromBuyerId(), request.toBuyerId()));
  }

  public record BulkTransferRequest(Long tenantId, Long fromBuyerId, Long toBuyerId) {}
}
