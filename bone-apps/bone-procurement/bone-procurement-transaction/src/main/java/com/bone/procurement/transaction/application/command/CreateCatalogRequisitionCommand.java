package com.bone.procurement.transaction.application.command;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.List;

/**
 * 目录化自助请购命令。
 *
 * <p>行内只有目录项与数量，<b>没有价格字段</b>：价格由服务端按目录价写入请购行，客户端无法自报价格。
 */
public record CreateCatalogRequisitionCommand(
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
    @NotEmpty @Valid List<Line> lines) {

  public record Line(
      @NotBlank String catalogId,
      @NotBlank String itemId,
      @NotNull @DecimalMin(value = "0.0", inclusive = false) BigDecimal quantity) {}
}
