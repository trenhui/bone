package com.bone.aiorch.domain.tool;

/**
 * 工具能力契约（Agent 与业务能力之间唯一的调用面）。
 *
 * <p>契约回答四个问题：这个工具<b>做什么</b>（description）、<b>收什么还什么</b>（in/outSchema）、
 * <b>有多危险</b>（riskLevel）、<b>能不能重试</b>（idempotent + timeoutMs）。缺任何一项，调用都不可审计： 没有 schema
 * 就无法校验模型输出，没有风险等级就无法授权，没有幂等键就无法安全重试。
 *
 * <p><b>为什么 schema 用 JSON 文本而不建类型</b>：本模块是「库形态、零 DDL」的领域模块，工具描述来自各业务应用，
 * 类型化会在这里引入对业务模型的依赖（领域层反向依赖应用层）。校验发生在执行器侧，领域只负责声明完整性。
 *
 * <p><b>构造即校验</b>：契约是装配期产物，任何缺项都应在启动/注册时暴露，而不是等到模型真的调了它才失败。
 */
public record ToolContract(
    String name,
    String version,
    String description,
    RiskLevel riskLevel,
    boolean idempotent,
    long timeoutMs,
    String inputSchema,
    String outputSchema) {

  /** 单次工具执行的超时上限：超时是保护而非配置自由项，长任务应拆成可检查点的步骤。 */
  public static final long MAX_TIMEOUT_MS = 60_000L;

  /**
   * 必须 R4 的动词（工具名最后一段，小写比较）：签署、付款、授标、退款、转账、作废。
   *
   * <p>只按<b>最后一段动词</b>判定，所以 {@code payment.status.get} 这类读工具不受影响——被拦的是
   * 「名字明确是执行动作、等级却更低」的契约，而不是含敏感词的读操作。
   */
  private static final java.util.Set<String> R4_ONLY_ACTIONS =
      java.util.Set.of(
          "sign",
          "pay",
          "payment",
          "payout",
          "disburse",
          "transfer",
          "refund",
          "award",
          "settle",
          "settlement",
          "void");

  /** 至少 R3 的动词：释放冻结 / 放款等有资金后果、但存在合法流程化场景的动作。 */
  private static final java.util.Set<String> R3_MIN_ACTIONS = java.util.Set.of("release");

  public ToolContract {
    name = requireText(name, "name");
    version = requireText(version, "version");
    description = requireText(description, "description");
    inputSchema = requireText(inputSchema, "inputSchema");
    outputSchema = requireText(outputSchema, "outputSchema");
    if (riskLevel == null) {
      throw new IllegalArgumentException("riskLevel 不得为空：无风险等级的工具不得进入注册表");
    }
    if (timeoutMs <= 0) {
      throw new IllegalArgumentException(
          "timeoutMs 必须为正数，当前 " + timeoutMs + "：超时为 0 会让调用立即失败或永不超时");
    }
    if (timeoutMs > MAX_TIMEOUT_MS) {
      throw new IllegalArgumentException(
          "timeoutMs 超过上限 " + MAX_TIMEOUT_MS + "，当前 " + timeoutMs + "：长耗时操作应拆成可检查点的多个工具");
    }
    if (name.contains("@")) {
      throw new IllegalArgumentException("name 不得包含 '@'，它是 name@version 的分隔符：" + name);
    }
    ensureSensitiveActionNotDowngraded(name, riskLevel);
  }

  /**
   * 资金与责任动作的「登记期降级」拦截。
   *
   * <p>为什么值得用命名判据：这类错误一旦发生，代价不可逆（一次误签/误付），而靠 review 人工记住 「付款工具一律
   * R4」在几十个工具规模下必然失守。误拦的代价只是改名或升等级，两者不对称，因此选择 fail-closed。
   */
  private static void ensureSensitiveActionNotDowngraded(String name, RiskLevel level) {
    String action = actionSuffix(name);
    if (action == null) {
      return;
    }
    if (R4_ONLY_ACTIONS.contains(action) && level != RiskLevel.R4) {
      throw new IllegalArgumentException(
          "工具 "
              + name
              + " 的动词是 "
              + action
              + "（签署/付款/授标类资金动作），却被登记为 "
              + level
              + "：此类动作必须 R4（永不可由 Agent 执行）。若它其实只是查询，请改用 `get/list/status` 命名");
    }
    if (R3_MIN_ACTIONS.contains(action) && level.ordinal() < RiskLevel.R3.ordinal()) {
      throw new IllegalArgumentException(
          "工具 " + name + " 的动词是 " + action + "（有资金后果的动作），却被登记为 " + level + "：至少 R3（需人工审批），不得自动执行");
    }
  }

  /** 取工具名最后一段动词（{@code payment.release} → {@code release}）；无分隔符时返回 null。 */
  private static String actionSuffix(String name) {
    int separator = name.lastIndexOf('.');
    if (separator < 0 || separator == name.length() - 1) {
      return null;
    }
    return name.substring(separator + 1).toLowerCase(java.util.Locale.ROOT);
  }

  /** 注册键（同一 name 的不同 version 是两个独立工具，不互相覆盖）。 */
  public String key() {
    return name + "@" + version;
  }

  /** Agent 是否可能调用到此工具（R4 永久封闭，返回 false）。 */
  public boolean agentCallable() {
    return !riskLevel.isForbiddenToAgent();
  }

  private static String requireText(String value, String field) {
    if (value == null || value.isBlank()) {
      throw new IllegalArgumentException(field + " 不得为空：契约缺项会让调用无法校验");
    }
    return value;
  }
}
