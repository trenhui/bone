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

/** 退接收（退货）：由收货人发起，冲减已收货数量与金额。 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_goods_return")
public class GoodsReturn extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "return_no")
  private String returnNo;

  @Column(name = "po_no")
  private String poNo;

  @Column(name = "receipt_no")
  private String receiptNo;

  @Column(name = "po_line_no")
  private Integer poLineNo;

  @Column(name = "item_id")
  private String itemId;

  @Column(name = "qty")
  private BigDecimal qty;

  @Column(name = "amount")
  private BigDecimal amount;

  @Column(name = "reason")
  private String reason;

  @Column(name = "returned_by")
  private String returnedBy;

  @Column(name = "returned_at")
  private Date returnedAt;

  @Column(name = "status")
  private String status;

  @Version
  @Column(name = "version")
  private Integer version;
}
