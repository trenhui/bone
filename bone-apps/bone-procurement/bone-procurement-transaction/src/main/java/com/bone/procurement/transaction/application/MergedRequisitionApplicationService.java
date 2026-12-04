package com.bone.procurement.transaction.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.procurement.transaction.application.command.CreateMergedRequisitionCommand;
import com.bone.procurement.transaction.application.command.CreateRequisitionCommand;
import com.bone.procurement.transaction.domain.ProcurementErrorCodes;
import com.bone.procurement.transaction.domain.ProcurementErrors;
import com.bone.procurement.transaction.domain.model.catalog.CatalogBundle;
import com.bone.procurement.transaction.domain.model.catalog.CatalogBundleItem;
import com.bone.procurement.transaction.domain.model.catalog.CatalogItem;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.repository.CatalogBundleItemRepository;
import com.bone.procurement.transaction.domain.repository.CatalogBundleRepository;
import com.bone.procurement.transaction.domain.repository.CatalogItemRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 多方式合并请购：目录项、场景套餐与人工行合并为一张 PR（申请篮的统一提交入口）。
 *
 * <p>计价边界与单来源入口完全一致：目录与套餐行只接受数量，价格由服务端按目录价注入； 人工行显式声明净价且不携带供应商，因此合并单中只要含人工行或多供应商，就不会自动下单，
 * 仍需采购员按行转单。
 */
@Service
@NoDomainEvent
public class MergedRequisitionApplicationService {

  private final CatalogItemRepository catalogItemRepository;
  private final CatalogBundleRepository bundleRepository;
  private final CatalogBundleItemRepository bundleItemRepository;
  private final RequisitionApplicationService requisitionService;

  public MergedRequisitionApplicationService(
      CatalogItemRepository catalogItemRepository,
      CatalogBundleRepository bundleRepository,
      CatalogBundleItemRepository bundleItemRepository,
      RequisitionApplicationService requisitionService) {
    this.catalogItemRepository = catalogItemRepository;
    this.bundleRepository = bundleRepository;
    this.bundleItemRepository = bundleItemRepository;
    this.requisitionService = requisitionService;
  }

  @Transactional
  public Requisition create(CreateMergedRequisitionCommand cmd) {
    List<CreateRequisitionCommand.Line> lines = new ArrayList<>();
    CurrencyAccumulator currency = new CurrencyAccumulator(cmd.currency());
    Date now = new Date();

    if (cmd.catalogLines() != null) {
      for (CreateMergedRequisitionCommand.CatalogLine requested : cmd.catalogLines()) {
        CatalogItem item = loadItem(cmd.tenantId(), requested.catalogId(), requested.itemId(), now);
        currency.accept(item.getCurrency());
        lines.add(catalogLine(item, requested.quantity()));
      }
    }

    if (cmd.bundles() != null) {
      for (CreateMergedRequisitionCommand.BundleLine requested : cmd.bundles()) {
        expandBundle(cmd.tenantId(), requested, now, currency, lines);
      }
    }

    if (cmd.manualLines() != null) {
      for (CreateMergedRequisitionCommand.ManualLine manual : cmd.manualLines()) {
        lines.add(
            new CreateRequisitionCommand.Line(
                manual.itemId(),
                manual.itemName(),
                manual.categoryId(),
                manual.quantity(),
                manual.unit(),
                manual.netPrice(),
                manual.taxRate(),
                null));
      }
    }

    if (lines.isEmpty()) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_ITEM_INVALID, "合并请购至少需要一条目录行、套餐行或人工行");
    }
    if (currency.value() == null || currency.value().isBlank()) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_ITEM_INVALID, "合并请购缺少币种：纯人工行必须显式指定 currency");
    }

    return requisitionService.create(
        new CreateRequisitionCommand(
            cmd.tenantId(),
            cmd.orgId(),
            cmd.legalEntityId(),
            cmd.requesterId(),
            cmd.purpose(),
            cmd.assetFlag(),
            cmd.deliveryAddress(),
            cmd.assetReceiverId(),
            cmd.originalPrNo(),
            cmd.acceptanceCriteria(),
            currency.value(),
            cmd.budgetRef(),
            null,
            null,
            null,
            lines));
  }

  private void expandBundle(
      Long tenantId,
      CreateMergedRequisitionCommand.BundleLine requested,
      Date now,
      CurrencyAccumulator currency,
      List<CreateRequisitionCommand.Line> lines) {
    CatalogBundle bundle =
        bundleRepository
            .findByBundleId(tenantId, requested.bundleId())
            .orElseThrow(
                () ->
                    ProcurementErrors.of(
                        ProcurementErrorCodes.CATALOG_BUNDLE_NOT_FOUND,
                        "套餐不存在或不属于本租户：" + requested.bundleId()));
    if (!bundle.availableAt(now)) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_BUNDLE_UNAVAILABLE, "套餐未启用或不在有效期内：" + requested.bundleId());
    }
    List<CatalogBundleItem> bundleItems =
        bundleItemRepository.findByBundleId(tenantId, requested.bundleId());
    if (bundleItems.isEmpty()) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_BUNDLE_INVALID, "套餐无组成项，无法请购：" + requested.bundleId());
    }
    for (CatalogBundleItem bundleItem : bundleItems) {
      CatalogItem item = loadItem(tenantId, bundleItem.getCatalogId(), bundleItem.getItemId(), now);
      currency.accept(item.getCurrency());
      BigDecimal quantity =
          bundleItem.getQuantity().multiply(requested.quantity()).setScale(6, RoundingMode.HALF_UP);
      lines.add(catalogLine(item, quantity));
    }
  }

  private CatalogItem loadItem(Long tenantId, String catalogId, String itemId, Date now) {
    CatalogItem item =
        catalogItemRepository
            .findByCatalogAndItem(tenantId, catalogId, itemId)
            .orElseThrow(
                () ->
                    ProcurementErrors.of(
                        ProcurementErrorCodes.CATALOG_ITEM_NOT_FOUND,
                        "目录项不存在或不属于本租户：" + catalogId + "/" + itemId));
    if (!item.availableAt(now)) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_ITEM_UNAVAILABLE,
          "目录项未启用或不在有效期内：" + catalogId + "/" + itemId);
    }
    return item;
  }

  private static CreateRequisitionCommand.Line catalogLine(CatalogItem item, BigDecimal quantity) {
    return new CreateRequisitionCommand.Line(
        item.getItemId(),
        item.getItemName(),
        item.getCategoryId(),
        quantity,
        item.getUnit(),
        item.getUnitPrice(),
        BigDecimal.ZERO,
        item.getVendorPartyId());
  }

  /** 币种归集：首个非空币种为准，后续不一致即整单拒绝。 */
  private static final class CurrencyAccumulator {
    private String value;

    CurrencyAccumulator(String initial) {
      this.value = initial;
    }

    void accept(String currency) {
      if (value != null && !value.isBlank() && !value.equals(currency)) {
        throw ProcurementErrors.of(
            ProcurementErrorCodes.CATALOG_CURRENCY_MISMATCH,
            "请购币种=" + value + " 与目录币种=" + currency + " 不一致");
      }
      this.value = currency;
    }

    String value() {
      return value;
    }
  }
}
