package com.bone.procurement.fulfillment.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.procurement.fulfillment.application.command.GoodsReturnCommand;
import com.bone.procurement.fulfillment.domain.FulfillmentErrorCodes;
import com.bone.procurement.fulfillment.domain.FulfillmentErrors;
import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReceipt;
import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReturn;
import com.bone.procurement.fulfillment.domain.port.PoQueryPort;
import com.bone.procurement.fulfillment.domain.port.PoReceiptPort;
import com.bone.procurement.fulfillment.domain.repository.GoodsReceiptRepository;
import com.bone.procurement.fulfillment.domain.repository.GoodsReturnRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Date;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 退接收：由收货人发起，冲减累计收货并回写 PO 状态。 */
@Service
@NoDomainEvent
public class GoodsReturnApplicationService {

  private final GoodsReturnRepository returnRepository;
  private final GoodsReceiptRepository receiptRepository;
  private final PoQueryPort poQuery;
  private final PoReceiptPort poReceipt;
  private final ReceivedAmountCalculator calculator;

  public GoodsReturnApplicationService(
      GoodsReturnRepository returnRepository,
      GoodsReceiptRepository receiptRepository,
      PoQueryPort poQuery,
      PoReceiptPort poReceipt,
      ReceivedAmountCalculator calculator) {
    this.returnRepository = returnRepository;
    this.receiptRepository = receiptRepository;
    this.poQuery = poQuery;
    this.poReceipt = poReceipt;
    this.calculator = calculator;
  }

  @Transactional
  public GoodsReturn create(GoodsReturnCommand cmd) {
    Optional<GoodsReturn> existing = returnRepository.findByNo(cmd.tenantId(), cmd.returnNo());
    if (existing.isPresent()) {
      return existing.get();
    }
    GoodsReceipt receipt =
        receiptRepository
            .findByNo(cmd.tenantId(), cmd.receiptNo())
            .orElseThrow(() -> FulfillmentErrors.of("RECEIPT_NOT_FOUND", cmd.receiptNo()));
    if (!receipt.getPoNo().equals(cmd.poNo())) {
      throw FulfillmentErrors.of("RECEIPT_PO_MISMATCH", "收货单与 PO 不匹配");
    }
    PoQueryPort.PoSnapshot po =
        poQuery
            .findByNo(cmd.tenantId(), cmd.poNo())
            .orElseThrow(() -> FulfillmentErrors.of("PO_NOT_FOUND", cmd.poNo()));
    PoQueryPort.PoSnapshot.Line poLine =
        po.lines().stream()
            .filter(x -> x.lineNo().equals(cmd.poLineNo()))
            .findFirst()
            .orElseThrow(
                () -> FulfillmentErrors.of("PO_LINE_NOT_FOUND", "PO 行不存在：" + cmd.poLineNo()));

    ReceivedAmountCalculator.Received already = calculator.calculate(cmd.tenantId(), cmd.poNo());
    BigDecimal available = already.qtyOf(cmd.poLineNo());
    if (cmd.qty().signum() <= 0 || cmd.qty().compareTo(available) > 0) {
      throw FulfillmentErrors.of(
          FulfillmentErrorCodes.GR_OVER_RECEIPT, "退货数量=" + cmd.qty() + ", 当前可退=" + available);
    }
    BigDecimal amount = grossAmount(poLine, cmd.qty());

    GoodsReturn ret = new GoodsReturn();
    ret.setTenantId(cmd.tenantId());
    ret.setReturnNo(cmd.returnNo());
    ret.setPoNo(cmd.poNo());
    ret.setReceiptNo(cmd.receiptNo());
    ret.setPoLineNo(cmd.poLineNo());
    ret.setItemId(cmd.itemId());
    ret.setQty(cmd.qty());
    ret.setAmount(amount);
    ret.setReason(cmd.reason());
    ret.setReturnedBy(cmd.returnedBy());
    ret.setReturnedAt(new Date());
    ret.setStatus("CONFIRMED");
    ret.setVersion(0);
    Date now = new Date();
    ret.setCreatedAt(now);
    ret.setUpdatedAt(now);
    Long id = returnRepository.save(ret);
    ret.setId(id);

    BigDecimal cumulative = already.amount().subtract(amount);
    if (cumulative.signum() < 0) {
      cumulative = BigDecimal.ZERO;
    }
    poReceipt.applyReceipt(cmd.tenantId(), cmd.poNo(), cumulative, false);
    return ret;
  }

  private BigDecimal grossAmount(PoQueryPort.PoSnapshot.Line poLine, BigDecimal qty) {
    BigDecimal poQty = poLine.qty();
    if (poQty != null && poQty.signum() > 0 && poLine.lineAmount() != null) {
      return poLine.lineAmount().multiply(qty).divide(poQty, 4, RoundingMode.HALF_UP);
    }
    BigDecimal price = poLine.netPrice() == null ? BigDecimal.ZERO : poLine.netPrice();
    return price.multiply(qty).setScale(4, RoundingMode.HALF_UP);
  }
}
