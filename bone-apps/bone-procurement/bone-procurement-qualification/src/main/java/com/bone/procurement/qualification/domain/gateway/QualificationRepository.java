package com.bone.procurement.qualification.domain.gateway;

import com.bone.procurement.qualification.domain.model.qualification.ExamAttempt;
import com.bone.procurement.qualification.domain.model.qualification.Onboarding;
import com.bone.procurement.qualification.domain.model.qualification.PermissionExam;
import com.bone.procurement.qualification.domain.model.qualification.Qualification;
import com.bone.procurement.qualification.domain.model.qualification.SupplierCategoryCert;
import java.util.List;
import java.util.Optional;

/** 准入仓储端口（白名单方法）。 */
public interface QualificationRepository {
  Long save(Qualification qualification);

  Long save(Onboarding onboarding);

  Long save(PermissionExam exam);

  Long save(ExamAttempt attempt);

  Long save(SupplierCategoryCert cert);

  Optional<Onboarding> findInReview(Long tenantId, String supplierId);

  Optional<Onboarding> findByNo(Long tenantId, String no);

  List<Qualification> findExpiring(Long tenantId);

  /** 按租户 + ID 读取证照；跨租户返回 empty（租户锚定，防越权复核）。退役内存实现不提供该能力。 */
  default Optional<Qualification> findById(Long tenantId, Long qualificationId) {
    return Optional.empty();
  }

  // ---- 角色权限考试 ----

  Optional<PermissionExam> findExamByNo(Long tenantId, String examNo);

  List<PermissionExam> findPublishedExams(Long tenantId, String roleKey, String categoryId);

  Optional<ExamAttempt> findAttemptByNo(Long tenantId, String attemptNo);

  List<ExamAttempt> findAttemptsByUserAndExam(Long tenantId, Long userId, String examNo);

  // ---- 供应商跨品类认证 ----

  Optional<SupplierCategoryCert> findSupplierCategoryCert(
      Long tenantId, String supplierId, String categoryId);

  List<SupplierCategoryCert> findSupplierCategoryCerts(Long tenantId, String supplierId);

  List<SupplierCategoryCert> findExpiringSupplierCategoryCerts(Long tenantId);
}
