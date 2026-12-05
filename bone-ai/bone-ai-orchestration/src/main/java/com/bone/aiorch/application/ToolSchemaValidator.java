package com.bone.aiorch.application;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * 工具入参/出参的轻量结构校验（JSON Schema 的<b>受控子集</b>，零新依赖）。
 *
 * <p><b>为什么只做子集而不是引校验库</b>：完整 JSON Schema 校验需引入 {@code json-schema-validator} 一类依赖， 依赖变更属 L3
 * 审批；而挡住「模型输出被截断 / 少字段 / 字段名幻觉」只需三件事——根是对象、必填齐全、类型对得上。 与其等审批，不如先把这 80% 的故障挡在业务代码之外。
 *
 * <p><b>fail-closed</b>：schema 里出现本类不认识的 {@code type} 值，<b>注册期直接抛</b>，而不是跳过校验。 跳过会让工具在「看起来有
 * schema」的假象下裸奔，比没有 schema 更危险。
 *
 * <p>支持：{@code type=object} 根、{@code required[]}、{@code
 * properties.*.type}（string/integer/number/boolean/ array/object/null）、{@code
 * additionalProperties=false}。其余关键字（format、pattern、enum、嵌套 properties）一律忽略 ——它们由工具实现自行做业务校验。
 */
public final class ToolSchemaValidator {

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final Set<String> SUPPORTED_TYPES =
      Set.of("string", "integer", "number", "boolean", "array", "object", "null");

  private final String toolKey;
  private final List<String> required;
  private final Map<String, String> propertyTypes;
  private final boolean rejectAdditionalProperties;

  private ToolSchemaValidator(
      String toolKey,
      List<String> required,
      Map<String, String> propertyTypes,
      boolean rejectAdditionalProperties) {
    this.toolKey = toolKey;
    this.required = required;
    this.propertyTypes = propertyTypes;
    this.rejectAdditionalProperties = rejectAdditionalProperties;
  }

  /**
   * 编译 schema（注册期调用，装配即暴露契约错误）。
   *
   * @throws IllegalArgumentException schema 不是合法 JSON、根类型不是 object、或含不支持的 type 值
   */
  public static ToolSchemaValidator compile(String schemaText, String toolKey) {
    JsonNode root;
    try {
      root = MAPPER.readTree(schemaText);
    } catch (JsonProcessingException e) {
      throw new IllegalArgumentException(
          "工具 "
              + toolKey
              + " 的 schema 不是合法 JSON："
              + e.getOriginalMessage()
              + "（schema 必须能被机器校验，否则形同虚设）");
    }
    if (root == null || !root.isObject()) {
      throw new IllegalArgumentException("工具 " + toolKey + " 的 schema 根必须是 JSON 对象");
    }
    String rootType = root.path("type").asText("object");
    if (!"object".equals(rootType)) {
      throw new IllegalArgumentException(
          "工具 " + toolKey + " 的 schema 根类型必须是 object（工具入参恒为对象），当前=" + rootType);
    }

    List<String> requiredFields = new ArrayList<>();
    JsonNode requiredNode = root.path("required");
    if (requiredNode.isArray()) {
      for (JsonNode item : requiredNode) {
        if (!item.isTextual() || item.asText().isBlank()) {
          throw new IllegalArgumentException("工具 " + toolKey + " 的 schema.required 只能是非空字符串数组");
        }
        requiredFields.add(item.asText());
      }
    }

    Map<String, String> types = new LinkedHashMap<>();
    JsonNode propertiesNode = root.path("properties");
    if (propertiesNode.isObject()) {
      propertiesNode
          .fields()
          .forEachRemaining(
              entry -> {
                String typeName = entry.getValue().path("type").asText(null);
                if (typeName == null) {
                  return; // 未声明类型的属性不校验类型（业务自校验）
                }
                if (!SUPPORTED_TYPES.contains(typeName)) {
                  throw new IllegalArgumentException(
                      "工具 "
                          + toolKey
                          + " 的属性 "
                          + entry.getKey()
                          + " 使用了不支持的 type="
                          + typeName
                          + "（支持 "
                          + SUPPORTED_TYPES
                          + "），fail-closed：无法校验的类型不得静默放过");
                }
                types.put(entry.getKey(), typeName);
              });
    }

    boolean rejectAdditional =
        propertiesNode.isObject()
            && root.path("additionalProperties").isBoolean()
            && !root.path("additionalProperties").asBoolean();

    // 保留声明顺序：校验按契约书写顺序报出第一条违规，错误信息才可复现。
    return new ToolSchemaValidator(
        toolKey,
        List.copyOf(requiredFields),
        java.util.Collections.unmodifiableMap(types),
        rejectAdditional);
  }

  /**
   * 校验入参，返回第一条违规说明；合规返回 {@link Optional#empty()}。
   *
   * <p>返回说明而非抛异常：入参不合法是<b>模型/调用方的运行期失败</b>，应转成 {@code FAILED} 结果交由编排器决定 重试或降级，而不是把整条链路打断成异常栈。
   */
  public Optional<String> violation(String inputJson) {
    JsonNode input;
    try {
      input = MAPPER.readTree(inputJson);
    } catch (JsonProcessingException e) {
      return Optional.of("入参不是合法 JSON（可能被 max_tokens 截断）: " + e.getOriginalMessage());
    }
    if (input == null || !input.isObject()) {
      return Optional.of("入参必须是 JSON 对象，实际=" + (input == null ? "null" : input.getNodeType()));
    }
    for (String field : required) {
      JsonNode value = input.get(field);
      if (value == null || value.isNull()) {
        return Optional.of("缺少契约声明的必填字段: " + field + "（工具 " + toolKey + "）");
      }
    }
    for (Map.Entry<String, String> entry : propertyTypes.entrySet()) {
      JsonNode value = input.get(entry.getKey());
      if (value == null || value.isNull()) {
        continue;
      }
      if (!matches(entry.getValue(), value)) {
        return Optional.of(
            "字段 "
                + entry.getKey()
                + " 类型不符：契约要求 "
                + entry.getValue()
                + "，实际 "
                + value.getNodeType());
      }
    }
    if (rejectAdditionalProperties) {
      java.util.Iterator<String> names = input.fieldNames();
      while (names.hasNext()) {
        String name = names.next();
        if (!propertyTypes.containsKey(name)) {
          return Optional.of("出现契约未声明的字段: " + name + "（additionalProperties=false，防模型幻觉字段）");
        }
      }
    }
    return Optional.empty();
  }

  private static boolean matches(String type, JsonNode value) {
    return switch (type) {
      case "string" -> value.isTextual();
      case "integer" -> value.isIntegralNumber();
      case "number" -> value.isNumber();
      case "boolean" -> value.isBoolean();
      case "array" -> value.isArray();
      case "object" -> value.isObject();
      case "null" -> value.isNull();
      default -> false;
    };
  }
}
