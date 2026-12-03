package com.bone.claim.adapter.web.controller;

import com.bone.claim.adapter.web.dto.request.GapDispositionReq;
import com.bone.claim.adapter.web.dto.response.GapDispositionResp;
import com.bone.claim.adapter.web.dto.response.TaskSummaryResp;
import com.bone.claim.application.ClaimGapDispositionService;
import com.bone.claim.application.ClaimTaskApplicationService;
import com.bone.claim.application.ClaimTaskApplicationService.TaskSummary;
import com.bone.core.model.ApiResponse;
import com.bone.core.security.auth.CurrentOperator;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 案件详情页的「缺口处置」与「任务归属摘要」端点。
 *
 * <p><b>为什么独立 Controller</b>：{@code ClaimCaseController} 已承载案件生命周期与决策动作，缺口处置是作业状态事实，
 * 与赔付/核赔无关；独立后权限面更窄（读写都走 claims 权限，不触达 review 动作）。
 *
 * <p><b>处置人取自已验签身份</b>：不接受请求体自报，避免「替别人留痕」。
 */
@Tag(name = "案件缺口处置", description = "审核缺口的处置留痕与任务归属摘要")
@RestController
@RequestMapping("/api/v1/claims")
@RequiredArgsConstructor
public class ClaimGapDispositionController {

  private final ClaimGapDispositionService dispositionService;
  private final ClaimTaskApplicationService taskApplicationService;

  @Operation(summary = "缺口处置状态", description = "返回每个缺口的最新处置（无处置的缺口不出现）")
  @ApiResponses({
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "200",
        description = "处置状态列表"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "404",
        description = "CLAIM_NOT_FOUND")
  })
  @PreAuthorize("hasAuthority('claim:claims:read')")
  @GetMapping("/{id}/gap-dispositions")
  public ApiResponse<List<GapDispositionResp>> list(
      @Parameter(description = "案件ID") @PathVariable long id) {
    return ApiResponse.success(dispositionService.list(id));
  }

  @Operation(summary = "记录缺口处置", description = "DEFERRED=稍后，DONE=已处理；只记录作业状态，不触发理算/核赔/支付/额度")
  @ApiResponses({
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "200",
        description = "处置后的状态"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "400",
        description = "SC_CLAIM_GAP_DISPOSITION_INVALID"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "404",
        description = "SC_CLAIM_GAP_NOT_FOUND"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "409",
        description = "SC_CLAIM_GAP_VERSION_CONFLICT")
  })
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/{id}/gap-dispositions")
  public ApiResponse<GapDispositionResp> record(
      @Parameter(description = "案件ID") @PathVariable long id,
      @Valid @RequestBody GapDispositionReq req) {
    return ApiResponse.success(
        dispositionService.record(id, req, CurrentOperator.requireId(), null));
  }

  @Operation(summary = "任务归属摘要", description = "当前生效任务的岗位/处理人；无任务时 data 为空")
  @PreAuthorize("hasAuthority('claim:claims:read')")
  @GetMapping("/{id}/task-summary")
  public ApiResponse<TaskSummaryResp> taskSummary(
      @Parameter(description = "案件ID") @PathVariable long id) {
    TaskSummary summary = taskApplicationService.summaryOfClaim(id);
    if (summary == null) {
      return ApiResponse.success(null);
    }
    return ApiResponse.success(
        new TaskSummaryResp(
            summary.taskId(),
            summary.taskNo(),
            summary.taskType(),
            summary.status(),
            summary.assigneeId(),
            summary.assigneeType(),
            summary.pooled(),
            summary.assignedAt()));
  }
}
