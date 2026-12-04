package com.bone.procurement.qualification.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bone.procurement.qualification.domain.gateway.QualificationRepository;
import com.bone.procurement.qualification.domain.model.qualification.ExamAttempt;
import com.bone.procurement.qualification.domain.model.qualification.PermissionExam;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 角色权限考试：建卷/发布/自动阅卷/资格判定。 */
class CompetenceApplicationServiceTest {

  private FakeRepo repo;
  private CompetenceApplicationService service;

  @BeforeEach
  void setUp() {
    repo = new FakeRepo();
    service = new CompetenceApplicationService(repo);
  }

  private static final String QUESTIONS =
      "[{\"question\":\"Q1\",\"options\":[\"a\",\"b\"],\"correctIndex\":0},"
          + "{\"question\":\"Q2\",\"options\":[\"a\",\"b\"],\"correctIndex\":1}]";

  @Test
  void 建卷发布后答题全对得100分及格() {
    service.createExam(1L, "EX-1", "buyer", null, "采购员考试", QUESTIONS, 60);
    service.publishExam(1L, "EX-1");
    ExamAttempt attempt = service.submitAttempt(1L, "ATT-1", "EX-1", 9L, "[0,1]");
    assertThat(attempt.getScore()).isEqualTo(100);
    assertThat(attempt.getPassed()).isTrue();
  }

  @Test
  void 答错一半得50分不及格() {
    service.createExam(1L, "EX-1", "buyer", null, "采购员考试", QUESTIONS, 60);
    service.publishExam(1L, "EX-1");
    ExamAttempt attempt = service.submitAttempt(1L, "ATT-1", "EX-1", 9L, "[0,0]");
    assertThat(attempt.getScore()).isEqualTo(50);
    assertThat(attempt.getPassed()).isFalse();
  }

  @Test
  void 未发布考试不可答题() {
    service.createExam(1L, "EX-1", "buyer", null, "采购员考试", QUESTIONS, 60);
    assertThatThrownBy(() -> service.submitAttempt(1L, "ATT-1", "EX-1", 9L, "[0,1]"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("仅已发布考试可答题");
  }

  @Test
  void 答题数量与题目数量不一致被拒() {
    service.createExam(1L, "EX-1", "buyer", null, "采购员考试", QUESTIONS, 60);
    service.publishExam(1L, "EX-1");
    assertThatThrownBy(() -> service.submitAttempt(1L, "ATT-1", "EX-1", 9L, "[0]"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("答题数量与题目数量不一致");
  }

  @Test
  void 已通过全部考试则具备资格() {
    service.createExam(1L, "EX-1", "buyer", "CAT-1", "品类考试", QUESTIONS, 60);
    service.publishExam(1L, "EX-1");
    service.submitAttempt(1L, "ATT-1", "EX-1", 9L, "[0,1]");
    assertThat(service.isQualified(1L, 9L, "buyer", "CAT-1")).isTrue();
  }

  @Test
  void 未通过考试则不具备资格() {
    service.createExam(1L, "EX-1", "buyer", "CAT-1", "品类考试", QUESTIONS, 60);
    service.publishExam(1L, "EX-1");
    service.submitAttempt(1L, "ATT-1", "EX-1", 9L, "[0,0]");
    assertThat(service.isQualified(1L, 9L, "buyer", "CAT-1")).isFalse();
  }

  @Test
  void 无对应考试则默认放行() {
    assertThat(service.isQualified(1L, 9L, "buyer", "CAT-1")).isTrue();
  }

  @Test
  void 及格分越界被拒() {
    assertThatThrownBy(() -> service.createExam(1L, "EX-1", "buyer", null, "t", QUESTIONS, 120))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("及格分必须在 0-100 之间");
  }

  /** 轻量内存仓储替身。 */
  private static class FakeRepo implements QualificationRepository {
    private final ConcurrentHashMap<String, PermissionExam> exams = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, ExamAttempt> attempts = new ConcurrentHashMap<>();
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
    public Long save(PermissionExam exam) {
      if (exam.getId() == null) exam.setId(seq.getAndIncrement());
      exams.put(exam.getTenantId() + ":" + exam.getExamNo(), exam);
      return exam.getId();
    }

    @Override
    public Long save(ExamAttempt attempt) {
      if (attempt.getId() == null) attempt.setId(seq.getAndIncrement());
      attempts.put(attempt.getTenantId() + ":" + attempt.getAttemptNo(), attempt);
      return attempt.getId();
    }

    @Override
    public Long save(
        com.bone.procurement.qualification.domain.model.qualification.SupplierCategoryCert cert) {
      throw new UnsupportedOperationException();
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
    public Optional<PermissionExam> findExamByNo(Long tenantId, String examNo) {
      return Optional.ofNullable(exams.get(tenantId + ":" + examNo));
    }

    @Override
    public List<PermissionExam> findPublishedExams(
        Long tenantId, String roleKey, String categoryId) {
      return exams.values().stream()
          .filter(
              e ->
                  e.getTenantId().equals(tenantId)
                      && "PUBLISHED".equals(e.getStatus())
                      && roleKey.equals(e.getRoleKey())
                      && ((categoryId == null && e.getCategoryId() == null)
                          || (categoryId != null && categoryId.equals(e.getCategoryId()))))
          .toList();
    }

    @Override
    public Optional<ExamAttempt> findAttemptByNo(Long tenantId, String attemptNo) {
      return Optional.ofNullable(attempts.get(tenantId + ":" + attemptNo));
    }

    @Override
    public List<ExamAttempt> findAttemptsByUserAndExam(Long tenantId, Long userId, String examNo) {
      return attempts.values().stream()
          .filter(
              a ->
                  a.getTenantId().equals(tenantId)
                      && a.getUserId().equals(userId)
                      && examNo.equals(a.getExamNo()))
          .toList();
    }

    @Override
    public Optional<
            com.bone.procurement.qualification.domain.model.qualification.SupplierCategoryCert>
        findSupplierCategoryCert(Long tenantId, String supplierId, String categoryId) {
      return Optional.empty();
    }

    @Override
    public List<com.bone.procurement.qualification.domain.model.qualification.SupplierCategoryCert>
        findSupplierCategoryCerts(Long tenantId, String supplierId) {
      return new ArrayList<>();
    }

    @Override
    public List<com.bone.procurement.qualification.domain.model.qualification.SupplierCategoryCert>
        findExpiringSupplierCategoryCerts(Long tenantId) {
      return new ArrayList<>();
    }
  }
}
