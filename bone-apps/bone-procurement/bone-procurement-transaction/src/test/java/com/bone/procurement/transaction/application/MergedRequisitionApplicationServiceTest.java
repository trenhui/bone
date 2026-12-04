package com.bone.procurement.transaction.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.core.exception.BizException;
import com.bone.procurement.transaction.application.command.CreateMergedRequisitionCommand;
import com.bone.procurement.transaction.application.command.CreateRequisitionCommand;
import com.bone.procurement.transaction.domain.model.catalog.CatalogBundle;
import com.bone.procurement.transaction.domain.model.catalog.CatalogBundleItem;
import com.bone.procurement.transaction.domain.model.catalog.CatalogItem;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.repository.CatalogBundleItemRepository;
import com.bone.procurement.transaction.domain.repository.CatalogBundleRepository;
import com.bone.procurement.transaction.domain.repository.CatalogItemRepository;
import java.math.BigDecimal;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** 多方式合并请购：目录/套餐/人工合并一单，目录价服务端注入，人工行不携带供应商。 */
@ExtendWith(MockitoExtension.class)
class MergedRequisitionApplicationServiceTest {

  private static final Long TENANT = 1L;
  private static final String CATALOG = "CAT-OFFICE";
  private static final String BUNDLE = "BUNDLE-ONBOARD";

  @Mock CatalogItemRepository catalogRepo;
  @Mock CatalogBundleRepository bundleRepo;
  @Mock CatalogBundleItemRepository bundleItemRepo;
  @Mock RequisitionApplicationService requisitionService;

  private MergedRequisitionApplicationService service;

  @BeforeEach
  void setUp() {
    service =
        new MergedRequisitionApplicationService(
            catalogRepo, bundleRepo, bundleItemRepo, requisitionService);
  }

  private CatalogItem item(String itemId, String price, String vendor) {
    CatalogItem item = new CatalogItem();
    item.setTenantId(TENANT);
    item.setCatalogId(CATALOG);
    item.setItemId(itemId);
    item.setItemName(itemId + "-名称");
    item.setCategoryId("CAT-1");
    item.setUnit("个");
    item.setUnitPrice(new BigDecimal(price));
    item.setCurrency("CNY");
    item.setVendorPartyId(vendor);
    item.setEffectiveFrom(new Date(System.currentTimeMillis() - 86_400_000L));
    item.setEffectiveTo(new Date(System.currentTimeMillis() + 86_400_000L));
    item.setActive(true);
    item.setVersion(0);
    return item;
  }

  private CatalogBundle activeBundle() {
    CatalogBundle bundle = new CatalogBundle();
    bundle.setTenantId(TENANT);
    bundle.setBundleId(BUNDLE);
    bundle.setActive(true);
    bundle.setEffectiveFrom(new Date(System.currentTimeMillis() - 86_400_000L));
    bundle.setEffectiveTo(new Date(System.currentTimeMillis() + 86_400_000L));
    bundle.setVersion(0);
    return bundle;
  }

  private CatalogBundleItem bundleItem(String itemId, String qty) {
    CatalogBundleItem item = new CatalogBundleItem();
    item.setTenantId(TENANT);
    item.setBundleId(BUNDLE);
    item.setCatalogId(CATALOG);
    item.setItemId(itemId);
    item.setQuantity(new BigDecimal(qty));
    item.setVersion(0);
    return item;
  }

  private CreateMergedRequisitionCommand command(
      List<CreateMergedRequisitionCommand.CatalogLine> catalogLines,
      List<CreateMergedRequisitionCommand.BundleLine> bundles,
      List<CreateMergedRequisitionCommand.ManualLine> manualLines,
      String currency) {
    return new CreateMergedRequisitionCommand(
        TENANT,
        2L,
        1L,
        3L,
        "合并采购",
        false,
        "杭州市",
        null,
        null,
        null,
        currency,
        null,
        catalogLines,
        bundles,
        manualLines);
  }

  @Test
  void 目录套餐人工合并为一单且目录价由服务端注入() {
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, "ITEM-1"))
        .thenReturn(Optional.of(item("ITEM-1", "10.0000", "SUP-1")));
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, "ITEM-2"))
        .thenReturn(Optional.of(item("ITEM-2", "5.0000", "SUP-1")));
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(activeBundle()));
    when(bundleItemRepo.findByBundleId(TENANT, BUNDLE))
        .thenReturn(List.of(bundleItem("ITEM-2", "2")));
    when(requisitionService.create(any())).thenReturn(new Requisition());

    service.create(
        command(
            List.of(
                new CreateMergedRequisitionCommand.CatalogLine(
                    CATALOG, "ITEM-1", new BigDecimal("3"))),
            List.of(new CreateMergedRequisitionCommand.BundleLine(BUNDLE, new BigDecimal("2"))),
            List.of(
                new CreateMergedRequisitionCommand.ManualLine(
                    "ITEM-X",
                    "人工物料",
                    "CAT-9",
                    BigDecimal.ONE,
                    "个",
                    new BigDecimal("7.0000"),
                    BigDecimal.ZERO)),
            "CNY"));

    ArgumentCaptor<CreateRequisitionCommand> captor =
        ArgumentCaptor.forClass(CreateRequisitionCommand.class);
    verify(requisitionService).create(captor.capture());
    CreateRequisitionCommand cmd = captor.getValue();
    assertThat(cmd.lines()).hasSize(3);
    // 目录行：服务端目录价 + 目录供应商
    assertThat(cmd.lines().get(0).netPrice()).isEqualByComparingTo("10.0000");
    assertThat(cmd.lines().get(0).vendorPartyId()).isEqualTo("SUP-1");
    // 套餐行：每套 2 个 × 2 套 = 4，仍取目录价
    assertThat(cmd.lines().get(1).quantity()).isEqualByComparingTo("4.000000");
    assertThat(cmd.lines().get(1).netPrice()).isEqualByComparingTo("5.0000");
    // 人工行：显式净价、无供应商（不触发自动下单）
    assertThat(cmd.lines().get(2).vendorPartyId()).isNull();
    assertThat(cmd.lines().get(2).netPrice()).isEqualByComparingTo("7.0000");
  }

  @Test
  void 三类来源全空被拒绝31417() {
    assertThatThrownBy(() -> service.create(command(null, null, null, "CNY")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31417");
  }

  @Test
  void 纯人工行缺币种被拒绝31417() {
    assertThatThrownBy(
            () ->
                service.create(
                    command(
                        null,
                        null,
                        List.of(
                            new CreateMergedRequisitionCommand.ManualLine(
                                "ITEM-X",
                                "人工物料",
                                null,
                                BigDecimal.ONE,
                                "个",
                                BigDecimal.ONE,
                                BigDecimal.ZERO)),
                        null)))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31417");
  }

  @Test
  void 目录币种与声明币种不一致被拒绝31418() {
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, "ITEM-1"))
        .thenReturn(Optional.of(item("ITEM-1", "10.0000", "SUP-1")));
    assertThatThrownBy(
            () ->
                service.create(
                    command(
                        List.of(
                            new CreateMergedRequisitionCommand.CatalogLine(
                                CATALOG, "ITEM-1", BigDecimal.ONE)),
                        null,
                        null,
                        "USD")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31418");
  }
}
