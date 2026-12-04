package com.bone.procurement.qualification.domain.model.qualification;

/** 考试状态：DRAFT（草稿，可编辑）→ PUBLISHED（已发布，可答题，题目冻结）→ ARCHIVED（归档，不再接受新答卷）。 */
public enum ExamStatus {
  DRAFT,
  PUBLISHED,
  ARCHIVED;
}
