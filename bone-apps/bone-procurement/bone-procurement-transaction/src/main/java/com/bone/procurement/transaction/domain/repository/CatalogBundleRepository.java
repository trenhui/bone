package com.bone.procurement.transaction.domain.repository;

import com.bone.core.model.PageResult;
import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.transaction.domain.model.catalog.CatalogBundle;
import java.util.Date;
import java.util.Optional;

/** 场景套餐仓储。 */
public interface CatalogBundleRepository extends Repository<CatalogBundle, Long> {

  default Optional<CatalogBundle> findByBundleId(Long tenantId, String bundleId) {
    return findByCriteria(
            Criteria.<CatalogBundle>create()
                .entityClass(CatalogBundle.class)
                .eq("tenantId", tenantId)
                .eq("bundleId", bundleId))
        .stream()
        .findFirst();
  }

  /** 可购套餐：仅启用且当前时间在有效期内（effective_to 为空视为长期有效）。 */
  default PageResult<CatalogBundle> findPageAvailable(
      Long tenantId, String categoryId, String keyword, Date now, int page, int size) {
    Criteria<CatalogBundle> criteria =
        Criteria.<CatalogBundle>create()
            .entityClass(CatalogBundle.class)
            .eq("tenantId", tenantId)
            .eq("active", Boolean.TRUE)
            .eq(
                categoryId != null && !categoryId.isBlank(),
                CatalogBundle::getCategoryId,
                categoryId)
            .like(keyword != null && !keyword.isBlank(), CatalogBundle::getBundleName, keyword)
            .lte("effectiveFrom", now)
            .or(or -> or.isNull("effectiveTo").gte("effectiveTo", now))
            .orderByAsc(CatalogBundle::getBundleName)
            .page(page, size);
    return pageByCriteria(criteria);
  }
}
