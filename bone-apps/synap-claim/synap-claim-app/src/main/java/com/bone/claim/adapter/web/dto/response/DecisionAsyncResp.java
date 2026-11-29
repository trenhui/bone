package com.bone.claim.adapter.web.dto.response;

import com.bone.claim.application.DecisionRunApplicationService.AsyncDecisionSubmission;
import io.swagger.v3.oas.annotations.media.Schema;

/** 决策异步受理响应：只给 jobId，终态通过既有执行摘要端点轮询。 */
@Schema(description = "决策异步受理结果（RUNNING）")
public record DecisionAsyncResp(
    @Schema(description = "任务ID（= 预落执行记录的 traceId，租户内唯一）") String jobId,
    @Schema(description = "案件ID") Long claimId,
    @Schema(description = "受理状态（固定 RUNNING；终态见 GET /review/tasks/{claimId}/execution）")
        String status) {

  public static DecisionAsyncResp of(AsyncDecisionSubmission submission) {
    return new DecisionAsyncResp(submission.jobId(), submission.claimId(), "RUNNING");
  }
}
