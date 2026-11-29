package com.bone.claim.adapter.web.controller;

import com.bone.claim.application.InsurerPushWriter;
import com.bone.core.model.ApiResponse;
import com.bone.core.security.auth.CurrentOperator;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 保司推送查询接口（结案报送保司的可观测出口）。
 *
 * <p>推送事件由 {@link InsurerPushWriter} 在支付结案同事务写入 Outbox，经既有中继投递；本接口只读该事件状态，
 * 供核赔工作台/联调核对「案件结案后是否已完成保司报送」。路径挂在 {@code /api/v1/claims/**} 下，网关已登记该前缀。
 */
@Tag(name = "智能理赔-保司推送", description = "结案保司报送状态查询")
@RestController
@RequestMapping("/api/v1/claims")
@RequiredArgsConstructor
public class InsurerPushController {

  private final InsurerPushWriter insurerPushWriter;

  @Operation(
      summary = "查询赔案的保司推送状态",
      description = "返回 Outbox 中 INSURER_PUSH 事件的 status/payload/retryCount；未结案或未登记返回 data=null")
  @PreAuthorize("hasAuthority('claim:claims:read')")
  @GetMapping("/{claimId}/insurer-push")
  public ApiResponse<InsurerPushWriter.PushStatus> status(@PathVariable long claimId) {
    return ApiResponse.success(HttpStatus.OK.value(), insurerPushWriter.findByClaim(claimId));
  }

  @Operation(summary = "查询保司推送失败件", description = "当前租户内 INSURER_PUSH 的 FAILED 记录；失败原因未落库时如实标注，不臆造")
  @PreAuthorize("hasAuthority('claim:claims:read')")
  @GetMapping("/insurer-push/failures")
  public ApiResponse<java.util.List<InsurerPushWriter.PushFailure>> failures(
      @RequestParam(defaultValue = "100") int limit) {
    return ApiResponse.success(HttpStatus.OK.value(), insurerPushWriter.listFailures(limit));
  }

  @Operation(summary = "人工重推保司", description = "失败件重新进入既有 Outbox 派发链；非 FAILED 或已 SENT 不重复推送")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/insurer-push/{outboxId}/retry")
  public ApiResponse<Boolean> retry(@PathVariable long outboxId) {
    return ApiResponse.success(
        HttpStatus.OK.value(), insurerPushWriter.retry(outboxId, CurrentOperator.requireId()));
  }

  @Operation(summary = "推送失败件退回审核", description = "幂等重开该案初审任务并留痕；不改案件终态、不触碰金额")
  @PreAuthorize("hasAuthority('claim:claims:write')")
  @PostMapping("/insurer-push/{outboxId}/return")
  public ApiResponse<Boolean> returnToReview(@PathVariable long outboxId) {
    return ApiResponse.success(
        HttpStatus.OK.value(),
        insurerPushWriter.returnToReview(outboxId, CurrentOperator.requireId()));
  }
}
