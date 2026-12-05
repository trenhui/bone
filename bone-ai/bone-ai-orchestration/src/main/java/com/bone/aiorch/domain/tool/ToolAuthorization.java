package com.bone.aiorch.domain.tool;

/**
 * 工具授权的纯判定（不查库、不读上下文、不依赖框架）。
 *
 * <p><b>唯一规则</b>：Agent 的实际权限 = min(工具风险等级要求, 委托链给出的等级上限)，且 R4 恒不可由 Agent 执行。 因此「用户降权后 Agent
 * 仍能操作」这件事在结构上不可能发生：等级上限来自当次委托，而不是某次登录时缓存的角色。
 *
 * <p><b>为什么判定放领域、数据放上层</b>：委托上限怎么算（用户角色、数据范围、租户）属于 IAM； 但「能不能调」是纯函数，放在这里可以被穷举测试，不需要起容器。
 */
public final class ToolAuthorization {

  private ToolAuthorization() {}

  /**
   * 是否允许执行。
   *
   * <p>上限缺失（{@code ceiling == null}）一律拒绝：没有委托就没有授权，不能回退成「默认允许」。
   */
  public static boolean permits(ToolContract contract, RiskLevel ceiling) {
    if (contract == null) {
      return false;
    }
    if (contract.riskLevel().isForbiddenToAgent()) {
      return false;
    }
    return contract.riskLevel().within(ceiling);
  }

  /**
   * 断言可执行，否则抛出（错误信息含后果，便于定位是策略问题还是委托问题）。
   *
   * @throws IllegalStateException 拒绝执行
   */
  public static void ensure(ToolContract contract, RiskLevel ceiling) {
    if (contract == null) {
      throw new IllegalArgumentException("contract 不得为空");
    }
    if (contract.riskLevel().isForbiddenToAgent()) {
      throw new IllegalStateException(
          "R4 工具对 Agent 永久封闭: " + contract.key() + "（签署/付款/授标/赔付类操作必须人工显式授权，任何委托都不得放开）");
    }
    if (!contract.riskLevel().within(ceiling)) {
      throw new IllegalStateException(
          "工具风险等级高于委托上限: "
              + contract.key()
              + " 为 "
              + contract.riskLevel()
              + "，当前委托上限 "
              + ceiling
              + "（需升级审批或扩大委托范围，重试无效）");
    }
  }
}
