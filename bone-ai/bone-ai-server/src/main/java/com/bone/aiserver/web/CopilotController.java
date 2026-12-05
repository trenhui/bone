package com.bone.aiserver.web;

import com.bone.ai.gateway.application.LlmGatewayApplicationService;
import com.bone.ai.gateway.config.LlmGatewayProperties;
import com.bone.ai.gateway.domain.LlmMessage;
import com.bone.ai.gateway.domain.LlmRequest;
import com.bone.ai.gateway.domain.LlmResponse;
import com.bone.core.model.ApiResponse;
import com.bone.core.tenant.context.TenantContext;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 就地 AI 输入（Copilot）真实回答端点。
 *
 * <p>前端只传用户目标与当前业务域；<b>系统提示词、模型档位、温度、令牌上限一律由服务端决定</b>，不信任前端提供的 prompt/model （OWASP
 * LLM07「把提示当安全边界」的反面教材）。真正的调用经 {@link LlmGatewayApplicationService} 治理链：租户配额 → 提示注入检测 → PII 出站脱敏 →
 * 模型路由 → 输出内容安全 → 证据留痕。
 *
 * <p>本端点只做只读回答，不执行任何业务写操作；高风险动作仍由前端人工闸门与 HITL 承载。
 */
@RestController
@RequestMapping("/api/ai/v1/copilot")
public class CopilotController {

  /** 目标长度上限（防单请求把上下文撑爆，配合网关 maxTokens 形成双向成本护栏）。 */
  private static final int MAX_GOAL_CHARS = 2000;

  private final LlmGatewayApplicationService llm;
  private final LlmGatewayProperties props;

  public CopilotController(LlmGatewayApplicationService llm, LlmGatewayProperties props) {
    this.llm = llm;
    this.props = props;
  }

  /** 就地输入请求：goal 为用户原文，domain 仅用于服务端选择系统提示词，traceId 贯穿前端阶段与后端证据链。 */
  public record AskRequest(String goal, String domain, String traceId, String tenantId) {}

  /** 回答与可审计元信息；requestId 为 provider 原始凭据，取不到时为 null，绝不伪造。 */
  public record AskResponse(
      String answer,
      String model,
      String requestId,
      String traceId,
      String finishReason,
      String domain) {}

  @PostMapping("/ask")
  public ApiResponse<AskResponse> ask(
      @RequestBody AskRequest req,
      @RequestHeader(value = "X-Tenant-Id", required = false) String headerTenantId) {
    String goal = req.goal() == null ? "" : req.goal().trim();
    if (goal.isEmpty() || goal.length() > MAX_GOAL_CHARS) {
      throw new IllegalArgumentException("目标不能为空且不得超过 " + MAX_GOAL_CHARS + " 字符");
    }
    String tenantId =
        headerTenantId != null && !headerTenantId.isBlank() ? headerTenantId : req.tenantId();
    if (tenantId == null || tenantId.isBlank()) {
      throw new IllegalArgumentException("缺少租户上下文（X-Tenant-Id / tenantId）");
    }
    String traceId =
        req.traceId() == null || req.traceId().isBlank()
            ? UUID.randomUUID().toString()
            : req.traceId();

    TenantContext.setTenantId(tenantId);
    try {
      LlmRequest request =
          new LlmRequest(
              props.getModel(),
              List.of(systemPrompt(req.domain()), LlmMessage.user(goal)),
              0.3,
              800,
              false,
              false,
              traceId,
              "copilot");
      LlmResponse response = llm.invoke(request);
      return ApiResponse.success(
          new AskResponse(
              response.content(),
              response.model(),
              response.requestId(),
              traceId,
              response.finishReason(),
              req.domain()));
    } finally {
      TenantContext.clear();
    }
  }

  /** 系统提示词是服务端资产：按业务域收窄职责，并显式禁止编造数据与自行执行写操作。 */
  private static LlmMessage systemPrompt(String domain) {
    String scope =
        switch (domain == null ? "" : domain) {
          case "采购" -> "采购协同域：围绕需求归集、询价比价、供应商选择与审批路径给出建议。";
          case "合同" -> "合同业务域：围绕风险条款、义务与例外、审批与退回路径给出建议。";
          case "理赔" -> "理赔域：只解释流程与材料要求，不核定赔付金额、不下理赔结论。";
          default -> "通用企业应用域：给出可执行、可核验的工作建议。";
        };
    return LlmMessage.system(
        "你是 BONE 企业应用内的受控工作助手。"
            + scope
            + "回答须简洁、分点、可操作；不编造系统中不存在的数据、单号或金额；"
            + "不确定处明确说明需向哪个系统核验；不得声称已执行任何写操作。");
  }
}
