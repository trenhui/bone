package com.bone.aiorch.domain.tool;

/**
 * 工具执行的终态枚举。
 *
 * <p>业界常见做法是「成功/失败」二元，但 Agent 场景里的失败有四种互不相同的处置方式：重试（{@link #FAILED}）、 调短超时后重跑（{@link
 * #TIMEOUT}）、绝不重试并升级（{@link #DENIED}）、等人裁决（{@link #PENDING_APPROVAL}）。
 * 把它们压成一种，编排器只能靠异常文本猜——这正是「执行不可恢复」的起点。
 */
public enum ToolExecutionStatus {

  /** 正常返回，结果可被下游消费。 */
  SUCCEEDED(true),

  /** 工具自身报错（可重试与否由契约的 idempotent 决定）。 */
  FAILED(true),

  /** 超过契约 timeoutMs；幂等工具可重跑，非幂等工具只能升级。 */
  TIMEOUT(true),

  /** 授权/风险策略拒绝。重试无意义，必须升级或改授权范围。 */
  DENIED(true),

  /** 动作本身合法但需要人工批准，等待 HITL 裁决后恢复执行。 */
  PENDING_APPROVAL(false);

  private final boolean terminal;

  ToolExecutionStatus(boolean terminal) {
    this.terminal = terminal;
  }

  /** 本次调用是否已有终态结论（false 表示停在等待人工，需要被恢复）。 */
  public boolean isTerminal() {
    return terminal;
  }
}
