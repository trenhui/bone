package com.bone.aiorch.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.bone.aiorch.application.ToolExecutionApplicationService;
import com.bone.aiorch.domain.tool.RiskLevel;
import com.bone.aiorch.domain.tool.ToolCaller;
import com.bone.aiorch.domain.tool.ToolExecutionStatus;
import com.bone.aiorch.domain.tool.ToolResult;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/**
 * 装配级守卫：工具执行闸门必须「无条件存在」，且空注册表时仍然拒绝调用。
 *
 * <p>这条测试针对的是一类真实事故形态：有人为了让启动更「干净」给执行器加 {@code @ConditionalOnBean}， 于是缺一个上游 Bean
 * 时闸门静默消失——系统照常启动、调用照常成功，治理却整条失效，且没有任何报错。 用装配测试把它钉死，比在文档里写「不得条件装配」有效。
 */
class OrchestrationAutoConfigurationTest {

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner()
          .withConfiguration(AutoConfigurations.of(OrchestrationAutoConfiguration.class));

  @Test
  void tool_execution_service_is_assembled_without_any_upstream_bean() {
    runner.run(
        context -> {
          assertThat(context).hasNotFailed().hasSingleBean(ToolExecutionApplicationService.class);
          // 规则/网关门面缺失时，编排服务本就不该装配；但闸门必须在——两者的装配条件不能绑在一起。
          assertThat(context).doesNotHaveBean("orchestrationService");
        });
  }

  @Test
  void empty_registry_still_denies_instead_of_degrading_to_no_gate() {
    runner.run(
        context -> {
          ToolExecutionApplicationService service =
              context.getBean(ToolExecutionApplicationService.class);
          assertThat(service.contracts()).isEmpty();

          ToolResult result =
              service.invoke(
                  "payment.release",
                  "1.0.0",
                  "{\"id\":\"p1\"}",
                  new ToolCaller("u1", "agent-claim", "tenant-a", RiskLevel.R4),
                  "trace-asm-1");

          assertThat(result.status()).isEqualTo(ToolExecutionStatus.DENIED);
          assertThat(result.note()).contains("未在注册表");
        });
  }
}
