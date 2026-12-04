package com.bone.procurement.transaction.adapter.web.controller;

import com.bone.core.model.ApiResponse;
import com.bone.core.model.PageResult;
import com.bone.procurement.transaction.application.CatalogBundleApplicationService;
import com.bone.procurement.transaction.application.command.CreateCatalogBundleCommand;
import com.bone.procurement.transaction.application.command.CreateCatalogBundleRequisitionCommand;
import com.bone.procurement.transaction.domain.model.catalog.CatalogBundle;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 场景套餐 HTTP 端点（能力开关关闭时不注册）。 */
@RestController
@RequestMapping("/api/v1/procurement/catalog/bundles")
@ConditionalOnProperty(
    prefix = "bone.procurement.transaction",
    name = "enabled",
    havingValue = "true")
public class CatalogBundleController {

  private final CatalogBundleApplicationService service;

  public CatalogBundleController(CatalogBundleApplicationService service) {
    this.service = service;
  }

  @PostMapping("")
  @PreAuthorize("hasAuthority('procurement:catalog:write')")
  public ApiResponse<CatalogBundle> create(@Valid @RequestBody CreateCatalogBundleCommand cmd) {
    return ApiResponse.success(service.createBundle(cmd));
  }

  /** 可购套餐：仅启用且当前在有效期内的套餐。 */
  @GetMapping({"", "/"})
  @PreAuthorize("hasAuthority('procurement:catalog:read')")
  public ApiResponse<PageResult<CatalogBundle>> list(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam(value = "categoryId", required = false) String categoryId,
      @RequestParam(value = "keyword", required = false) String keyword,
      @RequestParam(value = "page", defaultValue = "1") int page,
      @RequestParam(value = "size", defaultValue = "20") int size) {
    return ApiResponse.success(service.listAvailable(tenantId, categoryId, keyword, page, size));
  }

  /** 停用套餐：只改状态，不物理删除。 */
  @PostMapping("/{bundleId}/deactivate")
  @PreAuthorize("hasAuthority('procurement:catalog:write')")
  public ApiResponse<CatalogBundle> deactivate(
      @PathVariable("bundleId") String bundleId, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.deactivate(tenantId, bundleId));
  }

  /** 场景套餐请购：按套数展开为目录项行，价格由服务端按目录价注入。 */
  @PostMapping("/requisitions")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> createRequisition(
      @Valid @RequestBody CreateCatalogBundleRequisitionCommand cmd) {
    return ApiResponse.success(service.createRequisition(cmd));
  }
}
