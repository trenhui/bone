package com.bone.procurement.fulfillment.application.command;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

/** 退接收命令（按 PO 行）。 */
public record GoodsReturnCommand(
    @NotNull Long tenantId,
    @NotBlank String returnNo,
    @NotBlank String poNo,
    @NotBlank String receiptNo,
    @NotNull Integer poLineNo,
    @NotBlank String itemId,
    @NotNull BigDecimal qty,
    String reason,
    @NotBlank String returnedBy) {}
