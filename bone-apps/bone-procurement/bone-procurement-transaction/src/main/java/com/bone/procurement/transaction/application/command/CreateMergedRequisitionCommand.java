package com.bone.procurement.transaction.application.command;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.List;

/**
 * 多方式合并请购命令：目录项 + 场景套餐 + 人工行合并为一张 PR。
 *
 * <p>目录项与套餐行<b>不接受价格</b>，一律由服务端按目录价注入；人工行（无目录来源）必须显式给出 净价与税率，且不携带供应商，因此不会触发审批后自动下单。
 *
 * <p>三类来源至少各为空但不可全空；同一张 PR 的币种必须一致。
 */
public record CreateMergedRequisitionCommand(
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
    String currency,
    String budgetRef,
    @Valid List<CatalogLine> catalogLines,
    @Valid List<BundleLine> bundles,
    @Valid List<ManualLine> manualLines) {

  /** 目录来源行：只有目录项与数量。 */
  public record CatalogLine(
      @NotBlank String catalogId,
      @NotBlank String itemId,
      @NotNull @DecimalMin(value = "0.0", inclusive = false) BigDecimal quantity) {}

  /** 套餐来源行：套餐编号与套数。 */
  public record BundleLine(
      @NotBlank String bundleId,
      @NotNull @DecimalMin(value = "0.0", inclusive = false) BigDecimal quantity) {}

  /** 人工行：无目录来源，价格由请购人显式声明并留痕。 */
  public record ManualLine(
      @NotBlank String itemId,
      String itemName,
      String categoryId,
      @NotNull @DecimalMin(value = "0.0", inclusive = false) BigDecimal quantity,
      String unit,
      @NotNull @DecimalMin(value = "0.0") BigDecimal netPrice,
      @NotNull BigDecimal taxRate) {}
}
