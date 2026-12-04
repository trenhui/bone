package com.bone.procurement.fulfillment.domain.model.payment;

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
 * 付款请求（PaymentRequested 的采购侧载体）。
 *
 * <p>采购域只发起请求，不裁决付款；状态以 Finance 回传为准，未知事件 fail-closed。
 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_payment_request")
public class PaymentRequest extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "request_no")
  private String requestNo;

  @Column(name = "invoice_no")
  private String invoiceNo;

  @Column(name = "po_no")
  private String poNo;

  @Column(name = "amount")
  private BigDecimal amount;

  @Column(name = "currency")
  private String currency;

  @Column(name = "status")
  private String status;

  @Column(name = "finance_event_id")
  private String financeEventId;

  @Column(name = "requested_at")
  private Date requestedAt;

  @Column(name = "paid_at")
  private Date paidAt;

  @Version
  @Column(name = "version")
  private Integer version;
}
