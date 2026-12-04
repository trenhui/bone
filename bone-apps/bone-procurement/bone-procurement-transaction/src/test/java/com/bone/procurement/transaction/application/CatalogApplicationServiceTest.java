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
import com.bone.procurement.transaction.application.command.CreateCatalogItemCommand;
import com.bone.procurement.transaction.application.command.CreateCatalogRequisitionCommand;
import com.bone.procurement.transaction.application.command.CreateRequisitionCommand;
import com.bone.procurement.transaction.domain.model.catalog.CatalogItem;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionLine;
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

/** 目录化自助采购：服务端计价、有效期/启用/租户/币种/数量门禁与停用语义。 */
@ExtendWith(MockitoExtension.class)
class CatalogApplicationServiceTest {

  private static final Long TENANT = 1L;
  private static final String CATALOG = "CAT-OFFICE";
  private static final String ITEM = "ITEM-1";

  @Mock CatalogItemRepository catalogRepo;
  @Mock RequisitionApplicationService requisitionService;

  private CatalogApplicationService service;

  @BeforeEach
  void setUp() {
    service = new CatalogApplicationService(catalogRepo, requisitionService);
  }

  private CatalogItem item(BigDecimal price, boolean active, Date from, Date to) {
    CatalogItem item = new CatalogItem();
    item.setId(9L);
    item.setTenantId(TENANT);
    item.setCatalogId(CATALOG);
    item.setItemId(ITEM);
    item.setItemName("打印纸");
    item.setUnit("箱");
    item.setUnitPrice(price);
    item.setCurrency("CNY");
    item.setEffectiveFrom(from);
    item.setEffectiveTo(to);
    item.setActive(active);
    item.setVersion(0);
    return item;
  }

  private CatalogItem activeItem() {
    return item(
        new BigDecimal("12.3456"),
        true,
        new Date(System.currentTimeMillis() - 86_400_000L),
        new Date(System.currentTimeMillis() + 86_400_000L));
  }

  private CreateCatalogRequisitionCommand order(String currency) {
    return new CreateCatalogRequisitionCommand(
        TENANT,
        2L,
        1L,
        3L,
        "办公用品补货",
        false,
        "杭州市",
        null,
        currency,
        null,
        List.of(new CreateCatalogRequisitionCommand.Line(CATALOG, ITEM, new BigDecimal("3"))));
  }

