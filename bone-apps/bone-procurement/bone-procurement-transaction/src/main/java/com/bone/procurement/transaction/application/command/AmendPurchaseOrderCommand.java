package com.bone.procurement.transaction.application.command;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.List;

/**
 * 修改采购订单命令：整单行替换，金额只能减不能超过原始金额。
 *
 * <p>已收货订单一律拒绝（须先退接收），保证收货事实与订单金额不被悄悄改写。
 *
 * <p>改单留痕：reason 是审批依据，不可为空；改单人从登录态取，不接受命令自报。
 */
public record AmendPurchaseOrderCommand(
    @NotNull Long tenantId,
    String taxCodeVersion,
    BigDecimal declaredAmount,
    @NotBlank String reason,
    @NotEmpty @Valid List<CreatePurchaseOrderCommand.Line> lines) {}
