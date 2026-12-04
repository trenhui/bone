package com.bone.procurement.fulfillment.application.command;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.List;

/** 确认收货命令（按 PO 行）。 */
public record GoodsReceiptCommand(
    @NotNull Long tenantId,
    @NotBlank String receiptNo,
    @NotBlank String poNo,
    @NotBlank String receivedBy,
    String receiptDate,
    @NotEmpty @Valid List<Line> lines) {

  public record Line(@NotNull Integer poLineNo, @NotBlank String itemId, @NotNull BigDecimal qty) {}
}
