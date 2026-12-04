package com.bone.procurement.transaction.adapter.web.controller;

import com.bone.core.model.ApiResponse;
import com.bone.core.model.PageResult;
import com.bone.procurement.transaction.application.CatalogApplicationService;
import com.bone.procurement.transaction.application.MergedRequisitionApplicationService;
import com.bone.procurement.transaction.application.command.CreateCatalogItemCommand;
import com.bone.procurement.transaction.application.command.CreateCatalogRequisitionCommand;
import com.bone.procurement.transaction.application.command.CreateMergedRequisitionCommand;
import com.bone.procurement.transaction.domain.model.catalog.CatalogItem;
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

/** 目录化自助采购 HTTP 端点（能力开关关闭时不注册）。 */
@RestController
@RequestMapping("/api/v1/procurement/catalog")
@ConditionalOnProperty(
    prefix = "bone.procurement.transaction",
    name = "enabled",
    havingValue = "true")
public class CatalogController {

  private final CatalogApplicationService service;
  private final MergedRequisitionApplicationService mergedService;

  public CatalogController(
      CatalogApplicationService service, MergedRequisitionApplicationService mergedService) {
    this.service = service;
    this.mergedService = mergedService;
  }

  @PostMapping("/items")
  @PreAuthorize("hasAuthority('procurement:catalog:write')")
  public ApiResponse<CatalogItem> createItem(@Valid @RequestBody CreateCatalogItemCommand cmd) {
    return ApiResponse.success(service.createItem(cmd));
  }

  /** 可购清单：仅启用且当前在有效期内的目录项。 */
  @GetMapping("/items")
  @PreAuthorize("hasAuthority('procurement:catalog:read')")
  public ApiResponse<PageResult<CatalogItem>> listItems(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam(value = "catalogId", required = false) String catalogId,
      @RequestParam(value = "categoryId", required = false) String categoryId,
      @RequestParam(value = "keyword", required = false) String keyword,
      @RequestParam(value = "page", defaultValue = "1") int page,
      @RequestParam(value = "size", defaultValue = "20") int size) {
    return ApiResponse.success(
        service.listAvailable(tenantId, catalogId, categoryId, keyword, page, size));
  }

  /** 停用目录项：只改状态，不物理删除。 */
  @PostMapping("/items/{id}/deactivate")
  @PreAuthorize("hasAuthority('procurement:catalog:write')")
  public ApiResponse<CatalogItem> deactivate(
      @PathVariable("id") Long id, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(service.deactivate(tenantId, id));
  }

  /** 目录化自助请购：价格由服务端按目录价注入，请求体不含价格。 */
  @PostMapping("/requisitions")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> createRequisition(
      @Valid @RequestBody CreateCatalogRequisitionCommand cmd) {
    return ApiResponse.success(service.createRequisition(cmd));
  }

  /** 多方式合并请购：目录项 + 套餐 + 人工行合并为一张 PR；目录/套餐行仍由服务端计价。 */
  @PostMapping("/merged-requisitions")
  @PreAuthorize("hasAuthority('procurement:requisition:write')")
  public ApiResponse<Requisition> createMergedRequisition(
      @Valid @RequestBody CreateMergedRequisitionCommand cmd) {
    return ApiResponse.success(mergedService.create(cmd));
  }
}
