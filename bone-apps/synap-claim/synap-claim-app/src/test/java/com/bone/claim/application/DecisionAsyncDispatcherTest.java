package com.bone.claim.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;

import com.bone.claim.application.DecisionGraphExecutor.DecisionVersions;
import com.bone.claim.application.DecisionRunApplicationService.AsyncDecisionSubmission;
import com.bone.core.tenant.context.TenantContext;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.slf4j.MDC;

@ExtendWith(MockitoExtension.class)
class DecisionAsyncDispatcherTest {

  private static final DecisionVersions VERSIONS =
      new DecisionVersions("g1", "r1", "m1", "p1", "c1");
  private static final AsyncDecisionSubmission SUBMISSION =
      new AsyncDecisionSubmission("job-1", 11L, 7L, VERSIONS);

  @Mock private DecisionRunApplicationService decisionRunApplicationService;
  @Mock private DecisionExecutionApplicationService decisionExecutionApplicationService;

  private DecisionAsyncDispatcher dispatcher;

  @BeforeEach
  void setUp() {
    MDC.clear();
    TenantContext.clear();
    // 直接执行器让断言同步可见，生产装配由 decisionAsyncExecutor 提供有界线程池。
    dispatcher =
        new DecisionAsyncDispatcher(
            decisionRunApplicationService, decisionExecutionApplicationService, Runnable::run);
  }

  @AfterEach
  void tearDown() {
    MDC.clear();
    TenantContext.clear();
  }

  @Test
  @DisplayName("后台任务显式携带租户与请求线程 MDC 快照（审计主体不丢）")
  void dispatchPropagatesTenantAndMdc() {
    doAnswer(
            invocation -> {
              assertThat(TenantContext.getTenantId()).isEqualTo("7");
              assertThat(MDC.get("userId")).isEqualTo("operator-1");
              return null;
            })
        .when(decisionRunApplicationService)
        .executeAsync(11L, VERSIONS, "job-1");

    dispatcher.dispatch(SUBMISSION, Map.of("userId", "operator-1"));

    verify(decisionRunApplicationService).executeAsync(11L, VERSIONS, "job-1");
    assertThat(TenantContext.getTenantId()).isNull();
  }

  @Test
  @DisplayName("后台任务异常时把预落 RUNNING 行收敛为 FAILED，不留死轮询")
  void dispatchMarksFailedOnExecutionError() {
    doThrow(new IllegalStateException("boom"))
        .when(decisionRunApplicationService)
        .executeAsync(11L, VERSIONS, "job-1");

    dispatcher.dispatch(SUBMISSION, Map.of("userId", "operator-1"));

    verify(decisionExecutionApplicationService).failIfRunning("job-1");
  }
}
