package com.bone.procurement.qualification.domain.repository;

import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.qualification.domain.model.qualification.CertStatus;
import com.bone.procurement.qualification.domain.model.qualification.SupplierCategoryCert;
import java.util.Date;
import java.util.List;
import java.util.Optional;

/** 供应商跨品类供货认证仓储。 */
public interface SupplierCategoryCertRepository extends Repository<SupplierCategoryCert, Long> {

  default Optional<SupplierCategoryCert> findBySupplierCategory(
      Long tenantId, String supplierId, String categoryId) {
    return findByCriteria(
            Criteria.<SupplierCategoryCert>create()
                .entityClass(SupplierCategoryCert.class)
                .eq("tenantId", tenantId)
                .eq("supplierId", supplierId)
                .eq("categoryId", categoryId))
        .stream()
        .findFirst();
  }

  default List<SupplierCategoryCert> findBySupplier(Long tenantId, String supplierId) {
    return findByCriteria(
        Criteria.<SupplierCategoryCert>create()
            .entityClass(SupplierCategoryCert.class)
            .eq("tenantId", tenantId)
            .eq("supplierId", supplierId));
  }

  /** 30 天内到期且非 EXPIRED 的品类认证。 */
  default List<SupplierCategoryCert> findExpiring(Long tenantId) {
    Date limit = new Date(System.currentTimeMillis() + 30L * 86400000L);
    return findByCriteria(
        Criteria.<SupplierCategoryCert>create()
            .entityClass(SupplierCategoryCert.class)
            .eq("tenantId", tenantId)
            .isNotNull("expiresAt")
            .lt("expiresAt", limit)
            .ne("status", CertStatus.EXPIRED.name()));
  }
}
