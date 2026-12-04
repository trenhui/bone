package com.bone.procurement.qualification.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.procurement.qualification.domain.gateway.QualificationRepository;
import com.bone.procurement.qualification.domain.model.qualification.ExamAttempt;
import com.bone.procurement.qualification.domain.model.qualification.ExamStatus;
import com.bone.procurement.qualification.domain.model.qualification.PermissionExam;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * 角色权限考试应用服务：建卷、发布、答题自动阅卷、资格判定。
 *
 * <p>AI 不参与出题与判卷；正确答案以服务端 questionsJson 的 correctIndex 为准，答题人只提交选项序号。
 */
@Service
@NoDomainEvent
public class CompetenceApplicationService {

  private final QualificationRepository repository;
  private final ObjectMapper objectMapper;

  public CompetenceApplicationService(QualificationRepository repository) {
    this.repository = repository;
    this.objectMapper = new ObjectMapper();
  }

  public Long createExam(
      Long tenantId,
      String examNo,
      String roleKey,
      String categoryId,
      String title,
      String questionsJson,
      Integer passScore) {
    if (repository.findExamByNo(tenantId, examNo).isPresent()) {
      throw new IllegalArgumentException("考试编号已存在：" + examNo);
    }
    return repository.save(
        PermissionExam.draft(
            tenantId, examNo, roleKey, categoryId, title, questionsJson, passScore));
  }

  public PermissionExam publishExam(Long tenantId, String examNo) {
    PermissionExam exam = loadExam(tenantId, examNo);
    exam.publish();
    repository.save(exam);
    return exam;
  }

  public PermissionExam archiveExam(Long tenantId, String examNo) {
    PermissionExam exam = loadExam(tenantId, examNo);
    exam.archive();
    repository.save(exam);
    return exam;
  }

  public PermissionExam findExam(Long tenantId, String examNo) {
    return loadExam(tenantId, examNo);
  }

  public List<PermissionExam> listPublishedExams(Long tenantId, String roleKey, String categoryId) {
    return repository.findPublishedExams(tenantId, roleKey, categoryId);
  }

  /** 提交答卷并自动阅卷：返回得分与是否及格；只有 PUBLISHED 考试可答。 */
  public ExamAttempt submitAttempt(
      Long tenantId, String attemptNo, String examNo, Long userId, String answersJson) {
    PermissionExam exam = loadExam(tenantId, examNo);
    if (exam.status() != ExamStatus.PUBLISHED) {
      throw new IllegalStateException("仅已发布考试可答题：" + exam.getStatus());
    }
    GradeResult grade = grade(exam.getQuestionsJson(), answersJson);
    boolean passed = grade.score() >= exam.getPassScore();
    ExamAttempt attempt =
        ExamAttempt.submit(tenantId, attemptNo, examNo, userId, answersJson, grade.score(), passed);
    repository.save(attempt);
    return attempt;
  }

  /** 资格判定：用户是否已通过该角色/品类下的全部已发布考试。 */
  public boolean isQualified(Long tenantId, Long userId, String roleKey, String categoryId) {
    List<PermissionExam> exams = repository.findPublishedExams(tenantId, roleKey, categoryId);
    if (exams.isEmpty()) {
      // 无对应考试则默认放行（避免因未配置而阻断业务）
      return true;
    }
    for (PermissionExam exam : exams) {
      List<ExamAttempt> attempts =
          repository.findAttemptsByUserAndExam(tenantId, userId, exam.getExamNo());
      boolean passed = attempts.stream().anyMatch(a -> Boolean.TRUE.equals(a.getPassed()));
      if (!passed) {
        return false;
      }
    }
    return true;
  }

  public List<ExamAttempt> listAttempts(Long tenantId, Long userId, String examNo) {
    return repository.findAttemptsByUserAndExam(tenantId, userId, examNo);
  }

  private PermissionExam loadExam(Long tenantId, String examNo) {
    return repository
        .findExamByNo(tenantId, examNo)
        .orElseThrow(() -> new IllegalArgumentException("考试不存在：" + examNo));
  }

  private GradeResult grade(String questionsJson, String answersJson) {
    try {
      List<Map<String, Object>> questions =
          objectMapper.readValue(questionsJson, new TypeReference<>() {});
      List<Integer> answers = objectMapper.readValue(answersJson, new TypeReference<>() {});
      if (questions.isEmpty()) {
        throw new IllegalArgumentException("考试无题目");
      }
      if (answers.size() != questions.size()) {
        throw new IllegalArgumentException(
            "答题数量与题目数量不一致：" + answers.size() + " != " + questions.size());
      }
      int correct = 0;
      for (int i = 0; i < questions.size(); i++) {
        Object correctIdx = questions.get(i).get("correctIndex");
        if (correctIdx instanceof Number ci && ci.intValue() == answers.get(i)) {
          correct++;
        }
      }
      int score = Math.round(correct * 100.0f / questions.size());
      return new GradeResult(score);
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalArgumentException("题目或答卷 JSON 解析失败：" + e.getMessage(), e);
    }
  }

  private record GradeResult(int score) {}
}
