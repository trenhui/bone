package com.bone.procurement.transaction.application.command;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.List;

/**
 * 建请购单命令。
 *
 * <p>总额以行合计为准：declaredAmount 非空时必须与逐行舍入后的行合计一致，防止客户端自报金额。
 *
 * <p>请购类型：requisitionType 为空时默认 STANDARD；PROJECT 类型须填写 projectRef。
 *
 * <p>制度校验：assetFlag=true 时 assetReceiverId 必填；originalPrNo 非空时必须指向同租户既有 PR。
 */
public record CreateRequisitionCommand(
    @NotNull Long tenantId,
    @NotNull Long orgId,
    Long legalEntityId,
    @NotNull Long requesterId,
    String purpose,
    boolean assetFlag,
    String deliveryAddress,
    Long assetReceiverId,
    String originalPrNo,
    String acceptanceCriteria,
    @NotBlank String currency,
    String budgetRef,
    BigDecimal declaredAmount,
    String requisitionType,
    String projectRef,
    @NotEmpty @Valid List<Line> lines) {

  public record Line(
      @NotBlank String itemId,
      String itemName,
      String categoryId,
      @NotNull BigDecimal quantity,
      String unit,
      @NotNull BigDecimal netPrice,
      @NotNull BigDecimal taxRate,
      /** 行级供应商：目录来源由服务端写入；人工行可空（人工行不触发自动下单）。 */
      String vendorPartyId) {}
}
