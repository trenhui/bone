package com.bone.procurement.transaction.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.core.exception.BizException;
import com.bone.core.model.PageResult;
import com.bone.procurement.transaction.application.command.CreateCatalogBundleCommand;
import com.bone.procurement.transaction.application.command.CreateCatalogBundleRequisitionCommand;
import com.bone.procurement.transaction.application.command.CreateRequisitionCommand;
import com.bone.procurement.transaction.domain.model.catalog.CatalogBundle;
import com.bone.procurement.transaction.domain.model.catalog.CatalogBundleItem;
import com.bone.procurement.transaction.domain.model.catalog.CatalogItem;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionLine;
import com.bone.procurement.transaction.domain.repository.CatalogBundleItemRepository;
import com.bone.procurement.transaction.domain.repository.CatalogBundleRepository;
import com.bone.procurement.transaction.domain.repository.CatalogItemRepository;
import com.bone.procurement.transaction.domain.repository.RequisitionLineRepository;
import com.bone.procurement.transaction.domain.repository.RequisitionRepository;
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

/** 场景套餐：按套数展开、服务端目录价计价、有效期/租户/币种/数量门禁与停用语义。 */
@ExtendWith(MockitoExtension.class)
class CatalogBundleApplicationServiceTest {

  private static final Long TENANT = 1L;
  private static final String BUNDLE = "BUNDLE-ONBOARD";
  private static final String CATALOG = "CAT-OFFICE";
  private static final String ITEM1 = "ITEM-1";
  private static final String ITEM2 = "ITEM-2";

  @Mock CatalogBundleRepository bundleRepo;
  @Mock CatalogBundleItemRepository bundleItemRepo;
  @Mock CatalogItemRepository catalogRepo;
  @Mock RequisitionApplicationService requisitionService;

  private CatalogBundleApplicationService service;

  @BeforeEach
  void setUp() {
    service =
        new CatalogBundleApplicationService(
            bundleRepo, bundleItemRepo, catalogRepo, requisitionService);
  }

  private CatalogBundle bundle(boolean active, Date from, Date to) {
    CatalogBundle bundle = new CatalogBundle();
    bundle.setId(9L);
    bundle.setTenantId(TENANT);
    bundle.setBundleId(BUNDLE);
    bundle.setBundleName("入职套装");
    bundle.setEffectiveFrom(from);
    bundle.setEffectiveTo(to);
    bundle.setActive(active);
    bundle.setVersion(0);
    return bundle;
  }

  private CatalogBundle activeBundle() {
    return bundle(
        true,
        new Date(System.currentTimeMillis() - 86_400_000L),
        new Date(System.currentTimeMillis() + 86_400_000L));
  }

  private CatalogItem catalogItem(String itemId, String price, String currency, boolean active) {
    CatalogItem item = new CatalogItem();
    item.setTenantId(TENANT);
    item.setCatalogId(CATALOG);
    item.setItemId(itemId);
    item.setItemName(itemId + "-名称");
    item.setUnit("个");
    item.setUnitPrice(new BigDecimal(price));
    item.setCurrency(currency);
    item.setEffectiveFrom(new Date(System.currentTimeMillis() - 86_400_000L));
    item.setEffectiveTo(new Date(System.currentTimeMillis() + 86_400_000L));
    item.setActive(active);
    item.setVersion(0);
    return item;
  }

  private CatalogBundleItem bundleItem(String itemId, String quantity) {
    CatalogBundleItem item = new CatalogBundleItem();
    item.setTenantId(TENANT);
    item.setBundleId(BUNDLE);
    item.setCatalogId(CATALOG);
    item.setItemId(itemId);
    item.setQuantity(new BigDecimal(quantity));
    item.setVersion(0);
    return item;
  }

  private CreateCatalogBundleRequisitionCommand order(
      String bundleId, String quantity, String currency) {
    return new CreateCatalogBundleRequisitionCommand(
        TENANT,
        2L,
        1L,
        3L,
        "新人入职",
        false,
        "杭州市",
        null,
        currency,
        null,
        bundleId,
        new BigDecimal(quantity));
  }

