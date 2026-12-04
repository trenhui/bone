package com.bone.procurement.fulfillment.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.procurement.fulfillment.domain.model.payment.PaymentRequest;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort.PaymentRecordedEvent;
import java.util.Optional;
import org.springframework.stereotype.Service;

/**
 * Finance 付款完成事件 INBOUND 验签入口。
 *
 * <p>只有验签通过、且存在对应付款请求、金额/币种一致时才回写 PAID；任一不满足一律空操作， 绝不凭请求体自报把付款置为已完成。
 */
@Service
@NoDomainEvent
public class PaymentInboundService {

  private final FinanceAclPort financeAcl;
  private final PaymentRequestApplicationService paymentRequestService;

  public PaymentInboundService(
      FinanceAclPort financeAcl, PaymentRequestApplicationService paymentRequestService) {
    this.financeAcl = financeAcl;
    this.paymentRequestService = paymentRequestService;
  }

  /** 验签并回写；返回 null 表示事件被丢弃（fail-closed，Web 层不回显业务数据）。 */
  public PaymentRequest apply(String rawBody, String signature, String expectedTenant) {
    if (expectedTenant == null || expectedTenant.isBlank()) {
      return null;
    }
    Optional<PaymentRecordedEvent> decoded =
        financeAcl.verifyAndDecodePayment(rawBody, signature, expectedTenant);
    if (decoded.isEmpty()) {
      return null;
    }
    PaymentRecordedEvent event = decoded.get();
    Long tenantId = Long.valueOf(expectedTenant);
    Optional<PaymentRequest> existing = paymentRequestService.findByNo(tenantId, event.requestNo());
    if (existing.isEmpty()) {
      return null;
    }
    PaymentRequest request = existing.get();
    if (event.amount() != null
        && request.getAmount() != null
        && event.amount().compareTo(request.getAmount()) != 0) {
      return null;
    }
    if (event.currency() != null
        && request.getCurrency() != null
        && !event.currency().equalsIgnoreCase(request.getCurrency())) {
      return null;
    }
    return paymentRequestService.markPaid(tenantId, event.requestNo(), event.eventId());
  }
}
