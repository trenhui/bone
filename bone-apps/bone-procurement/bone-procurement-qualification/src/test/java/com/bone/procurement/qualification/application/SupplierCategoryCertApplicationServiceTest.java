package com.bone.procurement.qualification.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bone.procurement.qualification.domain.gateway.QualificationRepository;
import com.bone.procurement.qualification.domain.model.qualification.SupplierCategoryCert;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 供应商跨品类供货认证：发证/续期/准入校验/到期巡检。 */
class SupplierCategoryCertApplicationServiceTest {

  private FakeRepo repo;
  private SupplierCategoryCertApplicationService service;

  @BeforeEach
  void setUp() {
    repo = new FakeRepo();
    service = new SupplierCategoryCertApplicationService(repo);
  }

  @Test
  void 发证后可供货() {
    Date future = new Date(System.currentTimeMillis() + 864000000L);
    service.issue(1L, "SUP-1", "CAT-1", "CERT-1", null, future);
    assertThat(service.isCertified(1L, "SUP-1", "CAT-1")).isTrue();
  }

  @Test
  void 未发证则不可供货() {
    assertThat(service.isCertified(1L, "SUP-1", "CAT-1")).isFalse();
  }

  @Test
  void 到期后不可供货() {
    Date past = new Date(System.currentTimeMillis() - 86400000L);
    service.issue(1L, "SUP-1", "CAT-1", "CERT-1", null, past);
    assertThat(service.isCertified(1L, "SUP-1", "CAT-1")).isFalse();
  }

  @Test
  void 续期后恢复供货资格() {
    Date past = new Date(System.currentTimeMillis() - 86400000L);
    service.issue(1L, "SUP-1", "CAT-1", "CERT-1", null, past);
    assertThat(service.isCertified(1L, "SUP-1", "CAT-1")).isFalse();
    Date future = new Date(System.currentTimeMillis() + 864000000L);
    service.renew(1L, "SUP-1", "CAT-1", future);
    assertThat(service.isCertified(1L, "SUP-1", "CAT-1")).isTrue();
  }

  @Test
  void 重复发证被拒() {
    Date future = new Date(System.currentTimeMillis() + 864000000L);
    service.issue(1L, "SUP-1", "CAT-1", "CERT-1", null, future);
    assertThatThrownBy(() -> service.issue(1L, "SUP-1", "CAT-1", "CERT-2", null, future))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("已有该品类认证");
  }

  private static class FakeRepo implements QualificationRepository {
    private final ConcurrentHashMap<String, SupplierCategoryCert> certs = new ConcurrentHashMap<>();
    private final AtomicLong seq = new AtomicLong(1);

    @Override
    public Long save(
        com.bone.procurement.qualification.domain.model.qualification.Qualification q) {
      throw new UnsupportedOperationException();
    }

    @Override
    public Long save(com.bone.procurement.qualification.domain.model.qualification.Onboarding o) {
      throw new UnsupportedOperationException();
    }

    @Override
    public Long save(
        com.bone.procurement.qualification.domain.model.qualification.PermissionExam e) {
      throw new UnsupportedOperationException();
    }

    @Override
    public Long save(com.bone.procurement.qualification.domain.model.qualification.ExamAttempt a) {
      throw new UnsupportedOperationException();
    }

    @Override
    public Long save(SupplierCategoryCert cert) {
      if (cert.getId() == null) cert.setId(seq.getAndIncrement());
      certs.put(cert.getTenantId() + ":" + cert.getSupplierId() + ":" + cert.getCategoryId(), cert);
      return cert.getId();
    }

    @Override
    public Optional<com.bone.procurement.qualification.domain.model.qualification.Onboarding>
        findInReview(Long tenantId, String supplierId) {
      return Optional.empty();
    }

    @Override
    public Optional<com.bone.procurement.qualification.domain.model.qualification.Onboarding>
        findByNo(Long tenantId, String no) {
      return Optional.empty();
    }

    @Override
    public List<com.bone.procurement.qualification.domain.model.qualification.Qualification>
        findExpiring(Long tenantId) {
      return List.of();
    }

    @Override
    public Optional<com.bone.procurement.qualification.domain.model.qualification.Qualification>
        findById(Long tenantId, Long id) {
      return Optional.empty();
    }

    @Override
    public Optional<com.bone.procurement.qualification.domain.model.qualification.PermissionExam>
        findExamByNo(Long tenantId, String examNo) {
      return Optional.empty();
    }

    @Override
    public List<com.bone.procurement.qualification.domain.model.qualification.PermissionExam>
        findPublishedExams(Long tenantId, String roleKey, String categoryId) {
      return List.of();
    }

    @Override
    public Optional<com.bone.procurement.qualification.domain.model.qualification.ExamAttempt>
        findAttemptByNo(Long tenantId, String attemptNo) {
      return Optional.empty();
    }

    @Override
    public List<com.bone.procurement.qualification.domain.model.qualification.ExamAttempt>
        findAttemptsByUserAndExam(Long tenantId, Long userId, String examNo) {
      return List.of();
    }

    @Override
    public Optional<SupplierCategoryCert> findSupplierCategoryCert(
        Long tenantId, String supplierId, String categoryId) {
      return Optional.ofNullable(certs.get(tenantId + ":" + supplierId + ":" + categoryId));
    }

    @Override
    public List<SupplierCategoryCert> findSupplierCategoryCerts(Long tenantId, String supplierId) {
      return certs.values().stream()
          .filter(c -> c.getTenantId().equals(tenantId) && supplierId.equals(c.getSupplierId()))
          .toList();
    }

    @Override
    public List<SupplierCategoryCert> findExpiringSupplierCategoryCerts(Long tenantId) {
      return new ArrayList<>(certs.values());
    }
  }
}
