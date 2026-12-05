package com.bone.aiorch.application;

/**
 * 工具调用审计出口（出站端口）。
 *
 * <p><b>为什么先做端口、后做持久化</b>：审计表需要 DDL（属 L3 审批），但「每次调用都有唯一审计出口」这件事不需要。
 * 端口先固化，当前实现落日志；表落地后替换实现即可，调用链一行不改——这正是「先定契约、再换实现」的用法。
 *
 * <p><b>失败不得影响主流程</b>：审计写失败不能把一次已经成功的工具调用变成失败（否则会诱发「为了让调用成功而关审计」）。 实现须自行吞掉异常并降级记录，调用方不做 try/catch。
 *
 * <p><b>「有端口」不等于「满足审计」</b>：因此端口显式声明 {@link #isDurable()}。日志实现返回 {@code false}， 记录在表里的实现返回 {@code
 * true}。验收与就绪检查都必须读这个值，而不是看「审计出口是否存在」—— 存在一个只写日志的出口，恰好是「看起来已审计」的最危险状态。
 */
@FunctionalInterface
public interface ToolCallAuditPort {

  /** 记录一次调用结论（含被拒与待批准）。 */
  void record(ToolCallAttempt attempt);

  /**
   * 审计是否持久化（可事后追溯）。
   *
   * <p>默认 {@code false}：新增实现必须显式声明「我确实落到可查询的存储」。默认给 {@code true} 的后果是 任何临时实现都能让就绪检查误判通过与审计已就位。
   */
  default boolean isDurable() {
    return false;
  }
}