  @Test
  void 自助请购按目录价计价且客户端无法自报价格() {
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM))
        .thenReturn(Optional.of(activeItem()));
    when(requisitionService.create(any())).thenReturn(new Requisition());

    service.createRequisition(order("CNY"));

    ArgumentCaptor<CreateRequisitionCommand> captor =
        ArgumentCaptor.forClass(CreateRequisitionCommand.class);
    verify(requisitionService).create(captor.capture());
    CreateRequisitionCommand cmd = captor.getValue();
    assertThat(cmd.lines()).hasSize(1);
    assertThat(cmd.lines().get(0).netPrice()).isEqualByComparingTo("12.3456");
    assertThat(cmd.lines().get(0).taxRate()).isEqualByComparingTo("0");
    assertThat(cmd.lines().get(0).itemName()).isEqualTo("打印纸");
    assertThat(cmd.lines().get(0).unit()).isEqualTo("箱");
    assertThat(cmd.currency()).isEqualTo("CNY");
    assertThat(cmd.declaredAmount()).isNull();
  }

  @Test
  void 请购总额由服务端行合计生成() {
    RequisitionRepository reqRepo = org.mockito.Mockito.mock(RequisitionRepository.class);
    RequisitionLineRepository lineRepo = org.mockito.Mockito.mock(RequisitionLineRepository.class);
    OrderNoGenerator noGen = org.mockito.Mockito.mock(OrderNoGenerator.class);
    PurchaseOrderApplicationService poService =
        org.mockito.Mockito.mock(PurchaseOrderApplicationService.class);
    RequisitionApplicationService realRequisition =
        new RequisitionApplicationService(reqRepo, lineRepo, noGen, poService, () -> null);
    CatalogApplicationService catalogService =
        new CatalogApplicationService(catalogRepo, realRequisition);
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM))
        .thenReturn(Optional.of(activeItem()));
    when(noGen.nextPoRequisitionNo(TENANT)).thenReturn("PR-2026-000001");
    when(reqRepo.save(any())).thenReturn(1L);
    when(lineRepo.save(any())).thenReturn(1L);

    Requisition created = catalogService.createRequisition(order(null));

    assertThat(created.getTotalAmount()).isEqualByComparingTo("37.0368");
    ArgumentCaptor<RequisitionLine> lineCaptor = ArgumentCaptor.forClass(RequisitionLine.class);
    verify(lineRepo).save(lineCaptor.capture());
    assertThat(lineCaptor.getValue().getLineAmount()).isEqualByComparingTo("37.0368");
  }

  @Test
  void 停用目录项拒绝请购() {
    CatalogItem inactive = activeItem();
    inactive.setActive(false);
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM)).thenReturn(Optional.of(inactive));

    assertThatThrownBy(() -> service.createRequisition(order("CNY")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31415");
    verify(requisitionService, never()).create(any());
  }

  @Test
  void 过期目录项拒绝请购() {
    long now = System.currentTimeMillis();
    CatalogItem expired =
        item(new BigDecimal("12.3456"), true, new Date(now - 172_800_000L), new Date(now - 1_000L));
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM)).thenReturn(Optional.of(expired));

    assertThatThrownBy(() -> service.createRequisition(order("CNY")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31415");
    verify(requisitionService, never()).create(any());
  }

  @Test
  void 未生效目录项拒绝请购() {
    long now = System.currentTimeMillis();
    CatalogItem future = item(new BigDecimal("12.3456"), true, new Date(now + 86_400_000L), null);
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM)).thenReturn(Optional.of(future));

    assertThatThrownBy(() -> service.createRequisition(order("CNY")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31415");
  }

  @Test
  void 跨租户目录项等同不存在() {
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service.createRequisition(order("CNY")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31414");
    verify(requisitionService, never()).create(any());
  }

  @Test
  void 币种与目录不一致拒绝请购() {
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM))
        .thenReturn(Optional.of(activeItem()));

    assertThatThrownBy(() -> service.createRequisition(order("USD")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31418");
    verify(requisitionService, never()).create(any());
  }

  @Test
  void 数量非正拒绝请购() {
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM))
        .thenReturn(Optional.of(activeItem()));
    CreateCatalogRequisitionCommand zero =
        new CreateCatalogRequisitionCommand(
            TENANT,
            2L,
            1L,
            3L,
            null,
            false,
            null,
            null,
            "CNY",
            null,
            List.of(new CreateCatalogRequisitionCommand.Line(CATALOG, ITEM, BigDecimal.ZERO)));

    assertThatThrownBy(() -> service.createRequisition(zero))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31417");
    verify(requisitionService, never()).create(any());
  }

  @Test
  void 重复目录项被拒() {
    when(catalogRepo.findByCatalogAndItem(TENANT, CATALOG, ITEM))
        .thenReturn(Optional.of(activeItem()));

    assertThatThrownBy(
            () ->
                service.createItem(
                    new CreateCatalogItemCommand(
                        TENANT,
                        CATALOG,
                        ITEM,
                        "打印纸",
                        "箱",
                        new BigDecimal("12.3456"),
                        "CNY",
                        "SUP-1",
                        "CT-2026-000001",
                        "CATEGORY-1",
                        new Date(),
                        null,
                        true)))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31416");
    verify(catalogRepo, never()).save(any());
  }

  @Test
  void 生效截止早于开始被拒() {
    Date from = new Date(System.currentTimeMillis() + 10_000L);
    Date to = new Date(System.currentTimeMillis());
    assertThatThrownBy(
            () ->
                service.createItem(
                    new CreateCatalogItemCommand(
                        TENANT,
                        CATALOG,
                        ITEM,
                        "打印纸",
                        "箱",
                        new BigDecimal("12.3456"),
                        "CNY",
                        null,
                        null,
                        null,
                        from,
                        to,
                        true)))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31417");
  }

  @Test
  void 停用只翻转状态不物理删除且重复停用不写库() {
    CatalogItem item = activeItem();
    when(catalogRepo.findByIdAndTenant(TENANT, 9L)).thenReturn(Optional.of(item));

    CatalogItem deactivated = service.deactivate(TENANT, 9L);

    assertThat(deactivated.getActive()).isFalse();
    verify(catalogRepo).save(item);

    org.mockito.Mockito.reset(catalogRepo);
    when(catalogRepo.findByIdAndTenant(TENANT, 9L)).thenReturn(Optional.of(item));
    service.deactivate(TENANT, 9L);
    verify(catalogRepo, never()).save(any());
  }

  @Test
  void 跨租户停用等同不存在() {
    when(catalogRepo.findByIdAndTenant(TENANT, 9L)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service.deactivate(TENANT, 9L))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31414");
    verify(catalogRepo, never()).save(any());
  }

  @Test
  void 可购清单只查启用且有效期内的目录项() {
    PageResult<CatalogItem> page = PageResult.of(List.of(activeItem()), 1L, 1, 20);
    when(catalogRepo.findPageAvailable(
            eq(TENANT), eq(CATALOG), eq(null), eq("纸"), any(), eq(1), eq(20)))
        .thenReturn(page);

    assertThat(service.listAvailable(TENANT, CATALOG, null, "纸", 1, 20)).isSameAs(page);
    verify(catalogRepo)
        .findPageAvailable(eq(TENANT), eq(CATALOG), eq(null), eq("纸"), any(), eq(1), eq(20));
  }

  @Test
  void 分页参数越界被收敛() {
    when(catalogRepo.findPageAvailable(
            eq(TENANT), eq(null), eq(null), eq(null), any(), eq(1), eq(200)))
        .thenReturn(PageResult.of(List.of(), 0L, 1, 200));

    service.listAvailable(TENANT, null, null, null, 0, 1000);

    verify(catalogRepo)
        .findPageAvailable(eq(TENANT), eq(null), eq(null), eq(null), any(), eq(1), eq(200));
  }

  @Test
  void 新增目录项写入目录价与服务端审计时间() {
    when(catalogRepo.save(any())).thenReturn(11L);
    Date from = new Date();

    CatalogItem created =
        service.createItem(
            new CreateCatalogItemCommand(
                TENANT,
                CATALOG,
                ITEM,
                "打印纸",
                "箱",
                new BigDecimal("12.34567"),
                "CNY",
                "SUP-1",
                "CT-2026-000001",
                "CATEGORY-1",
                from,
                null,
                null));

    assertThat(created.getId()).isEqualTo(11L);
    assertThat(created.getUnitPrice()).isEqualByComparingTo("12.3457");
    assertThat(created.getActive()).isTrue();
    assertThat(created.getVersion()).isZero();
    assertThat(created.getCreatedAt()).isNotNull();
  }
}
