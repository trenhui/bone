package com.bone.procurement.qualification.domain.model.qualification;

import com.bone.core.annotation.Id;
import com.bone.core.annotation.Version;
import com.bone.core.domain.entity.AbstractEntity;
import com.bone.core.domain.id.GeneratedValue;
import com.bone.core.domain.id.GenerationStrategy;
import com.bone.metadata.sdk.domain.annotation.Column;
import com.bone.metadata.sdk.domain.annotation.Table;
import java.util.Date;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * 供应商跨品类供货认证（寻源/下单准入校验依据）。
 *
 * <p>同一供应商同一品类唯一；到期自动巡检为 EXPIRED，EXPIRED 不得供货。
 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_supplier_category_cert")
public class SupplierCategoryCert extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "supplier_id")
  private String supplierId;

  @Column(name = "category_id")
  private String categoryId;

  @Column(name = "cert_no")
  private String certNo;

  @Column(name = "issued_at")
  private Date issuedAt;

  @Column(name = "expires_at")
  private Date expiresAt;

  @Column(name = "status")
  private String status;

  @Version
  @Column(name = "version")
  private Integer version;

  public static SupplierCategoryCert issue(
      Long tenantId,
      String supplierId,
      String categoryId,
      String certNo,
      Date issuedAt,
      Date expiresAt) {
    SupplierCategoryCert c = new SupplierCategoryCert();
    c.tenantId = tenantId;
    c.supplierId = supplierId;
    c.categoryId = categoryId;
    c.certNo = certNo;
    c.issuedAt = issuedAt;
    c.expiresAt = expiresAt;
    c.status =
        isExpiredAt(expiresAt, new Date()) ? CertStatus.EXPIRED.name() : CertStatus.ACTIVE.name();
    c.version = 0;
    Date now = new Date();
    c.setCreatedAt(now);
    c.setUpdatedAt(now);
    return c;
  }

  public CertStatus status() {
    return CertStatus.valueOf(status);
  }

  public boolean isExpiredAt(Date now) {
    return isExpiredAt(expiresAt, now);
  }

  private static boolean isExpiredAt(Date expiresAt, Date now) {
    return expiresAt != null && now != null && !now.before(expiresAt);
  }

  /** 到期巡检：过期标记 EXPIRED，不得再作供货准入依据。 */
  public void markExpiredIfDue(Date now) {
    if (isExpiredAt(now) && status() != CertStatus.EXPIRED) {
      this.status = CertStatus.EXPIRED.name();
      setUpdatedAt(now);
    }
  }

  /** 续期：更新到期日，状态回到 ACTIVE（若已过期）。 */
  public void renew(Date newExpiresAt) {
    this.expiresAt = newExpiresAt;
    if (!isExpiredAt(newExpiresAt, new Date())) {
      this.status = CertStatus.ACTIVE.name();
    }
    setUpdatedAt(new Date());
  }
}
