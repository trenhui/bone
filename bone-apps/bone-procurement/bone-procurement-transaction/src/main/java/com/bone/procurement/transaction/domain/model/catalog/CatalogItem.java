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

/**
 * 目录化自助采购项：协议价目录中的可采物料。
 *
 * <p>目录价是服务端计价的唯一来源，下单接口不接收客户端价格。同一租户同一目录内物料唯一， 停用不物理删除，历史请购仍可追溯当时目录价。
 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_catalog_item")
public class CatalogItem extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "catalog_id")
  private String catalogId;

  @Column(name = "item_id")
  private String itemId;

  @Column(name = "item_name")
  private String itemName;

  @Column(name = "unit")
  private String unit;

  /** 目录价（未税净价），自助请购时由服务端写入请购行。 */
  @Column(name = "unit_price")
  private BigDecimal unitPrice;

  @Column(name = "currency")
  private String currency;

  /** 协议供应商 partyId；框架协议目录价须能追溯到供应商。 */
  @Column(name = "vendor_party_id")
  private String vendorPartyId;

  /** 框架合同号；单项目合同目录可为空。 */
  @Column(name = "contract_no")
  private String contractNo;

  @Column(name = "category_id")
  private String categoryId;

  @Column(name = "effective_from")
  private java.util.Date effectiveFrom;

  @Column(name = "effective_to")
  private java.util.Date effectiveTo;

  /** 是否启用：停用后不再出现在可购清单，但历史单据不受影响。 */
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
