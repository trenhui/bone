package com.bone.procurement.transaction.application.command;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

/**
 * 场景套餐自助请购命令。
 *
 * <p>只提交套餐、套数与组织信息，不提交价格；套餐内目录项按各自目录价展开计价。
 */
public record CreateCatalogBundleRequisitionCommand(
    @NotNull Long tenantId,
    @NotNull Long orgId,
    Long legalEntityId,
    @NotNull Long requesterId,
    String purpose,
    boolean assetFlag,
    String deliveryAddress,
    Long assetReceiverId,
    String currency,
    String budgetRef,
    @NotBlank String bundleId,
    @NotNull @DecimalMin(value = "0.0", inclusive = false) BigDecimal quantity) {}
