package com.bone.procurement.transaction.domain.model.po;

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

/**
 * 采购订单改单审批留痕。
 *
 * <p>每次 {@link PurchaseOrderApplicationService#amend} 成功都写入一条不可变记录，承载改单人、
 * 改单时间、改单前后金额与行数。金额是改单审批的核心依据（2017 培训材料：订单金额只能改小且不小于已接收金额），留痕必须独立于订单主表的 version 字段存在，
 * 即使订单被后续改单覆盖也能逐笔回溯。
 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_po_amendment")
public class PoAmendment extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "po_id")
  private Long poId;

  @Column(name = "po_no")
  private String poNo;

  /** 改单序号：同一 PO 内从 1 递增，与 PO 主表 version 对齐。 */
  @Column(name = "amendment_no")
  private Integer amendmentNo;

  /** 改单人数字 ID（取自登录态，不接受客户端自报）。 */
  @Column(name = "amended_by")
  private Long amendedBy;

  @Column(name = "amended_at")
  private Date amendedAt;

  /** 改单前订单总额（来自改单前 po_amount）。 */
  @Column(name = "before_amount")
  private BigDecimal beforeAmount;

  /** 改单后订单总额。 */
  @Column(name = "after_amount")
  private BigDecimal afterAmount;

  @Column(name = "before_line_count")
  private Integer beforeLineCount;

  @Column(name = "after_line_count")
  private Integer afterLineCount;

  @Column(name = "reason")
  private String reason;

  @Version
  @Column(name = "version")
  private Integer version;
}
