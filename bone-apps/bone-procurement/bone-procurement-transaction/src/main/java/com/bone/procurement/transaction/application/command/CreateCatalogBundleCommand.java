package com.bone.procurement.transaction.application.command;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.Date;
import java.util.List;

/** 新增场景套餐命令：组成行只引用目录项与每套数量，不维护套餐价。 */
public record CreateCatalogBundleCommand(
    @NotNull Long tenantId,
    @NotBlank String bundleId,
    String bundleName,
    String categoryId,
    @NotNull Date effectiveFrom,
    Date effectiveTo,
    Boolean active,
    @NotEmpty @Valid List<Item> items) {

  public record Item(
      @NotBlank String catalogId,
      @NotBlank String itemId,
      @NotNull @DecimalMin(value = "0.0", inclusive = false) BigDecimal quantity) {}
}
