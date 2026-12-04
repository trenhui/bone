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
 * 考试答题记录（自动阅卷，及格即获得该角色/品类资格）。
 *
 * <p>answersJson 为 [selectedIndex,...]，长度须与题目数一致；score = 正确题数/总题数*100 取整。
 * 同一用户对同一考试可多次答题，资格以最近一次及格记录为准（服务层判定）。
 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_exam_attempt")
public class ExamAttempt extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "attempt_no")
  private String attemptNo;

  @Column(name = "exam_no")
  private String examNo;

  @Column(name = "user_id")
  private Long userId;

  @Column(name = "answers_json")
  private String answersJson;

  @Column(name = "score")
  private Integer score;

  @Column(name = "passed")
  private Boolean passed;

  @Column(name = "attempted_at")
  private Date attemptedAt;

  @Version
  @Column(name = "version")
  private Integer version;

  public static ExamAttempt submit(
      Long tenantId,
      String attemptNo,
      String examNo,
      Long userId,
      String answersJson,
      int score,
      boolean passed) {
    ExamAttempt a = new ExamAttempt();
    a.tenantId = tenantId;
    a.attemptNo = attemptNo;
    a.examNo = examNo;
    a.userId = userId;
    a.answersJson = answersJson;
    a.score = score;
    a.passed = passed;
    Date now = new Date();
    a.attemptedAt = now;
    a.version = 0;
    a.setCreatedAt(now);
    a.setUpdatedAt(now);
    return a;
  }
}
