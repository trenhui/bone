package com.bone.claim.adapter.web.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.claim.adapter.web.dto.response.DecisionAsyncResp;
import com.bone.claim.application.DecisionAsyncDispatcher;
import com.bone.claim.application.DecisionExecutionApplicationService;
import com.bone.claim.application.DecisionGraphExecutor.DecisionVersions;
import com.bone.claim.application.DecisionRunApplicationService;
import com.bone.claim.application.DecisionRunApplicationService.AsyncDecisionSubmission;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.core.exception.BizException;
import com.bone.core.idempotency.IdempotencyService;
import com.bone.core.model.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;

/**
 * 异步决策入口契约：受理只返回 jobId，真正的执行必须且只能在事务提交后派发一次。
 *
 * <p>这层最容易被改坏的两处：①幂等重放时重复派发后台任务（同一案件两个活跃执行）；②提交刚落 RUNNING
 * 就在事务提交前派发，后台线程读不到执行行而把任务误判为失败。这里锁定顺序、幂等与冲突语义。
 */
class DecisionControllerAsyncTest {

  private DecisionRunApplicationService runService;
  private DecisionAsyncDispatcher dispatcher;
  private IdempotencyService idempotencyService;
  private DecisionController controller;
  private HttpServletRequest httpRequest;
  private AsyncDecisionSubmission submission;

  @BeforeEach
  void setUp() {
    MDC.clear();
    MDC.put("userId", "user-1");
    runService = mock(DecisionRunApplicationService.class);
    dispatcher = mock(DecisionAsyncDispatcher.class);
    idempotencyService = mock(IdempotencyService.class);
    httpRequest = mock(HttpServletRequest.class);
    when(httpRequest.getMethod()).thenReturn("POST");
    when(httpRequest.getRequestURI()).thenReturn("/api/v1/claims/11/decision/execute-async");
    when(idempotencyService.replay(anyString(), any(), anyString(), anyString(), any()))
        .thenReturn(Optional.empty());
    submission =
        new AsyncDecisionSubmission(
            "job-1", 11L, 42L, new DecisionVersions("v1", "v1", "", "", ""));
    when(runService.submitAsync(eq(11L), any())).thenReturn(submission);
    controller =
        new DecisionController(
            runService,
            mock(DecisionExecutionApplicationService.class),
            idempotencyService,
            dispatcher);
  }

  @AfterEach
  void tearDown() {
    MDC.clear();
  }

  @Test
  @DisplayName("受理返回 jobId=RUNNING 执行行的 traceId，并携带 MDC 快照派发一次")
  void executeAsyncAcceptsAndDispatches() {
    ApiResponse<DecisionAsyncResp> body = controller.executeAsync(11L, "idem-1", null, httpRequest);

    assertThat(body.getData().jobId()).isEqualTo("job-1");
    assertThat(body.getData().claimId()).isEqualTo(11L);
    assertThat(body.getData().status()).isEqualTo("RUNNING");
    verify(runService).submitAsync(eq(11L), any());
    verify(dispatcher).dispatch(eq(submission), any());
  }

  @Test
  @DisplayName("同幂等键重放返回首次 jobId，后台任务不得重复派发")
  void replayDoesNotRedispatch() {
    ApiResponse<DecisionAsyncResp> first = ApiResponse.success(DecisionAsyncResp.of(submission));
    when(idempotencyService.replay(anyString(), any(), anyString(), anyString(), any()))
        .thenReturn(Optional.of(new IdempotencyService.ReplayedResponse(200, null, first)));

    ApiResponse<DecisionAsyncResp> replayed =
        controller.executeAsync(11L, "idem-1", null, httpRequest);

    assertThat(replayed.getData().jobId()).isEqualTo("job-1");
    verify(runService, never()).submitAsync(anyLong(), any());
    verify(dispatcher, never()).dispatch(any(), any());
  }

  @Test
  @DisplayName("活跃执行冲突时不派发，也不把失败伪装成受理成功")
  void activeConflictDoesNotDispatch() {
    when(runService.submitAsync(eq(11L), any()))
        .thenThrow(ClaimErrors.of(ClaimErrorCodes.CLAIM_DECISION_ACTIVE_CONFLICT, 11L));

    assertThatThrownBy(() -> controller.executeAsync(11L, "idem-3", null, httpRequest))
        .isInstanceOf(BizException.class)
        .extracting(e -> ((BizException) e).getErrorCode())
        .isEqualTo(ClaimErrorCodes.CLAIM_DECISION_ACTIVE_CONFLICT);

    verify(dispatcher, never()).dispatch(any(), any());
  }
}
