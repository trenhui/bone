package com.bone.procurement.flow;

import com.bone.core.exception.BizException;
import com.bone.core.model.ApiResponse;
import com.bone.procurement.transaction.domain.model.po.PurchaseOrder;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** P2P 跨上下文编排端点（合同 → 订单）。 */
@RestController
@RequestMapping("/api/v1/procurement/flow")
@ConditionalOnProperty(
    prefix = "bone.procurement.transaction",
    name = "enabled",
    havingValue = "true")
public class ProcurementFlowController {

  private final ProcurementFlowApplicationService service;

  public ProcurementFlowController(ProcurementFlowApplicationService service) {
    this.service = service;
  }

  @PostMapping("/purchase-orders/from-contract")
  @PreAuthorize("hasAuthority('procurement:purchase-order:write')")
  public ApiResponse<PurchaseOrder> createPoFromContract(
      @Valid @RequestBody ProcurementFlowApplicationService.CreatePoFromContractCommand cmd) {
    return ApiResponse.success(service.createPoFromContract(cmd));
  }

  /** PR → 寻源：审批通过的请购一键生成寻源项目与 RFx。 */
  @PostMapping("/requisitions/{prNo}/sourcing-projects")
  @PreAuthorize("hasAuthority('procurement:sourcing-project:write')")
  public ApiResponse<ProcurementFlowApplicationService.SourcingStarted> startSourcing(
      @PathVariable("prNo") String prNo,
      @Valid @RequestBody ProcurementFlowApplicationService.StartSourcingCommand cmd) {
    ProcurementFlowApplicationService.StartSourcingCommand fixed =
        new ProcurementFlowApplicationService.StartSourcingCommand(
            cmd.tenantId(),
            prNo,
            cmd.categoryId(),
            cmd.ownerId(),
            cmd.strategy(),
            cmd.rfxNo(),
            cmd.rfxType());
    return ApiResponse.success(service.startSourcingFromPr(fixed));
  }

  /** 订单改单：金额只能减，合同额度差额同事务释放或补占。 */
  @PostMapping("/purchase-orders/{no}/amend")
  @PreAuthorize("hasAuthority('procurement:purchase-order:write')")
  public ApiResponse<PurchaseOrder> amend(
      @PathVariable("no") String no,
      @Valid @RequestBody ProcurementFlowApplicationService.AmendPoCommand cmd) {
    return ApiResponse.success(service.amendPurchaseOrder(cmd.tenantId(), no, cmd));
  }

  /** 取消订单并释放合同额度（同库本地事务）。 */
  @PostMapping("/purchase-orders/{no}/cancel")
  @PreAuthorize("hasAuthority('procurement:purchase-order:write')")
  public ApiResponse<PurchaseOrder> cancel(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.cancelPurchaseOrder(tenantId, no));
  }
}

/** 编排端点异常映射：仅作用于本控制器，保证失败返回统一信封而非 500。 */
@RestControllerAdvice(assignableTypes = ProcurementFlowController.class)
class ProcurementFlowExceptionHandler {

  @ExceptionHandler(BizException.class)
  public ResponseEntity<ApiResponse<?>> biz(BizException ex) {
    return ResponseEntity.status(ex.getCode())
        .body(
            ApiResponse.error(
                ex.getCode(), ex.getMessage(), Map.of("errorCode", ex.getErrorCode())));
  }

  @ExceptionHandler(IllegalStateException.class)
  public ResponseEntity<ApiResponse<?>> illegalState(IllegalStateException ex) {
    return ResponseEntity.status(HttpStatus.CONFLICT)
        .body(ApiResponse.error(409, ex.getMessage() == null ? "" : ex.getMessage()));
  }

  @ExceptionHandler(IllegalArgumentException.class)
  public ResponseEntity<ApiResponse<?>> illegalArgument(IllegalArgumentException ex) {
    return ResponseEntity.badRequest()
        .body(ApiResponse.error(400, ex.getMessage() == null ? "" : ex.getMessage()));
  }
}
