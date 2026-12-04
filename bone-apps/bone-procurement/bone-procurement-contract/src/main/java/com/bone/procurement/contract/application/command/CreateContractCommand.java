package com.bone.procurement.contract.application.command;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.List;

/** 创建合同命令：合同头 + 价格清单。 */
public record CreateContractCommand(
    @NotNull Long tenantId,
    @NotNull Long orgId,
    @NotBlank String vendorPartyId,
    @NotNull Long legalEntityId,
    @NotBlank String contractType,
    @NotBlank String currency,
    @NotNull BigDecimal totalAmount,
    String validFrom,
    String validTo,
    String sourceNo,
    @NotEmpty @Valid List<PriceItem> priceItems) {

  public record PriceItem(
      @NotBlank String itemId,
      String itemName,
      String unit,
      @NotNull BigDecimal unitPrice,
      @NotNull BigDecimal taxRate,
      String validFrom,
      String validTo,
      BigDecimal minQty) {}
}
