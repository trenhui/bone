package com.bone.procurement.contract.domain.repository;

import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.contract.domain.model.execution.ContractPriceItem;
import java.util.List;

/** 合同价格清单仓储（合同聚合内实体）。 */
public interface ContractPriceItemRepository extends Repository<ContractPriceItem, Long> {

  default List<ContractPriceItem> findByContractId(Long tenantId, Long contractId) {
    return findByCriteria(
        Criteria.<ContractPriceItem>create()
            .entityClass(ContractPriceItem.class)
            .eq("tenantId", tenantId)
            .eq("contractId", contractId));
  }

  default List<ContractPriceItem> findByContractIdAndItemId(
      Long tenantId, Long contractId, String itemId) {
    return findByCriteria(
        Criteria.<ContractPriceItem>create()
            .entityClass(ContractPriceItem.class)
            .eq("tenantId", tenantId)
            .eq("contractId", contractId)
            .eq("itemId", itemId));
  }
}
