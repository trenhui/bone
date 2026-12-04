package com.bone.procurement.transaction.domain.repository;

import com.bone.core.model.PageResult;
import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.transaction.domain.model.catalog.CatalogItem;
import java.util.Date;
import java.util.Optional;

/** 目录项仓储：只提供聚合读取与分页投影，写侧统一走 save。 */
public interface CatalogItemRepository extends Repository<CatalogItem, Long> {

  default Optional<CatalogItem> findByCatalogAndItem(
      Long tenantId, String catalogId, String itemId) {
    return findByCriteria(
            Criteria.<CatalogItem>create()
                .entityClass(CatalogItem.class)
                .eq("tenantId", tenantId)
                .eq("catalogId", catalogId)
                .eq("itemId", itemId))
        .stream()
        .findFirst();
  }

  default Optional<CatalogItem> findByIdAndTenant(Long tenantId, Long id) {
    return findByCriteria(
            Criteria.<CatalogItem>create()
                .entityClass(CatalogItem.class)
                .eq("tenantId", tenantId)
                .eq("id", id))
        .stream()
        .findFirst();
  }

  /** 可购清单：仅启用且当前时间落在有效期内（effective_to 为空视为长期有效）。 */
  default PageResult<CatalogItem> findPageAvailable(
      Long tenantId,
      String catalogId,
      String categoryId,
      String keyword,
      Date now,
      int page,
      int size) {
    Criteria<CatalogItem> criteria =
        Criteria.<CatalogItem>create()
            .entityClass(CatalogItem.class)
            .eq("tenantId", tenantId)
            .eq("active", Boolean.TRUE)
            .eq(catalogId != null && !catalogId.isBlank(), CatalogItem::getCatalogId, catalogId)
            .eq(categoryId != null && !categoryId.isBlank(), CatalogItem::getCategoryId, categoryId)
            .like(keyword != null && !keyword.isBlank(), CatalogItem::getItemName, keyword)
            .lte("effectiveFrom", now)
            .or(or -> or.isNull("effectiveTo").gte("effectiveTo", now))
            .orderByAsc(CatalogItem::getItemName)
            .page(page, size);
    return pageByCriteria(criteria);
  }
}
