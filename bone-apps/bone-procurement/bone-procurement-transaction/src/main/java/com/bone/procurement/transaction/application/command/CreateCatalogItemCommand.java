package com.bone.procurement.transaction.application.command;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.Date;

/**
 * 新增目录项命令。
 *
 * <p>目录价由采购管理员维护；生效区间决定自助请购是否可下单，停用走单独动作，不做物理删除。
 */
public record CreateCatalogItemCommand(
    @NotNull Long tenantId,
    @NotBlank String catalogId,
    @NotBlank String itemId,
    String itemName,
    String unit,
    @NotNull @DecimalMin(value = "0.0", inclusive = false) BigDecimal unitPrice,
    @NotBlank @Size(min = 3, max = 3) String currency,
    String vendorPartyId,
    String contractNo,
    String categoryId,
    @NotNull Date effectiveFrom,
    Date effectiveTo,
    Boolean active) {}
