package com.bone.procurement.contract.domain.model.execution;

import com.bone.core.annotation.Id;
import com.bone.core.annotation.Version;
import com.bone.core.domain.entity.AbstractEntity;
import com.bone.core.domain.id.GeneratedValue;
import com.bone.core.domain.id.GenerationStrategy;
import com.bone.metadata.sdk.domain.annotation.Column;
import com.bone.metadata.sdk.domain.annotation.Table;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Date;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * 采购合同履行聚合根。
 *
 * <p>核心不变量：consumedAmount + 本次承诺 ≤ totalAmount（框架/单项目一致）。承诺在 PO 建单时 原子占用、取消时释放，保证合同 Scope 不被超用。
 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_contract")
public class ProcurementContract extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "contract_no")
  private String contractNo;

  @Column(name = "contract_type")
  private String contractType;

  @Column(name = "vendor_party_id")
  private String vendorPartyId;

  @Column(name = "legal_entity_id")
  private Long legalEntityId;

  @Column(name = "org_id")
  private Long orgId;

  @Column(name = "currency")
  private String currency;

  @Column(name = "total_amount")
  private BigDecimal totalAmount;

  @Column(name = "consumed_amount")
  private BigDecimal consumedAmount;

  @Column(name = "valid_from")
  private Date validFrom;

  @Column(name = "valid_to")
  private Date validTo;

  @Column(name = "source_no")
  private String sourceNo;

  @Column(name = "status")
  private String status;

  @Version
  @Column(name = "version")
  private Integer version;

  public static ProcurementContract create(
      Long tenantId,
      String contractNo,
      ContractType type,
      String vendorPartyId,
      Long legalEntityId,
      Long orgId,
      String currency,
      BigDecimal totalAmount,
      Date validFrom,
      Date validTo,
      String sourceNo) {
    ProcurementContract c = new ProcurementContract();
    c.tenantId = tenantId;
    c.contractNo = contractNo;
    c.contractType = type.name();
    c.vendorPartyId = vendorPartyId;
    c.legalEntityId = legalEntityId;
    c.orgId = orgId;
    c.currency = currency;
    c.totalAmount = totalAmount.setScale(4, RoundingMode.HALF_UP);
    c.consumedAmount = BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
    c.validFrom = validFrom;
    c.validTo = validTo;
    c.sourceNo = sourceNo;
    c.status = ContractStatus.DRAFT.name();
    c.version = 0;
    Date now = new Date();
    c.setCreatedAt(now);
    c.setUpdatedAt(now);
    return c;
  }

  public ContractStatus status() {
    return ContractStatus.valueOf(status);
  }

  public void activate() {
    this.status = ContractStatus.transition(status(), ContractStatus.Event.ACTIVATE).name();
  }

  public void close() {
    this.status = ContractStatus.transition(status(), ContractStatus.Event.CLOSE).name();
  }

  /** 占用合同额度：仅 ACTIVE 合同；超总额 fail-closed。 */
  public void reserve(BigDecimal amount) {
    if (status() != ContractStatus.ACTIVE) {
      throw new IllegalStateException("合同非生效状态，不可占用额度：" + status);
    }
    BigDecimal delta = amount.setScale(4, RoundingMode.HALF_UP);
    if (delta.signum() <= 0) {
      throw new IllegalArgumentException("占用金额必须大于 0");
    }
    BigDecimal next = consumedAmount.add(delta);
    if (next.compareTo(totalAmount) > 0) {
      throw new IllegalStateException(
          "合同额度不足：已占用=" + consumedAmount + ", 本次=" + delta + ", 总额=" + totalAmount);
    }
    this.consumedAmount = next;
  }

  /** 释放合同额度（订单取消/退回时调用），不得释放超过已占用金额。 */
  public void release(BigDecimal amount) {
    BigDecimal delta = amount.setScale(4, RoundingMode.HALF_UP);
    if (delta.signum() <= 0) {
      return;
    }
    BigDecimal next = consumedAmount.subtract(delta);
    if (next.signum() < 0) {
      throw new IllegalStateException("释放金额超过已占用额度");
    }
    this.consumedAmount = next;
  }

  public BigDecimal remaining() {
    return totalAmount.subtract(consumedAmount);
  }
}