  @Test
  void 套餐请购按套数展开并逐项取目录价() {
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(activeBundle()));
    when(bundleItemRepo.findByBundleId(TENANT, BUNDLE))
        .thenReturn(List.of(bundleItem(ITEM1, "2"), bundleItem(ITEM2, "3")));
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM1))
        .thenReturn(Optional.of(catalogItem(ITEM1, "10.0000", "CNY", true)));
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM2))
        .thenReturn(Optional.of(catalogItem(ITEM2, "5.0000", "CNY", true)));
    when(requisitionService.create(any())).thenReturn(new Requisition());

    service.createRequisition(order(BUNDLE, "3", "CNY"));

    ArgumentCaptor<CreateRequisitionCommand> captor =
        ArgumentCaptor.forClass(CreateRequisitionCommand.class);
    verify(requisitionService).create(captor.capture());
    CreateRequisitionCommand cmd = captor.getValue();
    assertThat(cmd.lines()).hasSize(2);
    assertThat(cmd.lines().get(0).quantity()).isEqualByComparingTo("6");
    assertThat(cmd.lines().get(0).netPrice()).isEqualByComparingTo("10.0000");
    assertThat(cmd.lines().get(1).quantity()).isEqualByComparingTo("9");
    assertThat(cmd.lines().get(1).netPrice()).isEqualByComparingTo("5.0000");
    assertThat(cmd.declaredAmount()).isNull();
  }

  @Test
  void 套餐请购总额由服务端行合计生成() {
    RequisitionRepository reqRepo = org.mockito.Mockito.mock(RequisitionRepository.class);
    RequisitionLineRepository lineRepo = org.mockito.Mockito.mock(RequisitionLineRepository.class);
    OrderNoGenerator noGen = org.mockito.Mockito.mock(OrderNoGenerator.class);
    PurchaseOrderApplicationService poService =
        org.mockito.Mockito.mock(PurchaseOrderApplicationService.class);
    RequisitionApplicationService realRequisition =
        new RequisitionApplicationService(reqRepo, lineRepo, noGen, poService, () -> null);
    CatalogBundleApplicationService bundleService =
        new CatalogBundleApplicationService(
            bundleRepo, bundleItemRepo, catalogRepo, realRequisition);

    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(activeBundle()));
    when(bundleItemRepo.findByBundleId(TENANT, BUNDLE))
        .thenReturn(List.of(bundleItem(ITEM1, "2"), bundleItem(ITEM2, "1")));
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM1))
        .thenReturn(Optional.of(catalogItem(ITEM1, "10.0000", "CNY", true)));
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM2))
        .thenReturn(Optional.of(catalogItem(ITEM2, "5.0000", "CNY", true)));
    when(noGen.nextPoRequisitionNo(TENANT)).thenReturn("PR-2026-000001");
    when(reqRepo.save(any())).thenReturn(1L);
    when(lineRepo.save(any())).thenReturn(1L);

    Requisition created = bundleService.createRequisition(order(BUNDLE, "3", null));

    assertThat(created.getTotalAmount()).isEqualByComparingTo("75.0000");
    verify(lineRepo, org.mockito.Mockito.times(2)).save(any());
    ArgumentCaptor<RequisitionLine> captor = ArgumentCaptor.forClass(RequisitionLine.class);
    verify(lineRepo, org.mockito.Mockito.times(2)).save(captor.capture());
    assertThat(captor.getAllValues().get(0).getQuantity()).isEqualByComparingTo("6");
    assertThat(captor.getAllValues().get(1).getQuantity()).isEqualByComparingTo("3");
  }

  @Test
  void 停用套餐拒绝请购() {
    CatalogBundle inactive = activeBundle();
    inactive.setActive(false);
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(inactive));

    assertThatThrownBy(() -> service.createRequisition(order(BUNDLE, "1", "CNY")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31420");
    verify(requisitionService, never()).create(any());
  }

  @Test
  void 过期套餐拒绝请购() {
    long now = System.currentTimeMillis();
    CatalogBundle expired = bundle(true, new Date(now - 172_800_000L), new Date(now - 1_000L));
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(expired));

    assertThatThrownBy(() -> service.createRequisition(order(BUNDLE, "1", "CNY")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31420");
  }

  @Test
  void 跨租户套餐等同不存在() {
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service.createRequisition(order(BUNDLE, "1", "CNY")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31419");
    verify(requisitionService, never()).create(any());
  }

  @Test
  void 套餐内目录项过期整单拒绝() {
    CatalogBundleItem item = bundleItem(ITEM1, "1");
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(activeBundle()));
    when(bundleItemRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(List.of(item));
    CatalogItem expired = catalogItem(ITEM1, "10.0000", "CNY", true);
    expired.setEffectiveTo(new Date(System.currentTimeMillis() - 1_000L));
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM1)).thenReturn(Optional.of(expired));

    assertThatThrownBy(() -> service.createRequisition(order(BUNDLE, "1", "CNY")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31415");
    verify(requisitionService, never()).create(any());
  }

  @Test
  void 币种与目录不一致拒绝请购() {
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(activeBundle()));
    when(bundleItemRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(List.of(bundleItem(ITEM1, "1")));
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM1))
        .thenReturn(Optional.of(catalogItem(ITEM1, "10.0000", "CNY", true)));

    assertThatThrownBy(() -> service.createRequisition(order(BUNDLE, "1", "USD")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31418");
  }

  @Test
  void 套数非正拒绝请购() {
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(activeBundle()));

    assertThatThrownBy(() -> service.createRequisition(order(BUNDLE, "0", "CNY")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31422");
    verify(requisitionService, never()).create(any());
  }

  @Test
  void 重复套餐被拒() {
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(activeBundle()));

    assertThatThrownBy(
            () ->
                service.createBundle(
                    new CreateCatalogBundleCommand(
                        TENANT,
                        BUNDLE,
                        "入职套装",
                        null,
                        new Date(),
                        null,
                        true,
                        List.of(
                            new CreateCatalogBundleCommand.Item(CATALOG, ITEM1, BigDecimal.ONE)))))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31421");
    verify(bundleRepo, never()).save(any());
  }

  @Test
  void 套餐引用不存在目录项与重复目录项被拒() {
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM1)).thenReturn(Optional.empty());
    CreateCatalogBundleCommand missing =
        new CreateCatalogBundleCommand(
            TENANT,
            BUNDLE,
            "入职套装",
            null,
            new Date(),
            null,
            true,
            List.of(new CreateCatalogBundleCommand.Item(CATALOG, ITEM1, BigDecimal.ONE)));

    assertThatThrownBy(() -> service.createBundle(missing))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31414");

    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM1))
        .thenReturn(Optional.of(catalogItem(ITEM1, "10.0000", "CNY", true)));
    CreateCatalogBundleCommand duplicated =
        new CreateCatalogBundleCommand(
            TENANT,
            BUNDLE,
            "入职套装",
            null,
            new Date(),
            null,
            true,
            List.of(
                new CreateCatalogBundleCommand.Item(CATALOG, ITEM1, BigDecimal.ONE),
                new CreateCatalogBundleCommand.Item(CATALOG, ITEM1, BigDecimal.ONE)));
    assertThatThrownBy(() -> service.createBundle(duplicated))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31422");
    verify(bundleRepo, never()).save(any());
  }

  @Test
  void 有效期截止早于开始被拒() {
    Date from = new Date(System.currentTimeMillis() + 10_000L);
    Date to = new Date(System.currentTimeMillis());
    assertThatThrownBy(
            () ->
                service.createBundle(
                    new CreateCatalogBundleCommand(
                        TENANT,
                        BUNDLE,
                        "入职套装",
                        null,
                        from,
                        to,
                        true,
                        List.of(
                            new CreateCatalogBundleCommand.Item(CATALOG, ITEM1, BigDecimal.ONE)))))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31422");
  }

  @Test
  void 停用套餐只翻转状态且重复停用不写库() {
    CatalogBundle bundle = activeBundle();
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(bundle));

    CatalogBundle deactivated = service.deactivate(TENANT, BUNDLE);

    assertThat(deactivated.getActive()).isFalse();
    verify(bundleRepo).save(bundle);

    org.mockito.Mockito.reset(bundleRepo);
    when(bundleRepo.findByBundleId(TENANT, BUNDLE)).thenReturn(Optional.of(bundle));
    service.deactivate(TENANT, BUNDLE);
    verify(bundleRepo, never()).save(any());
  }

  @Test
  void 可购套餐查询只查启用且有效期内的套餐() {
    PageResult<CatalogBundle> page = PageResult.of(List.of(activeBundle()), 1L, 1, 20);
    when(bundleRepo.findPageAvailable(eq(TENANT), eq("CAT"), eq("套装"), any(), eq(1), eq(20)))
        .thenReturn(page);

    assertThat(service.listAvailable(TENANT, "CAT", "套装", 1, 20)).isSameAs(page);
  }
}
