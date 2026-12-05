package com.bone.aiorch.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

/**
 * 入参指纹与幂等键：这里盯的是「同一个语义的入参只能有一种指纹」。
 *
 * <p>指纹一旦随空白或键序漂移，幂等去重就永远失效（重试会被当成新动作重复执行），而这在测试里看不出来、 在生产上只表现为「偶发重复付款」。所以规范化必须由用例钉住，而不是靠注释承诺。
 */
class ToolInputDigestTest {

  @Test
  void digest_is_64_hex_chars() {
    assertThat(ToolInputDigest.digestOf("{\"id\":\"c1\"}")).hasSize(64).matches("[0-9a-f]{64}");
  }

  @Test
  void digest_ignores_key_order_and_whitespace() {
    String compact = ToolInputDigest.digestOf("{\"a\":1,\"b\":2}");
    String spaced = ToolInputDigest.digestOf("{ \"b\": 2,\n  \"a\": 1 }");

    assertThat(spaced).isEqualTo(compact);
  }

  @Test
  void digest_ignores_key_order_in_nested_objects() {
    assertThat(ToolInputDigest.digestOf("{\"po\":{\"x\":1,\"y\":2}}"))
        .isEqualTo(ToolInputDigest.digestOf("{\"po\":{\"y\":2,\"x\":1}}"));
  }

  @Test
  void digest_keeps_array_order_because_order_is_business_meaning() {
    // 明细行顺序在采购/理赔里是有语义的（先收货后发票 vs 反过来），排序会掩盖错误。
    assertThat(ToolInputDigest.digestOf("{\"lines\":[1,2]}"))
        .isNotEqualTo(ToolInputDigest.digestOf("{\"lines\":[2,1]}"));
  }

  @Test
  void digest_changes_when_value_changes() {
    assertThat(ToolInputDigest.digestOf("{\"amount\":100}"))
        .isNotEqualTo(ToolInputDigest.digestOf("{\"amount\":101}"));
  }

  @Test
  void digest_of_null_input_is_null_not_a_fake_empty_document() {
    // null 表示「调用方未提供入参」；伪造成空文档指纹会让「没传参」与「传了 {}」在审计里无法区分。
    assertThat(ToolInputDigest.digestOf(null)).isNull();
  }

  @Test
  void non_json_input_still_gets_a_stable_digest() {
    // schema 校验之前就被拒的调用可能根本不是 JSON：仍要留指纹，但不能因此抛异常盖掉「拒绝」这个结论。
    assertThat(ToolInputDigest.digestOf("  not-json  "))
        .isEqualTo(ToolInputDigest.digestOf("not-json"));
  }

  @Test
  void idempotency_key_is_bounded_and_prefixed() {
    String key =
        ToolInputDigest.idempotencyKey(
            "po.draft.create@1.0.0", "t1:u1:agent-claim", "{\"id\":\"p1\"}");

    assertThat(key).startsWith(ToolInputDigest.IDEMPOTENCY_PREFIX).hasSize(35);
    // 落表列宽是 varchar(64)：键在这里就必须封顶，否则真库联调才暴露长度溢出。
    assertThat(key.length()).isLessThanOrEqualTo(64);
  }

  @Test
  void idempotency_key_is_stable_across_input_formatting() {
    String a =
        ToolInputDigest.idempotencyKey("po.draft.create@1.0.0", "t1:u1:a", "{\"a\":1,\"b\":2}");
    String b =
        ToolInputDigest.idempotencyKey("po.draft.create@1.0.0", "t1:u1:a", "{ \"b\":2, \"a\":1 }");

    assertThat(b).isEqualTo(a);
  }

  @Test
  void idempotency_key_separates_tool_caller_and_version() {
    String base =
        ToolInputDigest.idempotencyKey("po.draft.create@1.0.0", "t1:u1:a", "{\"id\":\"p1\"}");

    assertThat(
            ToolInputDigest.idempotencyKey("po.draft.create@1.0.1", "t1:u1:a", "{\"id\":\"p1\"}"))
        .isNotEqualTo(base);
    assertThat(
            ToolInputDigest.idempotencyKey("po.draft.create@1.0.0", "t1:u2:a", "{\"id\":\"p1\"}"))
        .isNotEqualTo(base);
    assertThat(
            ToolInputDigest.idempotencyKey("po.draft.create@1.0.0", "t1:u1:a", "{\"id\":\"p2\"}"))
        .isNotEqualTo(base);
  }

  @Test
  void idempotency_key_rejects_missing_identity() {
    assertThatThrownBy(() -> ToolInputDigest.idempotencyKey(" ", "t1:u1:a", "{}"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("toolKey");
    assertThatThrownBy(() -> ToolInputDigest.idempotencyKey("po.draft.create@1.0.0", "", "{}"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("callerTag");
  }
}
