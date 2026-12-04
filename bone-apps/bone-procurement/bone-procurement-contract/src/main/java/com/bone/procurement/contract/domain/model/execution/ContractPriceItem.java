package com.bone.procurement.contract.domain.model.execution;

import com.bone.core.annotation.Id;
import com.bone.core.annotation.Version;
import com.bone.core.domain.entity.AbstractEntity;
import com.bone.core.domain.id.GeneratedValue;
import com.bone.core.domain.id.GenerationStrategy;
import com.bone.metadata.sdk.domain.annotation.Column;
import com.bone.metadata.sdk.domain.annotation.Table;
import java.math.BigDecimal;
import java.util.Date;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** 合同价格清单条目：合同履行的唯一价格来源（含价格有效期与最小起订量）。 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_contract_price_item")
public class ContractPriceItem extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "contract_id")
  private Long contractId;

  @Column(name = "item_id")
  private String itemId;

  @Column(name = "item_name")
  private String itemName;

  @Column(name = "unit")
  private String unit;

  @Column(name = "unit_price")
  private BigDecimal unitPrice;

  @Column(name = "tax_rate")
  private BigDecimal taxRate;

  @Column(name = "currency")
  private String currency;

  @Column(name = "valid_from")
  private Date validFrom;

  @Column(name = "valid_to")
  private Date validTo;

  @Column(name = "min_qty")
  private BigDecimal minQty;

  @Version
  @Column(name = "version")
  private Integer version;
}
