package com.bone.aiorch.application;

import com.bone.aiorch.domain.tool.ToolExecutionStatus;

/**
 * 一次工具调用的审计事实（append-only，不允许后来修改）。
 *
 * <p><b>为什么拒绝记录原始入参</b>：入参里常有证件号、银行账户、合同金额。审计需要回答的是「谁在什么时候调了什么、
 * 结论是什么、为什么被拒」，不是把敏感原文再存一份。原文留在业务侧（证据链），这里只留两个可复核的引用： {@code traceId} 回链到执行轨迹，{@code inputDigest}
 * 证明「当时用的就是这份入参」。
 *
 * <p><b>为什么被拒的调用也要留指纹</b>：越权尝试的价值恰恰在于「他带着什么参数来敲门」。只记「被拒」而不记指纹， 事后无法区分「同一主体反复试探同一个高危入参」与「误调用一次」。
 *
 * @param toolKey {@code name@version}
 * @param traceId 追踪标识，回链到产生本次调用的那次执行
 * @param callerTag {@code tenant:user:agent}
 * @param status 执行结论（含 DENIED / PENDING_APPROVAL 等非成功态）
 * @param inputDigest 入参指纹（SHA-256，64 字符）；{@code null} 表示调用方未提供入参
 * @param idempotencyKey 幂等键（35 字符）；{@code null} 表示无可指纹化的入参，未生成键
 * @param durationMs 耗时（用于发现「越用越慢」与超时集中点）
 * @param note 非成功状态的说明（成功时为 null）
 */
public record ToolCallAttempt(
    String toolKey,
    String traceId,
    String callerTag,
    ToolExecutionStatus status,
    String inputDigest,
    String idempotencyKey,
    long durationMs,
    String note,
    java.time.Instant at) {

  public ToolCallAttempt {
    if (toolKey == null || toolKey.isBlank()) {
      throw new IllegalArgumentException("toolKey 不得为空");
    }
    if (status == null) {
      throw new IllegalArgumentException("status 不得为空");
    }
    if (at == null) {
      throw new IllegalArgumentException("at 不得为空：无时间戳的审计无法用于追责");
    }
    if (inputDigest != null && inputDigest.length() != ToolInputDigest.DIGEST_LENGTH) {
      // 半截指纹比没有指纹更危险：它看起来可追溯，实际无法与其他记录比对。
      throw new IllegalArgumentException(
          "inputDigest 必须是 "
              + ToolInputDigest.DIGEST_LENGTH
              + " 位 SHA-256 十六进制，当前长度 "
              + inputDigest.length());
    }
    if (idempotencyKey != null && !idempotencyKey.startsWith(ToolInputDigest.IDEMPOTENCY_PREFIX)) {
      throw new IllegalArgumentException(
          "idempotencyKey 必须以 " + ToolInputDigest.IDEMPOTENCY_PREFIX + " 开头：" + idempotencyKey);
    }
  }
}
