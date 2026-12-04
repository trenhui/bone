package com.bone.procurement.contract.adapter.web.controller;

import com.bone.core.exception.BizException;
import com.bone.core.model.ApiResponse;
import com.bone.core.model.PageResult;
import com.bone.procurement.contract.application.ContractApplicationService;
import com.bone.procurement.contract.application.command.CreateContractCommand;
import com.bone.procurement.contract.domain.model.execution.ContractPriceItem;
import com.bone.procurement.contract.domain.model.execution.ProcurementContract;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** 合同履行 HTTP 端点（价格清单、生效/关闭）。 */
@RestController
@RequestMapping("/api/v1/procurement/contracts")
@ConditionalOnProperty(
    prefix = "bone.procurement.transaction",
    name = "enabled",
    havingValue = "true")
public class ContractExecutionController {

  private final ContractApplicationService service;

  public ContractExecutionController(ContractApplicationService service) {
    this.service = service;
  }

  @PostMapping("")
  @PreAuthorize("hasAuthority('procurement:contract:review:write')")
  public ApiResponse<ProcurementContract> create(@Valid @RequestBody CreateContractCommand cmd) {
    return ApiResponse.success(service.create(cmd));
  }

  @GetMapping({"", "/"})
  @PreAuthorize("hasAuthority('procurement:contract:review:read')")
  public ApiResponse<PageResult<ProcurementContract>> list(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam(value = "status", required = false) String status,
      @RequestParam(value = "page", defaultValue = "1") int page,
      @RequestParam(value = "size", defaultValue = "20") int size) {
    return ApiResponse.success(service.list(tenantId, status, page, size));
  }

  @GetMapping("/{no}")
  @PreAuthorize("hasAuthority('procurement:contract:review:read')")
  public ApiResponse<ProcurementContract> detail(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(
        service
            .findByNo(tenantId, no)
            .orElseThrow(() -> new IllegalArgumentException("合同不存在：" + no)));
  }

  @GetMapping("/{no}/price-items")
  @PreAuthorize("hasAuthority('procurement:contract:review:read')")
  public ApiResponse<List<ContractPriceItem>> priceItems(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.priceItems(tenantId, no));
  }

  /** 再次报价 / 价格版本：追加条目而非覆盖，历史价格保留可追溯。 */
  @PostMapping("/{no}/price-items")
  @PreAuthorize("hasAuthority('procurement:contract:review:write')")
  public ApiResponse<ContractPriceItem> addPriceItem(
      @PathVariable("no") String no,
      @RequestParam("tenantId") Long tenantId,
      @Valid @RequestBody CreateContractCommand.PriceItem item) {
    return ApiResponse.success(service.addPriceItem(tenantId, no, item));
  }

  @PostMapping("/{no}/activate")
  @PreAuthorize("hasAuthority('procurement:contract:review:write')")
  public ApiResponse<ProcurementContract> activate(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.activate(tenantId, no));
  }

  @PostMapping("/{no}/close")
  @PreAuthorize("hasAuthority('procurement:contract:review:write')")
  public ApiResponse<ProcurementContract> close(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.close(tenantId, no));
  }
}

/** 合同履行异常映射（仅作用于本控制器，避免与其他上下文的 handler 冲突）。 */
@RestControllerAdvice(assignableTypes = ContractExecutionController.class)
class ContractExecutionExceptionHandler {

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
