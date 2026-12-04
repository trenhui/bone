package com.bone.procurement.transaction.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.core.model.PageResult;
import com.bone.procurement.transaction.application.command.CreateCatalogBundleCommand;
import com.bone.procurement.transaction.application.command.CreateCatalogBundleRequisitionCommand;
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
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 场景套餐应用服务。
 *
 * <p>套餐只做「目录项 × 每套数量」的打包，不持有套餐价：下单时逐项读取目录价并按套数展开， 价格与有效性仍以目录项为唯一真源，避免套餐价与目录价两套口径。
 *
 * <p>@NoDomainEvent：套餐维护与请购生成均为本地事务内的内部状态迁移（E-5.4）。
 */
@Service
@NoDomainEvent
public class CatalogBundleApplicationService {

  private static final int MONEY_SCALE = 4;

  private final CatalogBundleRepository bundleRepository;
  private final CatalogBundleItemRepository bundleItemRepository;
  private final CatalogItemRepository catalogItemRepository;
  private final RequisitionApplicationService requisitionService;

  public CatalogBundleApplicationService(
      CatalogBundleRepository bundleRepository,
      CatalogBundleItemRepository bundleItemRepository,
      CatalogItemRepository catalogItemRepository,
      RequisitionApplicationService requisitionService) {
    this.bundleRepository = bundleRepository;
    this.bundleItemRepository = bundleItemRepository;
    this.catalogItemRepository = catalogItemRepository;
    this.requisitionService = requisitionService;
  }

  /** 新增套餐：同租户套餐编号唯一；组成行必须引用本租户存在的目录项且不重复。 */
  @Transactional
  public CatalogBundle createBundle(CreateCatalogBundleCommand cmd) {
    if (cmd.effectiveTo() != null && !cmd.effectiveTo().after(cmd.effectiveFrom())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_BUNDLE_INVALID, "生效截止必须晚于生效开始：" + cmd.bundleId());
    }
    bundleRepository
        .findByBundleId(cmd.tenantId(), cmd.bundleId())
        .ifPresent(
            existing -> {
              throw ProcurementErrors.of(
                  ProcurementErrorCodes.CATALOG_BUNDLE_DUPLICATE, "套餐已存在：" + cmd.bundleId());
            });

    Set<String> seen = new HashSet<>();
    Date now = new Date();
    for (CreateCatalogBundleCommand.Item line : cmd.items()) {
      String key = line.catalogId() + "/" + line.itemId();
      if (!seen.add(key)) {
        throw ProcurementErrors.of(ProcurementErrorCodes.CATALOG_BUNDLE_INVALID, "套餐内目录项重复：" + key);
      }
      if (line.quantity() == null || line.quantity().signum() <= 0) {
        throw ProcurementErrors.of(
            ProcurementErrorCodes.CATALOG_BUNDLE_INVALID, "套餐内数量必须大于 0：" + key);
      }
      catalogItemRepository
          .findByCatalogAndItem(cmd.tenantId(), line.catalogId(), line.itemId())
          .orElseThrow(
              () ->
                  ProcurementErrors.of(
                      ProcurementErrorCodes.CATALOG_ITEM_NOT_FOUND, "套餐引用的目录项不存在或不属于本租户：" + key));
    }

    CatalogBundle bundle = new CatalogBundle();
    bundle.setTenantId(cmd.tenantId());
    bundle.setBundleId(cmd.bundleId());
    bundle.setBundleName(cmd.bundleName());
    bundle.setCategoryId(cmd.categoryId());
    bundle.setEffectiveFrom(cmd.effectiveFrom());
    bundle.setEffectiveTo(cmd.effectiveTo());
    bundle.setActive(cmd.active() == null || cmd.active());
    bundle.setVersion(0);
    bundle.setCreatedAt(now);
    bundle.setUpdatedAt(now);
    Long id = bundleRepository.save(bundle);
    bundle.setId(id);

