package com.bone.procurement.fulfillment.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.procurement.fulfillment.domain.model.invoice.InvoiceSubmission;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort.FinanceMatchEvent;
import java.util.Optional;
import org.springframework.stereotype.Service;

/**
 * Finance INBOUND 验签入口：把原始报文 + 签名 + 期望租户交给 ACL 验签，成功后委托回写应用服务。
 *
 * <p>验签失败一律空操作（不回写、不放行、不生成例外）。租户来自调用方传入的权威值，绝不采信请求体自报字段。
 */
@Service
@NoDomainEvent
public class FinanceMatchInboundService {

  private final FinanceAclPort financeAcl;
  private final InvoiceSubmissionApplicationService invoiceService;
  private final PaymentRequestApplicationService paymentRequestService;

  public FinanceMatchInboundService(
      FinanceAclPort financeAcl,
      InvoiceSubmissionApplicationService invoiceService,
      PaymentRequestApplicationService paymentRequestService) {
    this.financeAcl = financeAcl;
    this.invoiceService = invoiceService;
    this.paymentRequestService = paymentRequestService;
  }

  /** 验签并回写；返回 null 表示事件被丢弃（fail-closed，Web 层不回显业务数据）。 */
  public InvoiceSubmission apply(String rawBody, String signature, String expectedTenant) {
    if (expectedTenant == null || expectedTenant.isBlank()) {
      return null;
    }
    Optional<FinanceMatchEvent> decoded =
        financeAcl.verifyAndDecode(rawBody, signature, expectedTenant);
    if (decoded.isEmpty()) {
      return null;
    }
    FinanceMatchEvent event = decoded.get();
    InvoiceSubmission invoice =
        invoiceService.receiveFinanceMatch(Long.valueOf(expectedTenant), event);
    // 匹配通过才发起付款请求；例外/复核不生成（采购域不裁决付款，只发请求）。
    if (invoice != null && "MATCHED".equals(invoice.getStatus())) {
      paymentRequestService.createOnMatch(
          invoice.getTenantId(),
          invoice.getInvoiceNo(),
          invoice.getPoNo(),
          invoice.getAmount(),
          invoice.getCurrency());
    }
    return invoice;
  }
}
