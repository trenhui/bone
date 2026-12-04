package com.bone.procurement.transaction.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.core.model.PageResult;
import com.bone.procurement.transaction.application.command.CreateCatalogItemCommand;
import com.bone.procurement.transaction.application.command.CreateCatalogRequisitionCommand;
import com.bone.procurement.transaction.application.command.CreateRequisitionCommand;
import com.bone.procurement.transaction.domain.ProcurementErrorCodes;
import com.bone.procurement.transaction.domain.ProcurementErrors;
import com.bone.procurement.transaction.domain.model.catalog.CatalogItem;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.repository.CatalogItemRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 目录化自助采购应用服务。
 *
 * <p>两个安全边界：① 目录项按租户锚定读取，跨租户等同不存在；② 自助请购只接收目录项与数量， 价格由服务端按目录价写入，客户端无法自报价格。
 *
 * <p>@NoDomainEvent：目录项与请购单均为本地事务内的内部状态迁移，本期不发领域事件（E-5.4）。
 */
@Service
@NoDomainEvent
public class CatalogApplicationService {

  private static final int MONEY_SCALE = 4;

  private final CatalogItemRepository repository;
  private final RequisitionApplicationService requisitionService;

  public CatalogApplicationService(
      CatalogItemRepository repository, RequisitionApplicationService requisitionService) {
    this.repository = repository;
    this.requisitionService = requisitionService;
  }

  /** 新增目录项：同租户同目录同物料唯一，重复即拒，不做隐式改价。 */
  @Transactional
  public CatalogItem createItem(CreateCatalogItemCommand cmd) {
    if (cmd.effectiveTo() != null && !cmd.effectiveTo().after(cmd.effectiveFrom())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_ITEM_INVALID, "生效截止必须晚于生效开始：" + cmd.catalogId());
    }
    repository
        .findByCatalogAndItem(cmd.tenantId(), cmd.catalogId(), cmd.itemId())
        .ifPresent(
            existing -> {
              throw ProcurementErrors.of(
                  ProcurementErrorCodes.CATALOG_ITEM_DUPLICATE,
                  "目录项已存在：" + cmd.catalogId() + "/" + cmd.itemId());
            });

    Date now = new Date();
    CatalogItem item = new CatalogItem();
    item.setTenantId(cmd.tenantId());
    item.setCatalogId(cmd.catalogId());
    item.setItemId(cmd.itemId());
    item.setItemName(cmd.itemName());
    item.setUnit(cmd.unit());
    item.setUnitPrice(cmd.unitPrice().setScale(MONEY_SCALE, RoundingMode.HALF_UP));
    item.setCurrency(cmd.currency());
    item.setVendorPartyId(cmd.vendorPartyId());
    item.setContractNo(cmd.contractNo());
    item.setCategoryId(cmd.categoryId());
    item.setEffectiveFrom(cmd.effectiveFrom());
    item.setEffectiveTo(cmd.effectiveTo());
    item.setActive(cmd.active() == null || cmd.active());
    item.setVersion(0);
    item.setCreatedAt(now);
    item.setUpdatedAt(now);
    Long id = repository.save(item);
    item.setId(id);
    return item;
  }

  /** 可购清单：只返回启用且当前时间在有效期内的目录项。 */
  @Transactional(readOnly = true)
  public PageResult<CatalogItem> listAvailable(
      Long tenantId, String catalogId, String categoryId, String keyword, int page, int size) {
    return repository.findPageAvailable(
        tenantId,
        catalogId,
        categoryId,
        keyword,
        new Date(),
        Math.max(page, 1),
        Math.min(Math.max(size, 1), 200));
  }

  /** 停用目录项：只翻转 active，不物理删除，保证历史请购可追溯。 */
  @Transactional
  public CatalogItem deactivate(Long tenantId, Long id) {
    CatalogItem item =
        repository
            .findByIdAndTenant(tenantId, id)
            .orElseThrow(
                () ->
                    ProcurementErrors.of(
                        ProcurementErrorCodes.CATALOG_ITEM_NOT_FOUND, "目录项不存在：" + id));
    if (!Boolean.FALSE.equals(item.getActive())) {
      item.setActive(false);
      item.setUpdatedAt(new Date());
      repository.save(item);
    }
    return item;
  }

  /**
   * 目录化自助请购：按目录价服务端计价生成请购单（DRAFT）。
   *
   * <p>校验顺序为「存在 → 启用 → 有效期 → 数量 → 币种」，任一不满足即整单拒绝，不生成半张请购单。
   */
  @Transactional
  public Requisition createRequisition(CreateCatalogRequisitionCommand cmd) {
    if (cmd.lines() == null || cmd.lines().isEmpty()) {
      throw ProcurementErrors.of(ProcurementErrorCodes.CATALOG_ITEM_INVALID, "请购行不能为空");
    }
    Date now = new Date();
    String currency = cmd.currency();
    List<CreateRequisitionCommand.Line> lines = new ArrayList<>();
    for (CreateCatalogRequisitionCommand.Line requested : cmd.lines()) {
      CatalogItem item =
          repository
              .findByCatalogAndItem(cmd.tenantId(), requested.catalogId(), requested.itemId())
              .orElseThrow(
                  () ->
                      ProcurementErrors.of(
                          ProcurementErrorCodes.CATALOG_ITEM_NOT_FOUND,
                          "目录项不存在或不属于本租户：" + requested.catalogId() + "/" + requested.itemId()));
      requireAvailable(item, now);
      if (requested.quantity() == null || requested.quantity().signum() <= 0) {
        throw ProcurementErrors.of(
            ProcurementErrorCodes.CATALOG_ITEM_INVALID,
            "请购数量必须大于 0：" + requested.catalogId() + "/" + requested.itemId());
      }
      if (currency != null && !currency.isBlank() && !currency.equals(item.getCurrency())) {
        throw ProcurementErrors.of(
            ProcurementErrorCodes.CATALOG_CURRENCY_MISMATCH,
            "请购币种=" + currency + " 与目录币种=" + item.getCurrency() + " 不一致");
      }
      currency = item.getCurrency();
      lines.add(
          new CreateRequisitionCommand.Line(
              item.getItemId(),
              item.getItemName(),
              item.getCategoryId(),
              requested.quantity(),
              item.getUnit(),
              item.getUnitPrice(),
              BigDecimal.ZERO,
              item.getVendorPartyId()));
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

  private static void requireAvailable(CatalogItem item, Date now) {
    if (!item.availableAt(now)) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.CATALOG_ITEM_UNAVAILABLE,
          "目录项未启用或不在有效期内：" + item.getCatalogId() + "/" + item.getItemId());
    }
  }
}
