package com.bone.procurement.transaction.domain.repository;

import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionLine;
import java.util.List;

/** 请购行仓储（与请购主表同属聚合）。 */
public interface RequisitionLineRepository extends Repository<RequisitionLine, Long> {

  default List<RequisitionLine> findByRequisitionId(Long tenantId, Long requisitionId) {
    return findByCriteria(
        Criteria.<RequisitionLine>create()
            .entityClass(RequisitionLine.class)
            .eq("tenantId", tenantId)
            .eq("requisitionId", requisitionId)
            .orderByAsc("lineNo"));
  }
}
