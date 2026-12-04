package com.bone.procurement.transaction.domain.model.requisition;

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

/** 请购行：PR 金额的唯一来源，行金额逐行舍入后汇总为 PR 总额。 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_requisition_line")
public class RequisitionLine extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "requisition_id")
  private Long requisitionId;

  @Column(name = "line_no")
  private Integer lineNo;

  @Column(name = "item_id")
  private String itemId;

  @Column(name = "item_name")
  private String itemName;

  /** 采购品类：用于品类归集、寻源分组与跨品类认证校验（可空）。 */
  @Column(name = "category_id")
  private String categoryId;

  /** 行级供应商：目录来源行由服务端写入，用于审批后自动下单的单一供应商判定。 */
  @Column(name = "vendor_party_id")
  private String vendorPartyId;

  @Column(name = "quantity")
  private BigDecimal quantity;

  /** 已转单数量：部分转单累加，剩余 = quantity - convertedQty。 */
  @Column(name = "converted_qty")
  private BigDecimal convertedQty;

  @Column(name = "unit")
  private String unit;

  @Column(name = "net_price")
  private BigDecimal netPrice;

  @Column(name = "tax_rate")
  private BigDecimal taxRate;

  @Column(name = "line_amount")
  private BigDecimal lineAmount;

  @Column(name = "currency")
  private String currency;

  @Version
  @Column(name = "version")
  private Integer version;
}
