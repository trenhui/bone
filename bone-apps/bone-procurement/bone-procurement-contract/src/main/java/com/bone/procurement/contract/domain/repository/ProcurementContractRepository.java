package com.bone.procurement.contract.domain.repository;

import com.bone.core.model.PageResult;
import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.contract.domain.model.execution.ProcurementContract;
import java.util.List;
import java.util.Optional;

/** 合同履行仓储。 */
public interface ProcurementContractRepository extends Repository<ProcurementContract, Long> {

  default Optional<ProcurementContract> findByNo(Long tenantId, String contractNo) {
    List<ProcurementContract> list =
        findByCriteria(
            Criteria.<ProcurementContract>create()
                .entityClass(ProcurementContract.class)
                .eq("tenantId", tenantId)
                .eq("contractNo", contractNo));
    return list.stream().findFirst();
  }

  default boolean hasNo(Long tenantId, String contractNo) {
    return findByNo(tenantId, contractNo).isPresent();
  }

  default PageResult<ProcurementContract> findPage(
      Long tenantId, String status, int page, int size) {
    Criteria<ProcurementContract> criteria =
        Criteria.<ProcurementContract>create()
            .entityClass(ProcurementContract.class)
            .eq("tenantId", tenantId)
            .eq(status != null && !status.isBlank(), ProcurementContract::getStatus, status)
            .orderByDesc("createdAt")
            .page(page, size);
    return pageByCriteria(criteria);
  }
}
