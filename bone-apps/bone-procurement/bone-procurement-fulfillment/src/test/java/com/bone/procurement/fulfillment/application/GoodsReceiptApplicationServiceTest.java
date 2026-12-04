package com.bone.procurement.fulfillment.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.core.exception.BizException;
import com.bone.procurement.fulfillment.application.command.GoodsReceiptCommand;
import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReceipt;
import com.bone.procurement.fulfillment.domain.port.PoQueryPort;
import com.bone.procurement.fulfillment.domain.port.PoReceiptPort;
import com.bone.procurement.fulfillment.domain.repository.GoodsReceiptLineRepository;
import com.bone.procurement.fulfillment.domain.repository.GoodsReceiptRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** 收货不变量：不超 PO 数量、收满推进 FULLY_RECEIVED、幂等不重复回写。 */
@ExtendWith(MockitoExtension.class)
class GoodsReceiptApplicationServiceTest {

  @Mock GoodsReceiptRepository receiptRepository;
  @Mock GoodsReceiptLineRepository lineRepository;
  @Mock PoQueryPort poQuery;
  @Mock PoReceiptPort poReceipt;
  @Mock ReceivedAmountCalculator calculator;

  private GoodsReceiptApplicationService service;
  private final Long tenant = 1L;

  @BeforeEach
  void setUp() {
    service =
        new GoodsReceiptApplicationService(
            receiptRepository, lineRepository, poQuery, poReceipt, calculator);
  }

  private PoQueryPort.PoSnapshot po() {
    return new PoQueryPort.PoSnapshot(
        "PO-1",
        0,
        "ACKNOWLEDGED",
        "SUP-1",
        List.of(
            new PoQueryPort.PoSnapshot.Line(
                1, "ITEM-1", new BigDecimal("10"), new BigDecimal("10"), new BigDecimal("100"))));
  }

  private GoodsReceiptCommand command(String qty) {
    return new GoodsReceiptCommand(
        tenant,
        "GR-1",
        "PO-1",
        "user-1",
        "2026-06-01",
        List.of(new GoodsReceiptCommand.Line(1, "ITEM-1", new BigDecimal(qty))));
  }

  @Test
  void 超量收货被拒且不回写PO() {
    when(poQuery.findByNo(tenant, "PO-1")).thenReturn(Optional.of(po()));
    when(calculator.calculate(tenant, "PO-1"))
        .thenReturn(
            new ReceivedAmountCalculator.Received(
                new BigDecimal("90.0000"), Map.of(1, new BigDecimal("9"))));
    assertThatThrownBy(() -> service.confirm(command("2")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31507");
    verify(poReceipt, never()).applyReceipt(anyLong(), anyString(), any(), anyBoolean());
  }

  @Test
  void 收满调用回写并标记FULL() {
    when(poQuery.findByNo(tenant, "PO-1")).thenReturn(Optional.of(po()));
    when(calculator.calculate(tenant, "PO-1"))
        .thenReturn(new ReceivedAmountCalculator.Received(BigDecimal.ZERO, Map.of()));
    when(receiptRepository.save(any())).thenAnswer(inv -> 11L);
    GoodsReceipt receipt = service.confirm(command("10"));
    assertThat(receipt.getTotalAmount()).isEqualByComparingTo("100.0000");
    verify(poReceipt)
        .applyReceipt(eq(tenant), eq("PO-1"), eq(new BigDecimal("100.0000")), eq(true));
  }

  @Test
  void 重复收货单号幂等返回且不重复写PO() {
    GoodsReceipt existing = new GoodsReceipt();
    existing.setTenantId(tenant);
    existing.setReceiptNo("GR-1");
    existing.setPoNo("PO-1");
    when(receiptRepository.findByNo(tenant, "GR-1")).thenReturn(Optional.of(existing));
    GoodsReceipt result = service.confirm(command("10"));
    assertThat(result).isSameAs(existing);
    verify(poReceipt, never()).applyReceipt(anyLong(), anyString(), any(), anyBoolean());
  }
}
