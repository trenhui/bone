package com.bone.procurement.fulfillment.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import com.bone.procurement.fulfillment.domain.port.FinanceAclPort;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/** Finance ACL 条件装配 TDD：默认 fail-closed 桩；显式开启且配置密钥后才启用验签适配器。 */
class FinanceAclWiringTest {

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner()
          .withUserConfiguration(FailClosedAclAdapters.FinanceStub.class, FinanceAclAdapter.class);

  @Test
  void defaultUsesFailClosedStub() {
    runner.run(
        ctx -> {
          assertThat(ctx).hasSingleBean(FinanceAclPort.class);
          assertThat(ctx.getBean(FinanceAclPort.class))
              .isInstanceOf(FailClosedAclAdapters.FinanceStub.class);
          assertThat(ctx.getBean(FinanceAclPort.class).isAvailable()).isFalse();
        });
  }

  @Test
  void enabledWithSecretUsesAdapter() {
    runner
        .withPropertyValues(
            "bone.procurement.finance-acl.enabled=true",
            "bone.procurement.finance-acl.secret=test-secret")
        .run(
            ctx -> {
              assertThat(ctx).hasSingleBean(FinanceAclPort.class);
              assertThat(ctx.getBean(FinanceAclPort.class)).isInstanceOf(FinanceAclAdapter.class);
              assertThat(ctx.getBean(FinanceAclPort.class).isAvailable()).isTrue();
            });
  }

  @Test
  void enabledWithoutSecretIsUnavailable() {
    runner
        .withPropertyValues("bone.procurement.finance-acl.enabled=true")
        .run(
            ctx -> {
              assertThat(ctx).hasSingleBean(FinanceAclPort.class);
              assertThat(ctx.getBean(FinanceAclPort.class).isAvailable()).isFalse();
            });
  }
}
