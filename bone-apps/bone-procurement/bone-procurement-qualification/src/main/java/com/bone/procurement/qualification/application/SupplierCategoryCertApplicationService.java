package com.bone.procurement.qualification.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.procurement.qualification.domain.gateway.QualificationRepository;
import com.bone.procurement.qualification.domain.model.qualification.CertStatus;
import com.bone.procurement.qualification.domain.model.qualification.SupplierCategoryCert;
import java.util.Date;
import java.util.List;
import org.springframework.stereotype.Service;

/**
 * 供应商跨品类供货认证应用服务：发证、续期、到期巡检、供货准入校验。
 *
 * <p>同一供应商同一品类唯一；EXPIRED 不得供货。
 */
@Service
@NoDomainEvent
public class SupplierCategoryCertApplicationService {

  private final QualificationRepository repository;

  public SupplierCategoryCertApplicationService(QualificationRepository repository) {
    this.repository = repository;
  }

  public Long issue(
      Long tenantId,
      String supplierId,
      String categoryId,
      String certNo,
      Date issuedAt,
      Date expiresAt) {
    if (repository.findSupplierCategoryCert(tenantId, supplierId, categoryId).isPresent()) {
      throw new IllegalArgumentException("该供应商已有该品类认证：" + supplierId + "/" + categoryId);
    }
    return repository.save(
        SupplierCategoryCert.issue(tenantId, supplierId, categoryId, certNo, issuedAt, expiresAt));
  }

  public SupplierCategoryCert renew(
      Long tenantId, String supplierId, String categoryId, Date newExpiresAt) {
    SupplierCategoryCert cert = loadCert(tenantId, supplierId, categoryId);
    cert.renew(newExpiresAt);
    repository.save(cert);
    return cert;
  }

  /** 供货准入校验：存在 ACTIVE 认证才可供货；过期/不存在均拒绝。 */
  public boolean isCertified(Long tenantId, String supplierId, String categoryId) {
    return repository
        .findSupplierCategoryCert(tenantId, supplierId, categoryId)
        .map(c -> c.status() == CertStatus.ACTIVE)
        .orElse(false);
  }

  public SupplierCategoryCert findCert(Long tenantId, String supplierId, String categoryId) {
    return loadCert(tenantId, supplierId, categoryId);
  }

  public List<SupplierCategoryCert> listBySupplier(Long tenantId, String supplierId) {
    return repository.findSupplierCategoryCerts(tenantId, supplierId);
  }

  /** 到期巡检：把已过期的认证标记为 EXPIRED，返回处理条数。 */
  public int scanExpiring(Long tenantId) {
    Date now = new Date();
    int count = 0;
    for (SupplierCategoryCert cert : repository.findExpiringSupplierCategoryCerts(tenantId)) {
      if (cert.isExpiredAt(now)) {
        cert.markExpiredIfDue(now);
        repository.save(cert);
        count++;
      }
    }
    return count;
  }

  private SupplierCategoryCert loadCert(Long tenantId, String supplierId, String categoryId) {
    return repository
        .findSupplierCategoryCert(tenantId, supplierId, categoryId)
        .orElseThrow(
            () -> new IllegalArgumentException("供应商品类认证不存在：" + supplierId + "/" + categoryId));
  }
}
