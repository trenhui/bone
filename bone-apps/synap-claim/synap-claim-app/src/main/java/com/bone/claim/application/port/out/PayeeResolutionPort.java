package com.bone.claim.application.port.out;

import com.bone.claim.domain.model.stakeholder.PayeePolicy;

/**
 * 收款人策略读取端口（租户级配置）。
 *
 * <p><b>为什么是端口</b>：资金应用服务只关心「这个租户按什么顺序选收款人」，不关心顺序存在哪张表、 JSON 怎么解析。 未来口径改由配置中心下发时只换适配器，建单逻辑不动。
 *
 * <p><b>契约</b>：实现方永不返回 null、永不抛出——与 {@link TriageLimitsPort} 同款， 配置读取/解析失败一律回落 {@link
 * PayeePolicy#defaults()}，把「配置坏了」与「出金失败」分开。
 */
@FunctionalInterface
public interface PayeeResolutionPort {

  /** 某租户生效的收款人决议策略。 */
  PayeePolicy payeePolicy(long tenantId);
}
