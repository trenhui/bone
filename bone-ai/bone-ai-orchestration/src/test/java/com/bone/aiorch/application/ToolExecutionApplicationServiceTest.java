package com.bone.aiorch.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bone.aiorch.domain.tool.RiskLevel;
import com.bone.aiorch.domain.tool.ToolCaller;
import com.bone.aiorch.domain.tool.ToolContract;
import com.bone.aiorch.domain.tool.ToolExecutionStatus;
import com.bone.aiorch.domain.tool.ToolResult;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * 工具执行闸门：四条硬约束的可执行证据。
 *
 * <p>这些用例盯的不是「能不能调通」，而是「不该发生的调用有没有被结构挡住」——越权、未注册、R3 自动执行、 超时后被视为成功，任何一条漏掉，Agent 治理就只剩提示词。
 */
class ToolExecutionApplicationServiceTest {

  private final List<ToolCallAttempt> attempts = new CopyOnWriteArrayList<>();
  private final ExecutorService executor = Executors.newCachedThreadPool();
  private final ToolExecutionApplicationService service =
      new ToolExecutionApplicationService(attempts::add, executor);

  @AfterEach
  void tearDown() {
    service.close();
    executor.shutdownNow();
  }

  private static ToolContract contract(
      String name, RiskLevel level, boolean idempotent, long timeoutMs) {
    return new ToolContract(
        name,
        "1.0.0",
        "测试工具",
        level,
        idempotent,
        timeoutMs,
        "{\"type\":\"object\",\"required\":[\"id\"],\"properties\":{\"id\":{\"type\":\"string\"}}}",
        "{\"type\":\"object\"}");
  }

  private static ToolCaller caller(RiskLevel ceiling) {
    return new ToolCaller("u1", "agent-claim", "7", ceiling);
  }

  @Test
  void registers_and_exposes_tool_surface() {
    service.register(
        contract("contract.get", RiskLevel.R0, true, 1000),
        call -> ToolResult.succeeded("ok", null));
    service.register(
        contract("contract.sign", RiskLevel.R4, false, 1000),
        call -> ToolResult.succeeded("ok", null));

    assertThat(service.contracts()).hasSize(2);
    // R4 保留在清单里（人可读），但不得出现在 Agent 可调用面
    assertThat(service.agentCallableContracts())
        .extracting(ToolContract::name)
        .containsExactly("contract.get");
  }

