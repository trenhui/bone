package com.bone.aiorch.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;

/**
 * 入参指纹与幂等键：审计留「指纹」不留原文，重试按「幂等键」去重。
 *
 * <p><b>为什么审计不存入参原文</b>：工具入参里常有证件号、银行账号、合同金额与报价。审计要回答的是
 * 「谁在何时调了什么、结论是什么、为什么被拒」；原文留在业务证据链里，这里只需一个能证明「当时用的就是这份入参」 的指纹——既可用作去重，也不会把敏感原文复制到日志与审计表。
 *
 * <p><b>为什么指纹要规范化</b>：模型输出的 JSON 在空白与键序上并不稳定。若直接对字节取哈希， 同一份语义的入参（{@code {"a":1,"b":2}} 与 {@code {
 * "b": 2, "a": 1 }}) 会得到两个指纹， 幂等去重就永远失效，超时重试会重复产生副作用。因此先做规范化：对象键递归排序、去空白，
 * <b>数组保持原序</b>（数组顺序在业务上有语义，排序会掩盖错误）。
 *
 * <p><b>幂等键的构成</b>：{@code 工具键 + 委托人 + 入参指纹}。委托人参与其中，是因为「同一输入由不同人发起」
 * 是两次不同的业务动作，不能互相去重；工具键含版本，是因为不同版本的同名工具行为不同。 键长固定 35 字符（{@code tc:} + 32 位十六进制），落在既有 {@code
 * varchar(64)} 口径内， 后续落表时无需改列宽。
 *
 * <p><b>不承诺的事情</b>：本类只做「同一次调用的稳定标识」，不做存储与去重判定。真正的 「已执行则不重跑」需要持久化幂等键，那属于运行态持久化（{@code
 * agent_run/step}）的职责。
 */
public final class ToolInputDigest {

  /** SHA-256 十六进制长度（固定 64）。 */
  public static final int DIGEST_LENGTH = 64;

  /** 幂等键前缀：便于在日志与未来的表中一眼区分「工具调用键」与其他业务幂等键。 */
  public static final String IDEMPOTENCY_PREFIX = "tc:";

  /** 幂等键截取的哈希位数：32 位十六进制 = 128 bit，碰撞概率在单租户工具调用规模下可忽略。 */
  private static final int IDEMPOTENCY_HASH_CHARS = 32;

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final HexFormat HEX = HexFormat.of();

  private ToolInputDigest() {}

  /**
   * 入参指纹（SHA-256 十六进制，64 字符）。
   *
   * @param inputJson 模型/调用方给出的入参；{@code null} 表示「调用方未提供入参」 （授权或注册判定之前就被拒的场景），此时返回 {@code null}
   *     而不是伪造一个空文档指纹
   * @return 规范化后的 SHA-256；{@code null} 当且仅当入参为 {@code null}
   */
  public static String digestOf(String inputJson) {
    if (inputJson == null) {
      return null;
    }
    return sha256(canonicalize(inputJson));
  }

  /**
   * 幂等键（{@code tc:} + 32 位十六进制，共 35 字符）。
   *
   * @param toolKey {@code name@version}，含版本——同名不同版本是不同工具
   * @param callerTag {@code tenant:user:agent}
   * @param inputJson 入参；{@code null} 视为空文档
   */
  public static String idempotencyKey(String toolKey, String callerTag, String inputJson) {
    if (toolKey == null || toolKey.isBlank()) {
      throw new IllegalArgumentException("toolKey 不得为空：幂等键必须绑定到一个具体工具");
    }
    if (callerTag == null || callerTag.isBlank()) {
      throw new IllegalArgumentException("callerTag 不得为空：不同委托人发起的同一入参不是同一次动作");
    }
    // \u0000 作为分隔符：正常字段里不会出现，避免「a|b + c」与「a + b|c」拼出同一个键。
    String seed = toolKey + '\u0000' + callerTag + '\u0000' + canonicalize(inputJson);
    return IDEMPOTENCY_PREFIX + sha256(seed).substring(0, IDEMPOTENCY_HASH_CHARS);
  }

  /** 规范化：合法 JSON 走「键排序 + 无空白」；非 JSON（schema 校验前就被拒）按 trim 原文取指纹。 */
  static String canonicalize(String inputJson) {
    if (inputJson == null) {
      return "";
    }
    try {
      JsonNode parsed = MAPPER.readTree(inputJson);
      if (parsed == null || parsed.isMissingNode()) {
        return inputJson.trim();
      }
      return MAPPER.writeValueAsString(sortKeys(parsed));
    } catch (Exception notJson) {
      // 校验之前就被拒的调用可能压根不是 JSON：仍需一个稳定指纹，但不能因此报错盖掉「拒绝」这个结论。
      return inputJson.trim();
    }
  }

  /** 递归排序对象键；数组按原序重建（顺序有业务语义，不得排序）。 */
  private static JsonNode sortKeys(JsonNode node) {
    if (node.isObject()) {
      List<String> names = new ArrayList<>();
      node.fieldNames().forEachRemaining(names::add);
      Collections.sort(names);
      ObjectNode sorted = MAPPER.createObjectNode();
      for (String name : names) {
        sorted.set(name, sortKeys(node.get(name)));
      }
      return sorted;
    }
    if (node.isArray()) {
      var array = MAPPER.createArrayNode();
      node.forEach(element -> array.add(sortKeys(element)));
      return array;
    }
    return node;
  }

  private static String sha256(String text) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HEX.formatHex(digest.digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      // SHA-256 是 JDK 必备算法，缺失意味着运行环境已损坏，不能静默降级成「无指纹」。
      throw new IllegalStateException("运行环境缺少 SHA-256，工具审计与幂等不可用", e);
    }
  }
}
