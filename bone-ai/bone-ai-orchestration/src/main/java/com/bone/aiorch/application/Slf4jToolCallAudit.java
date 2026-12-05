package com.bone.aiorch.application;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 审计出口的日志实现（表落地前的过渡形态，非「已完成审计」）。
 *
 * <p>DENIED 走 WARN：越权尝试是安全信号，混在 INFO 里会被淹没；成功走 INFO 便于按 traceId 关联。 日志只输出「谁 / 调了什么 / 结论 / 耗时 /
 * 为什么拒」，不输出入参原文（含证件号与金额）——需要证明「当时用的哪份入参」时比对 {@code digest} 前缀即可。
 *
 * <p><b>没有持久化 = 不满足审计要求</b>：本实现只能证明「链路留了口子」，不能证明「事后可追溯」。 验收口径必须是替换成表实现之后才算通过，禁止以「日志里能搜到」作为交付证据。
 */
public class Slf4jToolCallAudit implements ToolCallAuditPort {

  private static final Logger log = LoggerFactory.getLogger(Slf4jToolCallAudit.class);

  /** 日志里省略指纹前 16 位即可区分调用：完整 64 位留给审计表，避免日志膨胀。 */
  private static final int DIGEST_LOG_CHARS = 16;

  @Override
  public boolean isDurable() {
    // 显式返回 false：日志会滚动、不可对账、不可按结构化字段查询，不能当作审计存储。
    return false;
  }

  @Override
  public void record(ToolCallAttempt attempt) {
    try {
      String digest =
          attempt.inputDigest() == null
              ? "-"
              : attempt.inputDigest().substring(0, DIGEST_LOG_CHARS);
      if (attempt.status() == com.bone.aiorch.domain.tool.ToolExecutionStatus.DENIED) {
        log.warn(
            "工具调用被拒 tool={} caller={} trace={} digest={} idem={} note={}",
            attempt.toolKey(),
            attempt.callerTag(),
            attempt.traceId(),
            digest,
            attempt.idempotencyKey(),
            attempt.note());
      } else {
        log.info(
            "工具调用 tool={} caller={} trace={} status={} digest={} idem={} cost={}ms note={}",
            attempt.toolKey(),
            attempt.callerTag(),
            attempt.traceId(),
            attempt.status(),
            digest,
            attempt.idempotencyKey(),
            attempt.durationMs(),
            attempt.note());
      }
    } catch (RuntimeException e) {
      // 审计失败不得反噬主流程：否则运维为了「让调用成功」会直接关掉审计，比缺失更糟。
      log.error("工具调用审计写日志失败 tool={} trace={}", attempt.toolKey(), attempt.traceId());
    }
  }
}
