package com.bone.procurement.transaction.domain.repository;

import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.transaction.domain.model.catalog.CatalogBundleItem;
import java.util.List;

/** 场景套餐组成仓储。 */
public interface CatalogBundleItemRepository extends Repository<CatalogBundleItem, Long> {

  default List<CatalogBundleItem> findByBundleId(Long tenantId, String bundleId) {
    return findByCriteria(
        Criteria.<CatalogBundleItem>create()
            .entityClass(CatalogBundleItem.class)
            .eq("tenantId", tenantId)
            .eq("bundleId", bundleId)
            .orderByAsc(CatalogBundleItem::getItemId));
  }
}
