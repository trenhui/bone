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
 * 角色权限考试聚合根（承担某角色或某品类职责前必须通过对应考试）。
 *
 * <p>题目以 JSON 存储：[{question, options:[], correctIndex}]；正确答案不下发到答题人。 发布后题目不可改（保证历史答卷可复评），如需调整须新建考试。
 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_permission_exam")
public class PermissionExam extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "exam_no")
  private String examNo;

  @Column(name = "role_key")
  private String roleKey;

  @Column(name = "category_id")
  private String categoryId;

  @Column(name = "title")
  private String title;

  @Column(name = "questions_json")
  private String questionsJson;

  @Column(name = "pass_score")
  private Integer passScore;

  @Column(name = "status")
  private String status;

  @Version
  @Column(name = "version")
  private Integer version;

  public static PermissionExam draft(
      Long tenantId,
      String examNo,
      String roleKey,
      String categoryId,
      String title,
      String questionsJson,
      Integer passScore) {
    if (passScore == null || passScore < 0 || passScore > 100) {
      throw new IllegalArgumentException("及格分必须在 0-100 之间");
    }
    PermissionExam e = new PermissionExam();
    e.tenantId = tenantId;
    e.examNo = examNo;
    e.roleKey = roleKey;
    e.categoryId = categoryId;
    e.title = title;
    e.questionsJson = questionsJson;
    e.passScore = passScore;
    e.status = ExamStatus.DRAFT.name();
    e.version = 0;
    Date now = new Date();
    e.setCreatedAt(now);
    e.setUpdatedAt(now);
    return e;
  }

  public ExamStatus status() {
    return ExamStatus.valueOf(status);
  }

  /** 发布后可被答题；发布后题目冻结，修改须新建考试。 */
  public void publish() {
    if (status() != ExamStatus.DRAFT) {
      throw new IllegalStateException("仅 DRAFT 状态可发布：" + status);
    }
    this.status = ExamStatus.PUBLISHED.name();
    setUpdatedAt(new Date());
  }

  public void archive() {
    if (status() == ExamStatus.ARCHIVED) {
      return;
    }
    this.status = ExamStatus.ARCHIVED.name();
    setUpdatedAt(new Date());
  }
}
