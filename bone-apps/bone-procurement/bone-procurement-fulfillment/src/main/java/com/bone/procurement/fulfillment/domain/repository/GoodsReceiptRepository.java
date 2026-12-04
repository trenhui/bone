package com.bone.procurement.fulfillment.domain.repository;

import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReceipt;
import java.util.List;
import java.util.Optional;

/** 收货单仓储。 */
public interface GoodsReceiptRepository extends Repository<GoodsReceipt, Long> {

  default Optional<GoodsReceipt> findByNo(Long tenantId, String receiptNo) {
    List<GoodsReceipt> list =
        findByCriteria(
            Criteria.<GoodsReceipt>create()
                .entityClass(GoodsReceipt.class)
                .eq("tenantId", tenantId)
                .eq("receiptNo", receiptNo));
    return list.stream().findFirst();
  }

  default List<GoodsReceipt> findByPoNo(Long tenantId, String poNo) {
    return findByCriteria(
        Criteria.<GoodsReceipt>create()
            .entityClass(GoodsReceipt.class)
            .eq("tenantId", tenantId)
            .eq("poNo", poNo));
  }
}
