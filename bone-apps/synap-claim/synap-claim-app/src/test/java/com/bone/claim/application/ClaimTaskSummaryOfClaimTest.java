package com.bone.claim.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

import com.bone.claim.application.ClaimTaskApplicationService.TaskSummary;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.task.ClaimTask;
import com.bone.claim.domain.model.task.TaskAssignmentContext;
import com.bone.claim.domain.model.task.TaskType;
import com.bone.claim.domain.port.out.AssigneeEligibilityPort;
import com.bone.claim.domain.repository.ClaimAssignRuleRepository;
import com.bone.claim.domain.repository.ClaimCaseRepository;
import com.bone.claim.domain.repository.ClaimTaskRepository;
import com.bone.core.exception.BizException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

/**
 * 案件任务归属摘要（{@code GET /api/v1/claims/{id}/task-summary} 的读侧契约）。
 *
 * <p>钉三件事：
 *
 * <ol>
 *   <li><b>取「当前正在办的那一条」</b>：只认生效态（PENDING_CLAIM/ASSIGNED/PROCESSING）， 终态任务不能代表归属；
 *   <li><b>排序确定</b>：priority 升序 + 创建时间升序，同优先级不随集合迭代序漂移；
 *   <li><b>无任务返回 null 而非造行</b>：前端据此降级为「无作业任务」，不臆造处置人。
 * </ol>
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ClaimTaskSummaryOfClaimTest {

  private static final long TENANT = 10L;
  private static final long CLAIM_ID = 266400019001L;
  private static final Instant NOW = Instant.parse("2026-12-03T02:00:00Z");

  @Mock private ClaimTaskRepository taskRepository;
  @Mock private ClaimAssignRuleRepository ruleRepository;
  @Mock private ClaimCaseRepository claimCaseRepository;
  @Mock private AssigneeEligibilityPort eligibility;
  @Mock private FeatureTenantToggleService toggleService;
  @Mock private TenantPort tenantPort;
  @Mock private ClaimCase claimCase;

  private ClaimTaskApplicationService service;

  @BeforeEach
  void setUp() {
    service =
        new ClaimTaskApplicationService(
            taskRepository,
            ruleRepository,
            claimCaseRepository,
            eligibility,
            toggleService,
            tenantPort);
    lenient().when(tenantPort.currentTenantId()).thenReturn(TENANT);
    lenient().when(claimCaseRepository.findById(CLAIM_ID)).thenReturn(claimCase);
    lenient().when(claimCase.getTenantId()).thenReturn(TENANT);
  }

  @Test
  @DisplayName("无任务：返回 null（不造归属行），前端降级为「无作业任务」")
  void noTask_returnsNull() {
    when(taskRepository.findByClaimId(CLAIM_ID)).thenReturn(List.of());

    assertThat(service.summaryOfClaim(CLAIM_ID)).isNull();
  }

  @Test
  @DisplayName("终态任务不算归属：全部 DONE 等同无任务")
  void terminalTaskOnly_returnsNull() {
    ClaimTask done = task(1L, "T1", 50, NOW);
    done.complete(NOW.plusSeconds(60));
    when(taskRepository.findByClaimId(CLAIM_ID)).thenReturn(List.of(done));

    assertThat(service.summaryOfClaim(CLAIM_ID)).isNull();
  }

  @Test
  @DisplayName("多条生效任务取 priority 最小的一条（同优先级按创建时间，顺序确定）")
  void picksLowestPriorityActiveTask() {
    ClaimTask low = task(11L, "T11", 90, NOW);
    ClaimTask high = task(12L, "T12", 10, NOW.plusSeconds(30));
    ClaimTask finished = task(13L, "T13", 1, NOW);
    finished.complete(NOW.plusSeconds(120));
    when(taskRepository.findByClaimId(CLAIM_ID)).thenReturn(List.of(low, high, finished));

    TaskSummary summary = service.summaryOfClaim(CLAIM_ID);

    assertThat(summary).isNotNull();
    assertThat(summary.taskId()).isEqualTo("12");
    assertThat(summary.taskNo()).isEqualTo("T12");
    assertThat(summary.taskType()).isEqualTo(TaskType.INITIAL_REVIEW.name());
    assertThat(summary.pooled()).isTrue();
  }

  @Test
  @DisplayName("案件不存在：404 而不是 200+null（后者会让「查错 id」读成「案件没有任务」）")
  void claimMissing_isNotFound() {
    when(claimCaseRepository.findById(CLAIM_ID)).thenReturn(null);

    assertThatThrownBy(() -> service.summaryOfClaim(CLAIM_ID))
        .isInstanceOf(BizException.class)
        .satisfies(
            e ->
                assertThat(((BizException) e).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.CLAIM_NOT_FOUND));
  }

  @Test
  @DisplayName("他租户案件按不存在处理（防枚举，与详情端点同口径）")
  void claimOtherTenant_isNotFound() {
    when(claimCase.getTenantId()).thenReturn(99L);

    assertThatThrownBy(() -> service.summaryOfClaim(CLAIM_ID))
        .isInstanceOf(BizException.class)
        .satisfies(
            e ->
                assertThat(((BizException) e).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.CLAIM_NOT_FOUND));
  }

  private static ClaimTask task(long id, String taskNo, int priority, Instant createdAt) {
    return ClaimTask.open(
        id,
        TENANT,
        taskNo,
        CLAIM_ID,
        new TaskAssignmentContext(
            TaskType.INITIAL_REVIEW, "OUTPATIENT", "APP", new BigDecimal("1200.00")),
        priority,
        createdAt);
  }
}
