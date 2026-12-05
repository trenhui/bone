package com.bone.aiorch.domain.tool;

/**
 * 一次工具调用的结果（不含异常抛出：工具失败是正常返回值，不是控制流）。
 *
 * <p><b>为什么失败不用异常</b>：异常会丢掉「已执行到哪一步」「能不能重试」「谁拒绝的」这些信息，而编排器需要据此决定 重试 / 升级 /
 * 停等。异常只保留给契约或装配错误（编码缺陷），运行期失败一律走返回值。
 *
 * <p><b>非成功必须带说明</b>：不允许「静默失败」——没有 note 的失败会迫使调用方猜原因， 最终变成在生产日志里翻找的空转。
 */
public record ToolResult(ToolExecutionStatus status, String text, String evidenceRef, String note) {

  public ToolResult {
    if (status == null) {
      throw new IllegalArgumentException("status 不得为空");
    }
    if (status != ToolExecutionStatus.SUCCEEDED && (note == null || note.isBlank())) {
      throw new IllegalArgumentException("非成功结果必须带 note（禁静默失败）：status=" + status);
    }
  }

  /** 成功结果；{@code evidenceRef} 用于回放到产生它的那次调用（traceId / 文档指纹）。 */
  public static ToolResult succeeded(String text, String evidenceRef) {
    return new ToolResult(ToolExecutionStatus.SUCCEEDED, text, evidenceRef, null);
  }

  /** 工具自身报错。 */
  public static ToolResult failed(String note) {
    return new ToolResult(ToolExecutionStatus.FAILED, null, null, note);
  }

  /** 超时。 */
  public static ToolResult timeout(String note) {
    return new ToolResult(ToolExecutionStatus.TIMEOUT, null, null, note);
  }

  /** 授权被拒（重试无意义，必须升级或调整授权范围）。 */
  public static ToolResult denied(String note) {
    return new ToolResult(ToolExecutionStatus.DENIED, null, null, note);
  }

  /** 需人工批准，等待 HITL 裁决后恢复。 */
  public static ToolResult pendingApproval(String note) {
    return new ToolResult(ToolExecutionStatus.PENDING_APPROVAL, null, null, note);
  }

  /** 是否已有终态结论（false = 停等人工，需被恢复）。 */
  public boolean isTerminal() {
    return status.isTerminal();
  }
}
