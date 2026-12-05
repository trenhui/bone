package com.bone.aiorch.domain.tool;

/**
 * 工具操作风险分级（能力契约的授权维度）。
 *
 * <p>五级语义与业界 Agent 治理实践对齐：Agent 可以「读、算、写草稿」，但不能「提交、签署、付款」。分级的作用不是描述工具，
 * 而是决定**谁有权调用它**——判据在执行器，不在提示词里。
 *
 * <p><b>为什么放在领域层而不是配置</b>：风险等级是工具的固有属性（一个付款工具永远是 R4），把它做成可配置项等于允许 运维把付款降级成
 * R0；一旦如此，任何一次配置误操作都会变成资金事故。
 *
 * <p><b>fail-closed</b>：未知编码一律抛异常，不返回默认值。静默默认 R0 会让新工具在没人确认风险的情况下直接可执行。
 */
public enum RiskLevel {

  /** 只读查询：合同、订单、供应商档案、政策。授权后执行。 */
  R0(true, false),

  /** 分析与分类：风险识别、异常检测。可自主执行，但必须记录证据。 */
  R1(true, false),

  /** 生成草稿：修改建议、比价草案。执行后必须人工确认才可保存。 */
  R2(true, false),

  /** 提交与发起：提交审查结论、发起审批。必须业务授权 + 流程检查。 */
  R3(false, true),

  /** 签署、付款、授标、银行账户变更、赔付。永不自动，必须人工显式授权。 */
  R4(false, true);

  private final boolean autonomous;
  private final boolean humanApprovalRequired;

  RiskLevel(boolean autonomous, boolean humanApprovalRequired) {
    this.autonomous = autonomous;
    this.humanApprovalRequired = humanApprovalRequired;
  }

  /** 是否允许 Agent 在授权范围内自主执行（无需逐次人工确认）。 */
  public boolean isAutonomous() {
    return autonomous;
  }

  /** 是否必须经人工/流程审批才能产生业务副作用。 */
  public boolean requiresHumanApproval() {
    return humanApprovalRequired;
  }

  /** 是否对 Agent 永久封闭（任何授权都不得放开）。 */
  public boolean isForbiddenToAgent() {
    return this == R4;
  }

  /**
   * 本等级是否落在授权上限之内（{@code ceiling} 为委托链给出的最高可执行等级）。
   *
   * <p>比较用声明顺序（R0 &lt; R1 &lt; R2 &lt; R3 &lt; R4），不做可配置映射：等级语义一旦可映射， 「把付款配成 R0」就成了合法的配置项。
   */
  public boolean within(RiskLevel ceiling) {
    if (ceiling == null) {
      return false;
    }
    return this.ordinal() <= ceiling.ordinal();
  }

  /**
   * 解析风险编码（{@code "R0"}..{@code "R4"}），大小写与空白容错。
   *
   * <p>缺失或非法输入抛 {@link IllegalArgumentException}：这是配置/契约错误，必须在装配期暴露，不能降级成 R0。
   */
  public static RiskLevel fromCode(String code) {
    if (code == null || code.isBlank()) {
      throw new IllegalArgumentException("riskLevel 不得为空（R0..R4，禁默认放行）");
    }
    String normalized = code.trim().toUpperCase(java.util.Locale.ROOT);
    for (RiskLevel level : values()) {
      if (level.name().equals(normalized)) {
        return level;
      }
    }
    throw new IllegalArgumentException("未知风险等级: " + code + "（合法值 R0..R4）");
  }
}
