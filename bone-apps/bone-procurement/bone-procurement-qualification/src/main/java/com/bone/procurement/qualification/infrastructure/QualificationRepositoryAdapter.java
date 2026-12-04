package com.bone.procurement.qualification.infrastructure;

import com.bone.procurement.qualification.domain.gateway.QualificationRepository;
import com.bone.procurement.qualification.domain.model.qualification.ExamAttempt;
import com.bone.procurement.qualification.domain.model.qualification.Onboarding;
import com.bone.procurement.qualification.domain.model.qualification.PermissionExam;
import com.bone.procurement.qualification.domain.model.qualification.Qualification;
import com.bone.procurement.qualification.domain.model.qualification.SupplierCategoryCert;
import com.bone.procurement.qualification.domain.repository.ExamAttemptRepository;
import com.bone.procurement.qualification.domain.repository.OnboardingSqlRepository;
import com.bone.procurement.qualification.domain.repository.PermissionExamRepository;
import com.bone.procurement.qualification.domain.repository.QualificationSqlRepository;
import com.bone.procurement.qualification.domain.repository.SupplierCategoryCertRepository;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Component;

/** 准入仓储适配器：实现 domain/gateway 端口，把方法委托给 SDK 仓储。 */
@Component
public class QualificationRepositoryAdapter implements QualificationRepository {

  private final OnboardingSqlRepository onboardings;
  private final QualificationSqlRepository qualifications;
  private final PermissionExamRepository exams;
  private final ExamAttemptRepository attempts;
  private final SupplierCategoryCertRepository certs;

  public QualificationRepositoryAdapter(
      OnboardingSqlRepository onboardings,
      QualificationSqlRepository qualifications,
      PermissionExamRepository exams,
      ExamAttemptRepository attempts,
      SupplierCategoryCertRepository certs) {
    this.onboardings = onboardings;
    this.qualifications = qualifications;
    this.exams = exams;
    this.attempts = attempts;
    this.certs = certs;
  }

  @Override
  public Long save(Qualification qualification) {
    return qualifications.save(qualification);
  }

  @Override
  public Long save(Onboarding onboarding) {
    return onboardings.save(onboarding);
  }

  @Override
  public Long save(PermissionExam exam) {
    return exams.save(exam);
  }

  @Override
  public Long save(ExamAttempt attempt) {
    return attempts.save(attempt);
  }

  @Override
  public Long save(SupplierCategoryCert cert) {
    return certs.save(cert);
  }

  @Override
  public Optional<Onboarding> findInReview(Long tenantId, String supplierId) {
    return onboardings.findInReview(tenantId, supplierId);
  }

  @Override
  public Optional<Onboarding> findByNo(Long tenantId, String no) {
    return onboardings.findByNo(tenantId, no);
  }

  @Override
  public List<Qualification> findExpiring(Long tenantId) {
    return qualifications.findExpiring(tenantId);
  }

  @Override
  public Optional<Qualification> findById(Long tenantId, Long qualificationId) {
    if (tenantId == null || qualificationId == null) {
      return Optional.empty();
    }
    Qualification q = qualifications.findById(qualificationId);
    return q != null && tenantId.equals(q.getTenantId()) ? Optional.of(q) : Optional.empty();
  }

  @Override
  public Optional<PermissionExam> findExamByNo(Long tenantId, String examNo) {
    return exams.findByNo(tenantId, examNo);
  }

  @Override
  public List<PermissionExam> findPublishedExams(Long tenantId, String roleKey, String categoryId) {
    return exams.findPublished(tenantId, roleKey, categoryId);
  }

  @Override
  public Optional<ExamAttempt> findAttemptByNo(Long tenantId, String attemptNo) {
    return attempts.findByNo(tenantId, attemptNo);
  }

  @Override
  public List<ExamAttempt> findAttemptsByUserAndExam(Long tenantId, Long userId, String examNo) {
    return attempts.findByUserAndExam(tenantId, userId, examNo);
  }

  @Override
  public Optional<SupplierCategoryCert> findSupplierCategoryCert(
      Long tenantId, String supplierId, String categoryId) {
    return certs.findBySupplierCategory(tenantId, supplierId, categoryId);
  }

  @Override
  public List<SupplierCategoryCert> findSupplierCategoryCerts(Long tenantId, String supplierId) {
    return certs.findBySupplier(tenantId, supplierId);
  }

  @Override
  public List<SupplierCategoryCert> findExpiringSupplierCategoryCerts(Long tenantId) {
    return certs.findExpiring(tenantId);
  }
}
