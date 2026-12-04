package com.bone.procurement.transaction.domain.repository;

import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.transaction.domain.model.po.PoAmendment;
import java.util.List;

/** 采购订单改单留痕仓储（只写不删，改单记录不可变）。 */
public interface PoAmendmentRepository extends Repository<PoAmendment, Long> {

  /** 按 PO 列出全部改单留痕，按 amendment_no 升序。 */
  default List<PoAmendment> findByPoId(Long tenantId, Long poId) {
    return findByCriteria(
        Criteria.<PoAmendment>create()
            .entityClass(PoAmendment.class)
            .eq("tenantId", tenantId)
            .eq("poId", poId)
            .orderByAsc("amendmentNo"));
  }

  /** 同一 PO 已有改单次数（amendment_no 取此值 + 1）。 */
  default long countByPoId(Long tenantId, Long poId) {
    return findByPoId(tenantId, poId).size();
  }
}
