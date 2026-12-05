package com.bone.aiserver.web;

import com.bone.aiorch.application.OrchestrationApplicationService;
import com.bone.aiorch.application.OrchestrationRequest;
import com.bone.aiorch.application.OrchestrationResult;
import com.bone.core.model.ApiResponse;
import com.bone.core.tenant.context.TenantContext;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 参考宿主演示端点：把编排流水线（规则预检 → 命中短路｜LLM → trace 留痕）以 HTTP 暴露，供产品团队对照接线。
 *
 * <p>成本红线由编排层强制（规则命中即跳过 LLM）；LLM 真实调用由 bone-ai-gateway 收口并发布 {@code LlmCallRecorded}，bone-ai-trace
 * 监听落证据快照——本端点不感知这些细节。
 */
@RestController
@RequestMapping("/api/ai/v1/pipeline")
public class AiPipelineController {

  private final OrchestrationApplicationService orchestration;

  public AiPipelineController(OrchestrationApplicationService orchestration) {
    this.orchestration = orchestration;
  }

  @PostMapping
  public ApiResponse<OrchestrationResult> run(
      @RequestBody OrchestrationRequest request,
      @RequestHeader(value = "X-Tenant-Id", required = false) String headerTenantId) {
    // 网关已清除客户端自带的 X-Tenant-Id 并由 JWT 重新盖章；直连宿主时回落到请求体内的租户。
    String tenantId =
        headerTenantId != null && !headerTenantId.isBlank() ? headerTenantId : request.tenantId();
    if (tenantId == null || tenantId.isBlank()) {
      throw new IllegalArgumentException("编排请求缺少租户上下文（X-Tenant-Id / tenantId）");
    }
    // SDK 对租户表读改写失败关闭：必须先建上下文，否则 rule_asset 查询抛 TENANT_CONTEXT_MISSING。
    TenantContext.setTenantId(tenantId);
    try {
      OrchestrationRequest effective =
          tenantId.equals(request.tenantId())
              ? request
              : new OrchestrationRequest(
                  tenantId,
                  request.ruleCodes(),
                  request.context(),
                  request.llmRequest(),
                  request.trace(),
                  request.traceId(),
                  request.amount(),
                  request.confidence());
      return ApiResponse.success(orchestration.run(effective));
    } finally {
      TenantContext.clear();
    }
  }
}
