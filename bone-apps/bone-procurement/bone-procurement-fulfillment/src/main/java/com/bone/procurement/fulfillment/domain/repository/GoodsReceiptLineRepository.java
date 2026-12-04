package com.bone.procurement.fulfillment.domain.repository;

import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReceiptLine;
import java.util.List;

/** 收货行仓储。 */
public interface GoodsReceiptLineRepository extends Repository<GoodsReceiptLine, Long> {

  default List<GoodsReceiptLine> findByReceiptId(Long tenantId, Long receiptId) {
    return findByCriteria(
        Criteria.<GoodsReceiptLine>create()
            .entityClass(GoodsReceiptLine.class)
            .eq("tenantId", tenantId)
            .eq("receiptId", receiptId));
  }
}
