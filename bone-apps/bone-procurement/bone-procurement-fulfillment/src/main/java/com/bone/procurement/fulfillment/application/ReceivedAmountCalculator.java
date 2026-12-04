package com.bone.procurement.fulfillment.application;

import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReceipt;
import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReceiptLine;
import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReturn;
import com.bone.procurement.fulfillment.domain.repository.GoodsReceiptLineRepository;
import com.bone.procurement.fulfillment.domain.repository.GoodsReceiptRepository;
import com.bone.procurement.fulfillment.domain.repository.GoodsReturnRepository;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

/** 已收货口径（收货 - 退货）：收货校验、退货校验与开票余额的共同事实源。 */
@Component
public class ReceivedAmountCalculator {

  private final GoodsReceiptRepository receiptRepository;
  private final GoodsReceiptLineRepository lineRepository;
  private final GoodsReturnRepository returnRepository;

  public ReceivedAmountCalculator(
      GoodsReceiptRepository receiptRepository,
      GoodsReceiptLineRepository lineRepository,
      GoodsReturnRepository returnRepository) {
    this.receiptRepository = receiptRepository;
    this.lineRepository = lineRepository;
    this.returnRepository = returnRepository;
  }

  public Received calculate(Long tenantId, String poNo) {
    BigDecimal amount = BigDecimal.ZERO;
    Map<Integer, BigDecimal> qtyByLine = new HashMap<>();
    for (GoodsReceipt receipt : receiptRepository.findByPoNo(tenantId, poNo)) {
      for (GoodsReceiptLine line : lineRepository.findByReceiptId(tenantId, receipt.getId())) {
        amount = amount.add(nullSafe(line.getAmount()));
        qtyByLine.merge(line.getPoLineNo(), nullSafe(line.getQty()), BigDecimal::add);
      }
    }
    for (GoodsReturn ret : returnRepository.findByPoNo(tenantId, poNo)) {
      amount = amount.subtract(nullSafe(ret.getAmount()));
      qtyByLine.merge(ret.getPoLineNo(), nullSafe(ret.getQty()).negate(), BigDecimal::add);
    }
    return new Received(amount, qtyByLine);
  }

  private static BigDecimal nullSafe(BigDecimal v) {
    return v == null ? BigDecimal.ZERO : v;
  }

  /** 已收货金额 + 按 PO 行号的已收货数量。 */
  public record Received(BigDecimal amount, Map<Integer, BigDecimal> qtyByPoLine) {
    public BigDecimal qtyOf(Integer poLineNo) {
      return qtyByPoLine.getOrDefault(poLineNo, BigDecimal.ZERO);
    }
  }
}
