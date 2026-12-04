package com.bone.procurement.qualification.domain.repository;

import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.qualification.domain.model.qualification.ExamAttempt;
import java.util.List;
import java.util.Optional;

/** 考试答题记录仓储。 */
public interface ExamAttemptRepository extends Repository<ExamAttempt, Long> {

  default Optional<ExamAttempt> findByNo(Long tenantId, String attemptNo) {
    return findByCriteria(
            Criteria.<ExamAttempt>create()
                .entityClass(ExamAttempt.class)
                .eq("tenantId", tenantId)
                .eq("attemptNo", attemptNo))
        .stream()
        .findFirst();
  }

  /** 某用户对某考试的全部答卷（按答题时间倒序，取最近一次用于资格判定）。 */
  default List<ExamAttempt> findByUserAndExam(Long tenantId, Long userId, String examNo) {
    return findByCriteria(
        Criteria.<ExamAttempt>create()
            .entityClass(ExamAttempt.class)
            .eq("tenantId", tenantId)
            .eq("userId", userId)
            .eq("examNo", examNo)
            .orderByDesc("attemptedAt"));
  }
}