  @Test
  void rejects_unregistered_tool_as_denied_not_exception() {
    ToolResult result =
        service.invoke("nope", "1.0.0", "{\"id\":\"c1\"}", caller(RiskLevel.R4), "t-1");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.DENIED);
    assertThat(result.note()).contains("未在注册表");
    assertThat(attempts).hasSize(1);
    assertThat(attempts.get(0).status()).isEqualTo(ToolExecutionStatus.DENIED);
  }

  @Test
  void denies_r4_even_when_delegation_ceiling_is_r4() {
    AtomicBoolean invoked = new AtomicBoolean(false);
    service.register(
        contract("contract.sign", RiskLevel.R4, false, 1000),
        call -> {
          invoked.set(true);
          return ToolResult.succeeded("signed", null);
        });

    ToolResult result =
        service.invoke("contract.sign", "1.0.0", "{\"id\":\"c1\"}", caller(RiskLevel.R4), "t-2");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.DENIED);
    assertThat(invoked).isFalse();
  }

  @Test
  void denies_tool_above_delegation_ceiling() {
    service.register(
        contract("po.draft.create", RiskLevel.R2, false, 1000),
        call -> ToolResult.succeeded("draft", null));

    ToolResult result =
        service.invoke("po.draft.create", "1.0.0", "{\"id\":\"p1\"}", caller(RiskLevel.R1), "t-3");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.DENIED);
    assertThat(result.note()).contains("授权不足").contains("委托上限");
  }

  @Test
  void r3_is_suspended_for_approval_and_never_executed() {
    AtomicBoolean invoked = new AtomicBoolean(false);
    service.register(
        contract("contract.review.submit", RiskLevel.R3, false, 1000),
        call -> {
          invoked.set(true);
          return ToolResult.succeeded("submitted", null);
        });

    ToolResult result =
        service.invoke(
            "contract.review.submit", "1.0.0", "{\"id\":\"c1\"}", caller(RiskLevel.R3), "t-4");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.PENDING_APPROVAL);
    // 关键：模型不能靠一次工具调用把「提交审查结论」变成既成事实
    assertThat(invoked).isFalse();
    assertThat(result.isTerminal()).isFalse();
  }

  @Test
  void rejects_input_missing_required_field() {
    service.register(
        contract("contract.get", RiskLevel.R0, true, 1000),
        call -> ToolResult.succeeded("ok", null));

    ToolResult result = service.invoke("contract.get", "1.0.0", "{}", caller(RiskLevel.R0), "t-5");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.FAILED);
    assertThat(result.note()).contains("必填字段").contains("id");
  }

  @Test
  void rejects_input_with_wrong_type() {
    service.register(
        contract("contract.get", RiskLevel.R0, true, 1000),
        call -> ToolResult.succeeded("ok", null));

    ToolResult result =
        service.invoke("contract.get", "1.0.0", "{\"id\":123}", caller(RiskLevel.R0), "t-6");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.FAILED);
    assertThat(result.note()).contains("类型不符");
  }

  @Test
  void rejects_truncated_json_input() {
    service.register(
        contract("contract.get", RiskLevel.R0, true, 1000),
        call -> ToolResult.succeeded("ok", null));

    ToolResult result =
        service.invoke("contract.get", "1.0.0", "{\"id\":\"c1\"", caller(RiskLevel.R0), "t-7");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.FAILED);
    assertThat(result.note()).contains("不是合法 JSON");
  }

  @Test
  void executes_authorized_tool_and_returns_result() {
    service.register(
        contract("contract.get", RiskLevel.R0, true, 1000),
        call -> ToolResult.succeeded("{\"title\":\"框架合同\"}", "doc:sha256:abc"));

    ToolResult result =
        service.invoke("contract.get", "1.0.0", "{\"id\":\"c1\"}", caller(RiskLevel.R0), "t-8");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.SUCCEEDED);
    assertThat(result.text()).contains("框架合同");
    assertThat(result.evidenceRef()).isEqualTo("doc:sha256:abc");
    assertThat(attempts).hasSize(1);
    assertThat(attempts.get(0).status()).isEqualTo(ToolExecutionStatus.SUCCEEDED);
  }

  @Test
  void converts_handler_exception_to_failed_without_breaking_chain() {
    service.register(
        contract("contract.get", RiskLevel.R0, true, 1000),
        call -> {
          throw new IllegalStateException("下游超时");
        });

    ToolResult result =
        service.invoke("contract.get", "1.0.0", "{\"id\":\"c1\"}", caller(RiskLevel.R0), "t-9");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.FAILED);
    assertThat(result.note()).contains("IllegalStateException");
  }

  @Test
  void times_out_per_contract_and_marks_non_idempotent_as_unknown() {
    service.register(
        contract("po.draft.create", RiskLevel.R2, false, 60),
        call -> {
          try {
            Thread.sleep(800);
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          }
          return ToolResult.succeeded("released", null);
        });

    ToolResult result =
        service.invoke("po.draft.create", "1.0.0", "{\"id\":\"p1\"}", caller(RiskLevel.R2), "t-10");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.TIMEOUT);
    assertThat(result.note()).contains("禁止自动重试");
  }

  @Test
  void duplicate_registration_is_rejected() {
    service.register(
        contract("contract.get", RiskLevel.R0, true, 1000),
        call -> ToolResult.succeeded("ok", null));

    assertThatThrownBy(
            () ->
                service.register(
                    contract("contract.get", RiskLevel.R0, true, 1000),
                    call -> ToolResult.succeeded("ok2", null)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("重复注册");
  }

  @Test
  void schema_with_unsupported_type_is_rejected_at_registration() {
    ToolContract bad =
        new ToolContract(
            "contract.bad",
            "1.0.0",
            "坏契约",
            RiskLevel.R0,
            true,
            1000,
            "{\"type\":\"object\",\"properties\":{\"id\":{\"type\":\"uuid\"}}}",
            "{\"type\":\"object\"}");

    assertThatThrownBy(() -> service.register(bad, call -> ToolResult.succeeded("ok", null)))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("不支持的 type");
    // 注册失败不得留下半条契约
    assertThat(service.contracts()).isEmpty();
  }

  @Test
  void schema_validator_rejects_unknown_field_when_additional_properties_false() {
    ToolSchemaValidator validator =
        ToolSchemaValidator.compile(
            "{\"type\":\"object\",\"properties\":{\"id\":{\"type\":\"string\"}},"
                + "\"additionalProperties\":false}",
            "contract.get@1.0.0");

    assertThat(validator.violation("{\"id\":\"c1\",\"name\":\"x\"")).isPresent();
    assertThat(validator.violation("{\"id\":\"c1\"}")).isEmpty();
  }

  @Test
  void denied_call_still_records_input_fingerprint_and_idempotency_key() {
    // 越权尝试的价值在于「他带着什么参数来敲门」：只记「被拒」不记指纹，事后无法区分反复试探与误调用。
    ToolResult result =
        service.invoke(
            "contract.sign", "1.0.0", "{ \"b\": 2, \"a\": 1 }", caller(RiskLevel.R2), "t-11");

    assertThat(result.status()).isEqualTo(ToolExecutionStatus.DENIED);
    ToolCallAttempt attempt = attempts.get(0);
    assertThat(attempt.inputDigest())
        .hasSize(64)
        .isEqualTo(ToolInputDigest.digestOf("{\"a\":1,\"b\":2}"));
    assertThat(attempt.idempotencyKey()).startsWith(ToolInputDigest.IDEMPOTENCY_PREFIX);
  }

  @Test
  void executed_call_sees_the_same_idempotency_key_that_audit_records() {
    // 契约只声明「可重试」，幂等键才让重试可执行：实现侧拿到的键必须与审计记录的键一致，否则对不上账。
    List<String> seen = new CopyOnWriteArrayList<>();
    service.register(
        contract("po.draft.create", RiskLevel.R2, true, 1000),
        call -> {
          seen.add(call.idempotencyKey());
          return ToolResult.succeeded("draft", null);
        });

    service.invoke("po.draft.create", "1.0.0", "{\"id\":\"p1\"}", caller(RiskLevel.R2), "t-12");

    assertThat(seen).hasSize(1);
    assertThat(seen.get(0)).isEqualTo(attempts.get(0).idempotencyKey());
  }

  @Test
  void audit_is_reported_as_non_durable_when_it_only_writes_logs() {
    // 「有审计出口」与「审计可追溯」是两件事：前者存在不代表后者成立，验收必须读 isDurable。
    assertThat(service.auditDurable()).isFalse();
    // 默认实现（无参构造）也必须是同一结论，避免「生产用默认实现所以静默降级」
    try (ToolExecutionApplicationService defaultAudit = new ToolExecutionApplicationService()) {
      assertThat(defaultAudit.auditDurable()).isFalse();
    }
    assertThat(new Slf4jToolCallAudit().isDurable()).isFalse();
  }

  @Test
  void audit_is_reported_as_durable_when_backed_by_queryable_storage() {
    ToolExecutionApplicationService durable =
        new ToolExecutionApplicationService(
            new ToolCallAuditPort() {
              @Override
              public void record(ToolCallAttempt attempt) {
                attempts.add(attempt);
              }

              @Override
              public boolean isDurable() {
                return true;
              }
            },
            executor);

    assertThat(durable.auditDurable()).isTrue();
    durable.close();
  }
}
