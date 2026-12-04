package com.bone.procurement.fulfillment.domain.model.receipt;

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

/** 收货行：按 PO 行确认数量与金额。 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_goods_receipt_line")
public class GoodsReceiptLine extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "receipt_id")
  private Long receiptId;

  @Column(name = "line_no")
  private Integer lineNo;

  @Column(name = "po_line_no")
  private Integer poLineNo;

  @Column(name = "item_id")
  private String itemId;

  @Column(name = "qty")
  private BigDecimal qty;

  @Column(name = "amount")
  private BigDecimal amount;

  @Version
  @Column(name = "version")
  private Integer version;
}
