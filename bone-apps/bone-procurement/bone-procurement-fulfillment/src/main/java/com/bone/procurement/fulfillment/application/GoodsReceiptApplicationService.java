package com.bone.procurement.fulfillment.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.procurement.fulfillment.application.command.GoodsReceiptCommand;
import com.bone.procurement.fulfillment.domain.FulfillmentErrorCodes;
import com.bone.procurement.fulfillment.domain.FulfillmentErrors;
import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReceipt;
import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReceiptLine;
import com.bone.procurement.fulfillment.domain.port.PoQueryPort;
import com.bone.procurement.fulfillment.domain.port.PoReceiptPort;
import com.bone.procurement.fulfillment.domain.repository.GoodsReceiptLineRepository;
import com.bone.procurement.fulfillment.domain.repository.GoodsReceiptRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 收货确认：PO 行数量校验 + 幂等（receiptNo）+ PO 状态推进。
 *
 * <p>收货是采购侧对「供应商交付」的确认，不替代财务的发票匹配，也不做付款裁决。
 */
@Service
@NoDomainEvent
public class GoodsReceiptApplicationService {

  private final GoodsReceiptRepository receiptRepository;
  private final GoodsReceiptLineRepository lineRepository;
  private final PoQueryPort poQuery;
  private final PoReceiptPort poReceipt;
  private final ReceivedAmountCalculator calculator;

  public GoodsReceiptApplicationService(
      GoodsReceiptRepository receiptRepository,
      GoodsReceiptLineRepository lineRepository,
      PoQueryPort poQuery,
      PoReceiptPort poReceipt,
      ReceivedAmountCalculator calculator) {
    this.receiptRepository = receiptRepository;
    this.lineRepository = lineRepository;
    this.poQuery = poQuery;
    this.poReceipt = poReceipt;
    this.calculator = calculator;
  }

  @Transactional
  public GoodsReceipt confirm(GoodsReceiptCommand cmd) {
    Optional<GoodsReceipt> existing = receiptRepository.findByNo(cmd.tenantId(), cmd.receiptNo());
    if (existing.isPresent()) {
      if (!existing.get().getPoNo().equals(cmd.poNo())) {
        throw FulfillmentErrors.of("RECEIPT_NO_CONFLICT", cmd.receiptNo());
      }
      return existing.get();
    }

    PoQueryPort.PoSnapshot po =
        poQuery
            .findByNo(cmd.tenantId(), cmd.poNo())
            .orElseThrow(() -> FulfillmentErrors.of("PO_NOT_FOUND", cmd.poNo()));
    if (!po.isReceivable()) {
      throw FulfillmentErrors.of(
          FulfillmentErrorCodes.INVALID_TRANSITION, "PO 当前状态不可收货：" + po.status());
    }

    ReceivedAmountCalculator.Received already = calculator.calculate(cmd.tenantId(), cmd.poNo());
    GoodsReceipt receipt = new GoodsReceipt();
    receipt.setTenantId(cmd.tenantId());
    receipt.setReceiptNo(cmd.receiptNo());
    receipt.setPoNo(cmd.poNo());
    receipt.setReceivedBy(cmd.receivedBy());
    receipt.setReceiptDate(parseDate(cmd.receiptDate()));
    receipt.setCurrency("CNY");
    receipt.setStatus("CONFIRMED");
    // total_amount 非空：首插先置 0，行金额汇总后再回写，避免 NULL 违反完整性约束。
    receipt.setTotalAmount(BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP));
    receipt.setVersion(0);
    Date now = new Date();
    receipt.setCreatedAt(now);
    receipt.setUpdatedAt(now);
    Long receiptId = receiptRepository.save(receipt);
    receipt.setId(receiptId);

    int lineNo = 1;
    BigDecimal receiptTotal = BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
    for (GoodsReceiptCommand.Line l : cmd.lines()) {
      PoQueryPort.PoSnapshot.Line poLine =
          po.lines().stream().filter(x -> x.lineNo().equals(l.poLineNo())).findFirst().orElse(null);
      if (poLine == null) {
        throw FulfillmentErrors.of("PO_LINE_NOT_FOUND", "PO 行不存在：" + l.poLineNo());
      }
      if (l.qty() == null || l.qty().signum() <= 0) {
        throw FulfillmentErrors.of("RECEIPT_QTY_INVALID", "收货数量必须大于 0");
      }
      BigDecimal poQty = poLine.qty() == null ? BigDecimal.ZERO : poLine.qty();
      BigDecimal receivedQty = already.qtyOf(l.poLineNo()).add(l.qty());
      if (receivedQty.compareTo(poQty) > 0) {
        throw FulfillmentErrors.of(
            FulfillmentErrorCodes.GR_OVER_RECEIPT,
            "行 " + l.poLineNo() + " 累计收货 " + receivedQty + " 超过订单数量 " + poQty);
      }
      BigDecimal amount = grossAmount(poLine, l.qty());

      GoodsReceiptLine line = new GoodsReceiptLine();
      line.setTenantId(cmd.tenantId());
      line.setReceiptId(receiptId);
      line.setLineNo(lineNo++);
      line.setPoLineNo(l.poLineNo());
      line.setItemId(l.itemId());
      line.setQty(l.qty());
      line.setAmount(amount);
      line.setVersion(0);
      line.setCreatedAt(now);
      line.setUpdatedAt(now);
      lineRepository.save(line);

      receiptTotal = receiptTotal.add(amount);
    }
    receipt.setTotalAmount(receiptTotal);
    receiptRepository.save(receipt);

    BigDecimal cumulative = already.amount().add(receiptTotal);
    boolean fully = cumulative.compareTo(po.openAmount()) >= 0;
    poReceipt.applyReceipt(cmd.tenantId(), cmd.poNo(), cumulative, fully);
    return receipt;
  }

  /** 含税金额：优先按 PO 行金额/数量折算，避免与本模块的税额口径漂移。 */
  private BigDecimal grossAmount(PoQueryPort.PoSnapshot.Line poLine, BigDecimal qty) {
    BigDecimal poQty = poLine.qty();
    if (poQty != null && poQty.signum() > 0 && poLine.lineAmount() != null) {
      return poLine.lineAmount().multiply(qty).divide(poQty, 4, RoundingMode.HALF_UP);
    }
    BigDecimal price = poLine.netPrice() == null ? BigDecimal.ZERO : poLine.netPrice();
    return price.multiply(qty).setScale(4, RoundingMode.HALF_UP);
  }

  private Date parseDate(String s) {
    if (s == null || s.isBlank()) return new Date();
    try {
      return Date.from(LocalDate.parse(s).atStartOfDay(ZoneOffset.UTC).toInstant());
    } catch (RuntimeException e) {
      throw FulfillmentErrors.of("RECEIPT_DATE_INVALID", s);
    }
  }
}
