package com.bone.claim.adapter.web.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bone.claim.common.ClaimErrorCodes;
import com.bone.core.exception.BizException;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.security.core.context.SecurityContextHolder;

class ServerDerivedInsuredIdHashTest {

  private ServerDerivedInsuredIdHash resolver;

  @BeforeEach
  void setUp() {
    SecurityContextHolder.clearContext();
    MDC.clear();
    resolver = new ServerDerivedInsuredIdHash();
  }

  @AfterEach
  void tearDown() {
    MDC.clear();
    SecurityContextHolder.clearContext();
  }

  @Test
  @DisplayName("配置键可绑定：application.yml 声明的开关与 bindings.<userId> 真实生效")
  void bindsFromConfigurationKeys() {
    Map<String, Object> props =
        Map.of(
            "bone.claim.insured-id-hash.enabled",
            "true",
            "bone.claim.insured-id-hash.bindings.user-1",
            "trusted-hash");
    ServerDerivedInsuredIdHash bound =
        new Binder(new MapConfigurationPropertySource(props))
            .bind("bone.claim.insured-id-hash", ServerDerivedInsuredIdHash.class)
            .get();
    MDC.put("userId", "user-1");

    assertThat(bound.isEnabled()).isTrue();
    assertThat(bound.resolve(null)).isEqualTo("trusted-hash");
  }

  @Test
  @DisplayName("开关默认关闭：旧渠道请求体传值原样透传，不要求登录主体绑定")
  void disabledKeepsLegacyClientValue() {
    assertThat(resolver.isEnabled()).isFalse();
    assertThat(resolver.resolve("legacy-hash")).isEqualTo("legacy-hash");
  }

  @Test
  @DisplayName("开关开启且客户端不传：按已验签登录主体查绑定，返回服务端权威值")
  void enabledDerivesFromCurrentOperator() {
    MDC.put("userId", "user-1");
    resolver.setEnabled(true);
    resolver.setBindings(Map.of("user-1", "trusted-hash"));

    assertThat(resolver.resolve(null)).isEqualTo("trusted-hash");
  }

  @Test
  @DisplayName("开关开启且客户端传一致值：作为校验位接受，但落库仍用服务端值")
  void enabledAcceptsMatchingClientChecksum() {
    MDC.put("userId", "user-1");
    resolver.setEnabled(true);
    resolver.setBindings(Map.of("user-1", "trusted-hash"));

    assertThat(resolver.resolve("trusted-hash")).isEqualTo("trusted-hash");
  }

  @Test
  @DisplayName("开关开启且客户端传冲突值：拒绝覆盖身份派生结果")
  void enabledRejectsClientConflict() {
    MDC.put("userId", "user-1");
    resolver.setEnabled(true);
    resolver.setBindings(Map.of("user-1", "trusted-hash"));

    assertThatThrownBy(() -> resolver.resolve("someone-else"))
        .isInstanceOf(BizException.class)
        .extracting(e -> ((BizException) e).getErrorCode())
        .isEqualTo(ClaimErrorCodes.SC_CLAIM_INSURED_HASH_CLIENT_CONFLICT);
  }

  @Test
  @DisplayName("开关开启但登录主体无绑定：fail-closed，不退回请求体值")
  void enabledRejectsMissingBinding() {
    MDC.put("userId", "unbound-user");
    resolver.setEnabled(true);
    resolver.setBindings(Map.of("user-1", "trusted-hash"));

    assertThatThrownBy(() -> resolver.resolve("client-hash"))
        .isInstanceOf(BizException.class)
        .extracting(e -> ((BizException) e).getErrorCode())
        .isEqualTo(ClaimErrorCodes.SC_CLAIM_INSURED_BINDING_MISSING);
  }

  @Test
  @DisplayName("开关开启但未认证：CurrentOperator 抛错，不能匿名派生")
  void enabledRequiresAuthenticatedOperator() {
    resolver.setEnabled(true);
    resolver.setBindings(Map.of("user-1", "trusted-hash"));

    assertThatThrownBy(() -> resolver.resolve(null)).isInstanceOf(IllegalStateException.class);
  }
}
