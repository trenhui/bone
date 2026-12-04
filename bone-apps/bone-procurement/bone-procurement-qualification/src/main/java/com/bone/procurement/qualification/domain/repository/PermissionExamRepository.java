package com.bone.procurement.qualification.domain.repository;

import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.qualification.domain.model.qualification.PermissionExam;
import java.util.List;
import java.util.Optional;

/** 角色权限考试仓储。 */
public interface PermissionExamRepository extends Repository<PermissionExam, Long> {

  default Optional<PermissionExam> findByNo(Long tenantId, String examNo) {
    return findByCriteria(
            Criteria.<PermissionExam>create()
                .entityClass(PermissionExam.class)
                .eq("tenantId", tenantId)
                .eq("examNo", examNo))
        .stream()
        .findFirst();
  }

  /** 按角色+品类列出已发布考试（categoryId 为空表示角色通用）。 */
  default List<PermissionExam> findPublished(Long tenantId, String roleKey, String categoryId) {
    Criteria<PermissionExam> c =
        Criteria.<PermissionExam>create()
            .entityClass(PermissionExam.class)
            .eq("tenantId", tenantId)
            .eq("status", "PUBLISHED")
            .eq("roleKey", roleKey);
    if (categoryId == null || categoryId.isBlank()) {
      c.isNull("categoryId");
    } else {
      c.eq("categoryId", categoryId);
    }
    return findByCriteria(c);
  }
}
