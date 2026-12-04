package com.bone.procurement.fulfillment.domain.repository;

import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.fulfillment.domain.model.receipt.GoodsReturn;
import java.util.List;
import java.util.Optional;

/** 退接收仓储。 */
public interface GoodsReturnRepository extends Repository<GoodsReturn, Long> {

  default Optional<GoodsReturn> findByNo(Long tenantId, String returnNo) {
    List<GoodsReturn> list =
        findByCriteria(
            Criteria.<GoodsReturn>create()
                .entityClass(GoodsReturn.class)
                .eq("tenantId", tenantId)
                .eq("returnNo", returnNo));
    return list.stream().findFirst();
  }

  default List<GoodsReturn> findByPoNo(Long tenantId, String poNo) {
    return findByCriteria(
        Criteria.<GoodsReturn>create()
            .entityClass(GoodsReturn.class)
            .eq("tenantId", tenantId)
            .eq("poNo", poNo));
  }
}
