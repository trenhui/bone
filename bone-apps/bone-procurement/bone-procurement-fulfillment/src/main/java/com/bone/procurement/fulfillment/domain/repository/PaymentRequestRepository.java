package com.bone.procurement.fulfillment.domain.repository;

import com.bone.core.model.PageResult;
import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.fulfillment.domain.model.payment.PaymentRequest;
import java.util.List;
import java.util.Optional;

/** 付款请求仓储。 */
public interface PaymentRequestRepository extends Repository<PaymentRequest, Long> {

  default Optional<PaymentRequest> findByNo(Long tenantId, String requestNo) {
    List<PaymentRequest> list =
        findByCriteria(
            Criteria.<PaymentRequest>create()
                .entityClass(PaymentRequest.class)
                .eq("tenantId", tenantId)
                .eq("requestNo", requestNo));
    return list.stream().findFirst();
  }

  default Optional<PaymentRequest> findByInvoice(Long tenantId, String invoiceNo) {
    List<PaymentRequest> list =
        findByCriteria(
            Criteria.<PaymentRequest>create()
                .entityClass(PaymentRequest.class)
                .eq("tenantId", tenantId)
                .eq("invoiceNo", invoiceNo));
    return list.stream().findFirst();
  }

  default List<PaymentRequest> findByPoNo(Long tenantId, String poNo) {
    return findByCriteria(
        Criteria.<PaymentRequest>create()
            .entityClass(PaymentRequest.class)
            .eq("tenantId", tenantId)
            .eq("poNo", poNo));
  }

  default PageResult<PaymentRequest> findPage(Long tenantId, String status, int page, int size) {
    Criteria<PaymentRequest> criteria =
        Criteria.<PaymentRequest>create()
            .entityClass(PaymentRequest.class)
            .eq("tenantId", tenantId)
            .eq(status != null && !status.isBlank(), PaymentRequest::getStatus, status)
            .orderByDesc("createdAt")
            .page(page, size);
    return pageByCriteria(criteria);
  }
}
