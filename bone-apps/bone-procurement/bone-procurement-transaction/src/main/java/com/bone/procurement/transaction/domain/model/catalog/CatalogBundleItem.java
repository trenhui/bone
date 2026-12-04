package com.bone.procurement.transaction.domain.model.catalog;

import com.bone.core.annotation.Id;
import com.bone.core.annotation.Version;
import com.bone.core.domain.entity.AbstractEntity;
import com.bone.core.domain.id.GeneratedValue;
import com.bone.core.domain.id.GenerationStrategy;
import com.bone.metadata.sdk.domain.annotation.Column;
import com.bone.metadata.sdk.domain.annotation.Table;
import java.math.BigDecimal;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** 场景套餐组成行：引用目录项并声明每套所需数量。 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_catalog_bundle_item")
public class CatalogBundleItem extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "bundle_id")
  private String bundleId;

  @Column(name = "catalog_id")
  private String catalogId;

  @Column(name = "item_id")
  private String itemId;

  /** 每套套餐包含的数量；下单数量乘以此值展开。 */
  @Column(name = "quantity")
  private BigDecimal quantity;

  @Version
  @Column(name = "version")
  private Integer version;
}
