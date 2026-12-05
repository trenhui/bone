package com.bone.aiorch.application;

import com.bone.aiorch.domain.tool.ToolCaller;
import com.bone.aiorch.domain.tool.ToolContract;

/**
 * 一次工具调用的完整入参（契约 + 输入 + 委托身份 + 追踪标识）。
 *
 * <p>把四者绑成一个值对象，是为了让工具实现无法「只拿输入」——它一定会看到契约（可以自检风险等级）与委托人 （可以自行收窄数据范围）。分开传参时，实现很容易只用 input
 * 然后就近读全局状态。
 *
 * @param contract 已注册的契约（工具实现据此判断自己应以哪一版本的行为作答）
 * @param inputJson 模型/调用方给出的入参（已通过 schema 校验，实现仍需做业务校验）
 * @param caller 委托身份与风险上限
 * @param traceId 追踪标识，用于把结果回链到产生它的那次执行
 */
public record ToolCall(ToolContract contract, String inputJson, ToolCaller caller, String traceId) {

  public ToolCall {
    if (contract == null) {
      throw new IllegalArgumentException("contract 不得为空");
    }
    if (caller == null) {
      throw new IllegalArgumentException("caller 不得为空：无委托身份的调用不得执行");
    }
    if (inputJson == null) {
      // 空入参允许写成 "{}"，但不允许 null：null 与 "{}" 在工具侧是两种语义，静默归一化会掩盖调用方错误。
      throw new IllegalArgumentException("inputJson 不得为 null（无入参请传 \"{}\"）");
    }
    if (traceId == null || traceId.isBlank()) {
      // 审计行与证据都必须能回链到某次执行；允许空值等于允许「查不到是谁调的」。
      throw new IllegalArgumentException("traceId 不得为空：无追踪标识的调用无法与审计、证据关联");
    }
  }

  /** 入参指纹：工具实现与审计共用同一个指纹，事后比对「是不是同一份入参」不必回存取原文。 */
  public String inputDigest() {
    return ToolInputDigest.digestOf(inputJson);
  }

  /**
   * 本次调用的幂等键：实现侧可据此判断「这次是不是刚才那条已超时调用的重试」。
   *
   * <p>契约声明 {@code idempotent=true} 只是承诺「允许重试」，幂等键才让它可执行：没有稳定键， 「重试」与「新的一次业务动作」在执行器眼里无法区分。
   */
  public String idempotencyKey() {
    return ToolInputDigest.idempotencyKey(contract.key(), caller.auditTag(), inputJson);
  }
}
