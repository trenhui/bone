package com.bone.procurement.contract.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.core.exception.BizException;
import com.bone.procurement.contract.application.command.CreateContractCommand;
import com.bone.procurement.contract.domain.model.execution.ContractPriceItem;
import com.bone.procurement.contract.domain.model.execution.ContractType;
import com.bone.procurement.contract.domain.model.execution.ProcurementContract;
import com.bone.procurement.contract.domain.repository.ContractPriceItemRepository;
import com.bone.procurement.contract.domain.repository.ProcurementContractRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** 合同履行不变量：生效才可下单、额度不可超用、价格必须在有效期与清单内。 */
@ExtendWith(MockitoExtension.class)
class ContractApplicationServiceTest {

  @Mock ProcurementContractRepository contractRepository;
  @Mock ContractPriceItemRepository priceItemRepository;

  private ContractApplicationService service;
  private final Long tenant = 1L;

  @BeforeEach
  void setUp() {
    service = new ContractApplicationService(contractRepository, priceItemRepository);
  }

  private ProcurementContract contract(String total, boolean active) {
    ProcurementContract c =
        ProcurementContract.create(
            tenant,
            "CT-2026-000001",
            ContractType.FRAMEWORK,
            "SUP-1",
            100L,
            2L,
            "CNY",
            new BigDecimal(total),
            date("2026-01-01"),
            date("2026-12-31"),
            "RFX-1");
    c.setId(9L);
    if (active) {
      c.activate();
    }
    when(contractRepository.findByNo(tenant, "CT-2026-000001")).thenReturn(Optional.of(c));
    return c;
  }

  @Test
  void 额度超用被拒() {
    contract("1000.0000", true);
    service.reserve(tenant, "CT-2026-000001", new BigDecimal("900.0000"));
    assertThatThrownBy(() -> service.reserve(tenant, "CT-2026-000001", new BigDecimal("200.0000")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31605");
  }

  @Test
  void 未生效合同不可占用额度() {
    contract("1000.0000", false);
    assertThatThrownBy(() -> service.reserve(tenant, "CT-2026-000001", new BigDecimal("100.0000")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31605");
  }

  @Test
  void 报价必须在合同有效期内() {
    ProcurementContract c = contract("1000.0000", true);
    assertThatThrownBy(
            () ->
                service.quote(
                    tenant, c.getContractNo(), "ITEM-1", BigDecimal.ONE, date("2027-01-01")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31604");
  }

  @Test
  void 报价命中清单返回合同价格() {
    ProcurementContract c = contract("1000.0000", true);
    ContractPriceItem item = priceItem("ITEM-1", "10.0000", null, null);
    when(priceItemRepository.findByContractIdAndItemId(tenant, 9L, "ITEM-1"))
        .thenReturn(List.of(item));
    ContractApplicationService.PriceQuote quote =
        service.quote(tenant, c.getContractNo(), "ITEM-1", new BigDecimal("5"), date("2026-06-01"));
    assertThat(quote.unitPrice()).isEqualByComparingTo("10.0000");
    assertThat(quote.vendorPartyId()).isEqualTo("SUP-1");
  }

  @Test
  void 低于最小起订量被拒() {
    ProcurementContract c = contract("1000.0000", true);
    ContractPriceItem item = priceItem("ITEM-1", "10.0000", null, new BigDecimal("5"));
    when(priceItemRepository.findByContractIdAndItemId(tenant, 9L, "ITEM-1"))
        .thenReturn(List.of(item));
    assertThatThrownBy(
            () ->
                service.quote(
                    tenant, c.getContractNo(), "ITEM-1", BigDecimal.ONE, date("2026-06-01")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31604");
  }

  @Test
  void 多次报价命中生效时间最晚的版本() {
    ProcurementContract c = contract("1000.0000", true);
    when(priceItemRepository.findByContractIdAndItemId(tenant, 9L, "ITEM-1"))
        .thenReturn(
            List.of(
                priceItem("ITEM-1", "10.0000", date("2026-01-01"), null),
                priceItem("ITEM-1", "12.0000", date("2026-05-01"), null)));

    ContractApplicationService.PriceQuote quote =
        service.quote(tenant, c.getContractNo(), "ITEM-1", BigDecimal.ONE, date("2026-06-01"));

    assertThat(quote.unitPrice()).isEqualByComparingTo("12.0000");
  }

  @Test
  void 再次报价追加价格条目不覆盖历史() {
    ProcurementContract c = contract("1000.0000", true);
    ContractPriceItem added =
        service.addPriceItem(
            tenant,
            c.getContractNo(),
            new CreateContractCommand.PriceItem(
                "ITEM-1",
                "物料1",
                "个",
                new BigDecimal("13.5"),
                new BigDecimal("0.13"),
                "2026-07-01",
                null,
                null));

    assertThat(added.getContractId()).isEqualTo(9L);
    assertThat(added.getUnitPrice()).isEqualByComparingTo("13.5000");
    assertThat(added.getCurrency()).isEqualTo("CNY");
    verify(priceItemRepository).save(added);
  }

  @Test
  void 非正单价与越界税率被拒() {
    ProcurementContract c = contract("1000.0000", true);
    assertThatThrownBy(
            () ->
                service.addPriceItem(
                    tenant,
                    c.getContractNo(),
                    new CreateContractCommand.PriceItem(
                        "ITEM-1",
                        null,
                        null,
                        BigDecimal.ZERO,
                        new BigDecimal("0.13"),
                        null,
                        null,
                        null)))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31604");
    assertThatThrownBy(
            () ->
                service.addPriceItem(
                    tenant,
                    c.getContractNo(),
                    new CreateContractCommand.PriceItem(
                        "ITEM-1",
                        null,
                        null,
                        BigDecimal.ONE,
                        new BigDecimal("1.5"),
                        null,
                        null,
                        null)))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31604");
  }

  private ContractPriceItem priceItem(
      String itemId, String unitPrice, Date from, BigDecimal minQty) {
    ContractPriceItem item = new ContractPriceItem();
    item.setItemId(itemId);
    item.setUnitPrice(new BigDecimal(unitPrice));
    item.setTaxRate(new BigDecimal("0.13"));
    item.setCurrency("CNY");
    item.setValidFrom(from);
    item.setMinQty(minQty);
    return item;
  }

  private static Date date(String iso) {
    return Date.from(LocalDate.parse(iso).atStartOfDay(ZoneOffset.UTC).toInstant());
  }
}
