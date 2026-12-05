package com.bone.aiorch.domain.tool;

/**
 * 委托调用方：一次工具调用「以谁的名义、在什么上限内」执行。
 *
 * <p><b>为什么必须随每次调用传入，而不是从 ThreadLocal / 登录态里读</b>：Agent 往往在异步线程、定时恢复线程里执行，
 * 那些线程没有用户登录态；一旦退回「读上下文」，实际生效的会是平台服务账号——于是 Agent 的权限恒等于平台权限， R0–R4
 * 分级就退化成装饰。把这四项做成入参，等于把「委托」变成编译期必需的实参。
 *
 * <p><b>上限缺失即拒绝</b>：{@code riskCeiling} 由 IAM 依据「用户角色 ∩ 数据范围 ∩ 本次任务授权」算出，
 * 缺失说明委托链没走通，不能默认放行（否则最危险的场景恰恰是配置漏项的场景）。
 *
 * @param userId 委托人（真实自然人），审计与降权失效的唯一锚点
 * @param agentId Agent 身份标识（同一 Agent 在不同委托人下的行为必须可区分）
 * @param tenantId 租户；工具实现不得跨租户读数据
 * @param riskCeiling 本次委托允许的最高风险等级
 */
public record ToolCaller(String userId, String agentId, String tenantId, RiskLevel riskCeiling) {

  public ToolCaller {
    userId = require(userId, "userId");
    agentId = require(agentId, "agentId");
    tenantId = require(tenantId, "tenantId");
    if (riskCeiling == null) {
      throw new IllegalArgumentException("riskCeiling 不得为空：没有委托上限就无法判定能否调用（缺失应拒绝，不得默认放行）");
    }
  }

  /** 审计用短标识（不拼接凭证，仅用于日志关联）。 */
  public String auditTag() {
    return tenantId + ":" + userId + ":" + agentId;
  }

  private static String require(String value, String field) {
    if (value == null || value.isBlank()) {
      throw new IllegalArgumentException(field + " 不得为空：委托身份不完整的调用无法审计与追责");
    }
    return value;
  }
}