    for (CreateCatalogBundleCommand.Item line : cmd.items()) {
      CatalogBundleItem item = new CatalogBundleItem();
      item.setTenantId(cmd.tenantId());
      item.setBundleId(cmd.bundleId());
      item.setCatalogId(line.catalogId());
      item.setItemId(line.itemId());
      item.setQuantity(line.quantity());
      item.setVersion(0);
      item.setCreatedAt(now);
      item.setUpdatedAt(now);
      bundleItemRepository.save(item);
    }
    return bundle;
  }

  /** 可购套餐：只返回启用且当前时间在有效期内的套餐。 */
  @Transactional(readOnly = true)
  public PageResult<CatalogBundle> listAvailable(
      Long tenantId, String categoryId, String keyword, int page, int size) {
    return bundleRepository.findPageAvailable(
        tenantId,
        categoryId,
        keyword,
        new Date(),
        Math.max(page, 1),
        Math.min(Math.max(size, 1), 200));
  }

  /** 停用套餐：只翻转 active，组成行保留用于追溯。 */
  @Transactional
  public CatalogBundle deactivate(Long tenantId, String bundleId) {
    CatalogBundle bundle =
        bundleRepository
            .findByBundleId(tenantId, bundleId)
            .orElseThrow(
                () ->
                    ProcurementErrors.of(
                        ProcurementErrorCodes.CATALOG_BUNDLE_NOT_FOUND, "套餐不存在：" + bundleId));
    if (!Boolean.FALSE.equals(bundle.getActive())) {
      bundle.setActive(false);
      bundle.setUpdatedAt(new Date());
      bundleRepository.save(bundle);
    }
    return bundle;
  }

  /**
   * 场景套餐自助请购：按套数把套餐展开为目录项行，价格取下单时目录价。
   *
   * <p>任一目录项停用/过期/跨租户即整单拒绝；币种需与套餐内目录项一致。
   */
  @Transactional
  public Requisition createRequisition(CreateCatalogBundleRequisitionCommand cmd) {
    CatalogBundle bundle =
        bundleRepository
            .findByBundleId(cmd.tenantId(), cmd.bundleId())
            .orElseThrow(
                () ->
                    ProcurementErrors.of(
                        ProcurementErrorCodes.CATALOG_BUNDLE_NOT_FOUND,
                        "套餐不存在或不属于本租户：" + cmd.bundleId()));
    Date now = new Date();
    if (!bundle.availableAt(now)) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_BUNDLE_UNAVAILABLE, "套餐未启用或不在有效期内：" + cmd.bundleId());
    }
    if (cmd.quantity() == null || cmd.quantity().signum() <= 0) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_BUNDLE_INVALID, "套餐套数必须大于 0：" + cmd.bundleId());
    }
    List<CatalogBundleItem> bundleItems =
        bundleItemRepository.findByBundleId(cmd.tenantId(), cmd.bundleId());
    if (bundleItems.isEmpty()) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_BUNDLE_INVALID, "套餐无组成项，无法请购：" + cmd.bundleId());
    }

    String currency = cmd.currency();
    List<CreateRequisitionCommand.Line> lines = new ArrayList<>();
    for (CatalogBundleItem bundleItem : bundleItems) {
      String key = bundleItem.getCatalogId() + "/" + bundleItem.getItemId();
      CatalogItem catalogItem =
          catalogItemRepository
              .findByCatalogAndItem(
                  cmd.tenantId(), bundleItem.getCatalogId(), bundleItem.getItemId())
              .orElseThrow(
                  () ->
                      ProcurementErrors.of(
                          ProcurementErrorCodes.CATALOG_ITEM_NOT_FOUND, "套餐内目录项不存在或不属于本租户：" + key));
      if (!catalogItem.availableAt(now)) {
        throw ProcurementErrors.of(
            ProcurementErrorCodes.CATALOG_ITEM_UNAVAILABLE, "套餐内目录项未启用或不在有效期内：" + key);
      }
      if (currency != null && !currency.isBlank() && !currency.equals(catalogItem.getCurrency())) {
        throw ProcurementErrors.of(
            ProcurementErrorCodes.CATALOG_CURRENCY_MISMATCH,
            "请购币种=" + currency + " 与目录币种=" + catalogItem.getCurrency() + " 不一致");
      }
      currency = catalogItem.getCurrency();
      BigDecimal quantity =
          bundleItem.getQuantity().multiply(cmd.quantity()).setScale(6, RoundingMode.HALF_UP);
      lines.add(
          new CreateRequisitionCommand.Line(
              catalogItem.getItemId(),
              catalogItem.getItemName(),
              catalogItem.getCategoryId(),
              quantity,
              catalogItem.getUnit(),
              catalogItem.getUnitPrice(),
              BigDecimal.ZERO,
              catalogItem.getVendorPartyId()));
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
            null,
            null,
            currency,
            cmd.budgetRef(),
            null,
            null,
            null,
            lines));
  }
}
