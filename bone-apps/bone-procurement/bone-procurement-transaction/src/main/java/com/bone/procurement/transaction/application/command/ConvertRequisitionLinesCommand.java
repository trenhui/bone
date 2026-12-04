package com.bone.procurement.transaction.application.command;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.List;

/**
 * 需求池：按行部分转单。
 *
 * <p>只转指定行的指定数量，剩余数量留在 PR 内继续寻源/转单；同一行不得重复出现。 vendorPartyId 为空时视为非法（必须明确供应商）。
 */
public record ConvertRequisitionLinesCommand(
    @NotNull Long tenantId,
    @NotBlank String vendorPartyId,
    Long legalEntityId,
    @NotEmpty @Valid List<Line> lines) {

  public record Line(
      @NotNull Integer lineNo,
      @NotNull @DecimalMin(value = "0.000001", message = "转单数量必须大于 0") BigDecimal quantity) {}
}
