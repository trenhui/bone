package com.bone.procurement.transaction.domain.model.catalog;

import com.bone.core.annotation.Id;
import com.bone.core.annotation.Version;
import com.bone.core.domain.entity.AbstractEntity;
import com.bone.core.domain.id.GeneratedValue;
import com.bone.core.domain.id.GenerationStrategy;
import com.bone.metadata.sdk.domain.annotation.Column;
import com.bone.metadata.sdk.domain.annotation.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * 场景套餐（bundle）：把一组目录项打包成一次可下单的场景。
 *
 * <p>套餐本身不持有价格，下单时逐项取目录价按数量展开为请购行，避免套餐价与目录价两套真源。
 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_catalog_bundle")
public class CatalogBundle extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "bundle_id")
  private String bundleId;

  @Column(name = "bundle_name")
  private String bundleName;

  @Column(name = "category_id")
  private String categoryId;

  @Column(name = "effective_from")
  private java.util.Date effectiveFrom;

  @Column(name = "effective_to")
  private java.util.Date effectiveTo;

  @Column(name = "active")
  private Boolean active;

  @Version
  @Column(name = "version")
  private Integer version;

  /** 可用性：启用且给定时间落在有效期内（effective_to 为空视为长期有效）。 */
  public boolean availableAt(java.util.Date now) {
    return Boolean.TRUE.equals(active)
        && effectiveFrom != null
        && !now.before(effectiveFrom)
        && (effectiveTo == null || !now.after(effectiveTo));
  }
}
