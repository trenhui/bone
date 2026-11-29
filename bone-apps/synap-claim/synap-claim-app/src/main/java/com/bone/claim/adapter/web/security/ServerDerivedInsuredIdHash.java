package com.bone.claim.adapter.web.security;

import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.core.security.auth.CurrentOperator;
import java.util.HashMap;
import java.util.Map;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 报案入口的被保人假名化 ID 服务端解析（默认关闭）。
 *
 * <p>开启后（{@code bone.claim.insured-id-hash.enabled=true}），唯一可信身份是 {@link CurrentOperator}， 被保人 ID 从
 * {@code bone.claim.insured-id-hash.bindings.<userId>} 精确查表得到；请求体里的 {@code insuredIdHash} 退化为兼容校验位：
 * 不传或传一致值均可，传不一致值即拒绝。服务端值始终覆盖请求值。
 *
 * <p><b>为什么查表而不是直接哈希 userId</b>：现有保单快照沿用 {@code sha256("pk_tpa:"+cert_no)} 口径， 登录主体 ID
 * 与证件号没有可信映射；直接哈希 userId 不会命中保单名单，只会造成合法报案被拒。绑定表须由可信配置源维护； 未登记主体一律
 * fail-closed。历史口径迁移完成前保持开关关闭，旧渠道行为不变。
 */
@Component
@ConfigurationProperties(prefix = "bone.claim.insured-id-hash")
@Getter
@Setter
public class ServerDerivedInsuredIdHash {

  /** 默认关闭：保留旧渠道从请求体传被保人标识的行为。 */
  private boolean enabled;

  /** 已验签登录主体 ID → 服务端假名化被保人 ID；只能来自可信配置源，绝不来自请求体。 */
  private Map<String, String> bindings = new HashMap<>();

  /**
   * 解析本请求的被保人假名化 ID。
   *
   * @param clientSuppliedHash 请求体携带的兼容值（可空）
   * @return 服务端权威值；开关关闭时返回原请求值
   */
  public String resolve(String clientSuppliedHash) {
    if (!enabled) {
      return clientSuppliedHash;
    }
    String subject = CurrentOperator.requireId();
    String trusted = trimToNull(bindings.get(subject));
    if (trusted == null) {
      throw ClaimErrors.of(ClaimErrorCodes.SC_CLAIM_INSURED_BINDING_MISSING, "当前登录主体未登记被保人绑定");
    }
    String supplied = trimToNull(clientSuppliedHash);
    if (supplied != null && !supplied.equals(trusted)) {
      throw ClaimErrors.of(
          ClaimErrorCodes.SC_CLAIM_INSURED_HASH_CLIENT_CONFLICT, "请求携带的被保人标识与当前登录主体不一致");
    }
    return trusted;
  }

  private static String trimToNull(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }
}
