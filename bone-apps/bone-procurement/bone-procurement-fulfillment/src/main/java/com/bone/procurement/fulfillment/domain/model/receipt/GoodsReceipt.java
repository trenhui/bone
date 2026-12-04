package com.bone.procurement.fulfillment.domain.model.receipt;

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

/** 收货确认单（GR）：采购侧履约事实来源，PO 状态与开票/付款的数量基线。 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_goods_receipt")
public class GoodsReceipt extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "receipt_no")
  private String receiptNo;

  @Column(name = "po_no")
  private String poNo;

  @Column(name = "received_by")
  private String receivedBy;

  @Column(name = "receipt_date")
  private Date receiptDate;

  @Column(name = "total_amount")
  private BigDecimal totalAmount;

  @Column(name = "currency")
  private String currency;

  @Column(name = "status")
  private String status;

  @Version
  @Column(name = "version")
  private Integer version;
}
