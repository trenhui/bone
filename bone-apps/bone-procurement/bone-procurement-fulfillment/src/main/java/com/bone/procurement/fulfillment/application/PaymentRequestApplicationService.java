package com.bone.procurement.fulfillment.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.core.model.PageResult;
import com.bone.procurement.fulfillment.domain.FulfillmentErrors;
import com.bone.procurement.fulfillment.domain.model.payment.PaymentRequest;
import com.bone.procurement.fulfillment.domain.repository.PaymentRequestRepository;
import java.math.BigDecimal;
import java.util.Date;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 付款请求：Finance 匹配通过后由采购域发起，采购域只发请求、不裁决付款。
 *
 * <p>幂等：同一 (tenant, invoiceNo) 只生成一条请求；重复的 InvoiceMatched 事件不重复建单。
 */
@Service
@NoDomainEvent
public class PaymentRequestApplicationService {

  private final PaymentRequestRepository repository;

  public PaymentRequestApplicationService(PaymentRequestRepository repository) {
    this.repository = repository;
  }

  /** 发票匹配通过后的付款请求（幂等）。 */
  @Transactional
  public PaymentRequest createOnMatch(
      Long tenantId, String invoiceNo, String poNo, BigDecimal amount, String currency) {
    Optional<PaymentRequest> existing = repository.findByInvoice(tenantId, invoiceNo);
    if (existing.isPresent()) {
      return existing.get();
    }
    String requestNo = "PAY-" + invoiceNo;
    if (requestNo.length() > 64) {
      requestNo = requestNo.substring(0, 64);
    }
    PaymentRequest request = new PaymentRequest();
    request.setTenantId(tenantId);
    request.setRequestNo(requestNo);
    request.setInvoiceNo(invoiceNo);
    request.setPoNo(poNo);
    request.setAmount(amount);
    request.setCurrency(currency == null ? "CNY" : currency);
    request.setStatus("REQUESTED");
    request.setRequestedAt(new Date());
    request.setVersion(0);
    Date now = new Date();
    request.setCreatedAt(now);
    request.setUpdatedAt(now);
    Long id = repository.save(request);
    request.setId(id);
    return request;
  }

  /** 付款结果回写（内部可信入口；生产应由 Finance 验签事件驱动）。 */
  @Transactional
  public PaymentRequest markPaid(Long tenantId, String requestNo, String financeEventId) {
    PaymentRequest request =
        repository
            .findByNo(tenantId, requestNo)
            .orElseThrow(() -> FulfillmentErrors.of("PAYMENT_REQUEST_NOT_FOUND", requestNo));
    if ("PAID".equals(request.getStatus())) {
      return request;
    }
    request.setStatus("PAID");
    request.setPaidAt(new Date());
    request.setFinanceEventId(financeEventId);
    request.setUpdatedAt(new Date());
    repository.save(request);
    return request;
  }

  @Transactional(readOnly = true)
  public PageResult<PaymentRequest> list(Long tenantId, String status, int page, int size) {
    int safePage = Math.max(page, 1);
    int safeSize = Math.min(Math.max(size, 1), 200);
    return repository.findPage(tenantId, status, safePage, safeSize);
  }

  public Optional<PaymentRequest> findByNo(Long tenantId, String requestNo) {
    return repository.findByNo(tenantId, requestNo);
  }

  public java.util.List<PaymentRequest> listByPo(Long tenantId, String poNo) {
    return repository.findByPoNo(tenantId, poNo);
  }
}
