package com.bone.claim.application;

import com.bone.claim.application.DecisionRunApplicationService.AsyncDecisionSubmission;
import com.bone.core.tenant.context.TenantContextRunner;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;

/**
 * 决策异步任务派发（应用边界的线程编排，不放进领域或控制器）。
 *
 * <p>两个上下文必须显式带过去：租户由 {@link TenantContextRunner#runAs} 声明（SDK 写路径无租户会 fail-closed）， 操作人由请求线程的 MDC
 * 快照恢复（审计日志要能追到发起者，不能变成空 userId）。任务异常时把预落的 RUNNING 行收敛为 FAILED， 避免前端轮询永远停在 RUNNING。
 */
@Slf4j
@Service
public class DecisionAsyncDispatcher {

  private final DecisionRunApplicationService decisionRunApplicationService;
  private final DecisionExecutionApplicationService decisionExecutionApplicationService;
  private final Executor executor;

  public DecisionAsyncDispatcher(
      DecisionRunApplicationService decisionRunApplicationService,
      DecisionExecutionApplicationService decisionExecutionApplicationService,
      @Qualifier("decisionAsyncExecutor") Executor executor) {
    this.decisionRunApplicationService = decisionRunApplicationService;
    this.decisionExecutionApplicationService = decisionExecutionApplicationService;
    this.executor = executor;
  }

  /** 派发已受理的异步提交；调用方负责在事务提交后调用本方法。 */
  public void dispatch(AsyncDecisionSubmission submission, Map<String, String> mdcContext) {
    try {
      executor.execute(
          () -> {
            Map<String, String> previousMdc = MDC.getCopyOfContextMap();
            if (mdcContext != null) {
              MDC.setContextMap(mdcContext);
            }
            try {
              TenantContextRunner.runAs(
                  submission.tenantId(),
                  () ->
                      decisionRunApplicationService.executeAsync(
                          submission.claimId(), submission.versions(), submission.jobId()));
            } catch (RuntimeException ex) {
              log.error(
                  "[决策异步] 执行失败，收敛 RUNNING 行: claimId={}, jobId={}",
                  submission.claimId(),
                  submission.jobId(),
                  ex);
              markFailed(submission);
            } finally {
              MDC.clear();
              if (previousMdc != null) {
                MDC.setContextMap(previousMdc);
              }
            }
          });
    } catch (RejectedExecutionException ex) {
      // 线程池拒绝时提交已经落了 RUNNING 行：先收敛，再让入口返回失败，绝不留下假受理。
      markFailed(submission);
      throw ex;
    }
  }

  private void markFailed(AsyncDecisionSubmission submission) {
    try {
      TenantContextRunner.runAs(
          submission.tenantId(),
          () -> decisionExecutionApplicationService.failIfRunning(submission.jobId()));
    } catch (RuntimeException failEx) {
      log.error(
          "[决策异步] RUNNING 行收敛失败，需人工处置: claimId={}, jobId={}",
          submission.claimId(),
          submission.jobId(),
          failEx);
    }
  }
}
