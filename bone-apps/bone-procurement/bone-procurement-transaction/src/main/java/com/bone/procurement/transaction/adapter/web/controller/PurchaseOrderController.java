package com.bone.procurement.transaction.adapter.web.controller;

import com.bone.core.model.ApiResponse;
import com.bone.core.model.PageResult;
import com.bone.procurement.transaction.application.PurchaseOrderApplicationService;
import com.bone.procurement.transaction.application.command.AmendPurchaseOrderCommand;
import com.bone.procurement.transaction.application.command.CreatePurchaseOrderCommand;
import com.bone.procurement.transaction.domain.model.po.PoAmendment;
import com.bone.procurement.transaction.domain.model.po.PurchaseOrder;
import com.bone.procurement.transaction.domain.model.po.PurchaseOrderLine;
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

/** 采购订单 HTTP 端点（能力开关关闭时不注册）。 */
@RestController
@RequestMapping("/api/v1/procurement/purchase-orders")
@ConditionalOnProperty(
    prefix = "bone.procurement.transaction",
    name = "enabled",
    havingValue = "true")
public class PurchaseOrderController {

  private final PurchaseOrderApplicationService service;

  public PurchaseOrderController(PurchaseOrderApplicationService service) {
    this.service = service;
  }

  @PostMapping("")
  @PreAuthorize("hasAuthority('procurement:purchase-order:write')")
  public ApiResponse<PurchaseOrder> create(@Valid @RequestBody CreatePurchaseOrderCommand cmd) {
    return ApiResponse.success(service.create(cmd));
  }

  @GetMapping({"", "/"})
  @PreAuthorize("hasAuthority('procurement:purchase-order:read')")
  public ApiResponse<PageResult<PurchaseOrder>> list(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam(value = "status", required = false) String status,
      @RequestParam(value = "page", defaultValue = "1") int page,
      @RequestParam(value = "size", defaultValue = "20") int size) {
    return ApiResponse.success(service.list(tenantId, status, page, size));
  }

  @PostMapping("/{no}/submit")
  @PreAuthorize("hasAuthority('procurement:purchase-order:write')")
  public ApiResponse<PurchaseOrder> submit(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.transition(tenantId, no, "SUBMIT"));
  }

  @PostMapping("/{no}/approve")
  @PreAuthorize("hasAuthority('procurement:purchase-order:write')")
  public ApiResponse<PurchaseOrder> approve(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.approve(tenantId, no));
  }

  @PostMapping("/{no}/send")
  @PreAuthorize("hasAuthority('procurement:purchase-order:write')")
  public ApiResponse<PurchaseOrder> send(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.send(tenantId, no));
  }

  @GetMapping("/{no}")
  @PreAuthorize("hasAuthority('procurement:purchase-order:read')")
  public ApiResponse<PurchaseOrder> detail(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    PurchaseOrder po =
        service
            .findByNo(tenantId, no)
            .orElseThrow(() -> new IllegalArgumentException("采购订单不存在：" + no));
    return ApiResponse.success(po);
  }

  @GetMapping("/{no}/lines")
  @PreAuthorize("hasAuthority('procurement:purchase-order:read')")
  public ApiResponse<List<PurchaseOrderLine>> lines(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.lines(tenantId, no));
  }

  /** 改单：金额只能下调且不超过原始金额，已收货须先退接收；改单前后金额与改单人写入留痕表。 */
  @PostMapping("/{no}/amend")
  @PreAuthorize("hasAuthority('procurement:purchase-order:write')")
  public ApiResponse<PurchaseOrder> amend(
      @PathVariable("no") String no, @Valid @RequestBody AmendPurchaseOrderCommand cmd) {
    return ApiResponse.success(service.amend(cmd.tenantId(), no, cmd));
  }

  /** 改单留痕列表：按 amendment_no 升序，返回每次改单的前后金额、行数与改单人。 */
  @GetMapping("/{no}/amendments")
  @PreAuthorize("hasAuthority('procurement:purchase-order:read')")
  public ApiResponse<List<PoAmendment>> amendments(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.amendments(tenantId, no));
  }

  @PostMapping("/{no}/close")
  @PreAuthorize("hasAuthority('procurement:purchase-order:write')")
  public ApiResponse<PurchaseOrder> close(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.transition(tenantId, no, "CLOSE"));
  }
}
