package com.bone.claim.domain.model.stakeholder;

import java.util.Optional;

/**
 * 领款人类型（个人 / 对公）。
 *
 * <p><b>为什么收成枚举</b>：库里是自由文本，历史与外部导入可能写 {@code person}、{@code PERSON}、{@code 个人}。展示与对账若各自比较字符串，
 * 同一个「对公」会在不同页面出现不同判定；收成枚举后只认一份编码与中文名。
 *
 * <p><b>空值是合法态</b>：非领款角色（出险人/受益人）不填类型，历史数据也有大量空串；{@link #codeOf(String)}
 * 对空值返回空串、对未知值原样返回，不把「没填」猜成「个人」。
 */
public enum CollectType {
  PERSON("person", "个人"),
  COMPANY("company", "公司");

  private final String code;
  private final String label;

  CollectType(String code, String label) {
    this.code = code;
    this.label = label;
  }

  public String code() {
    return code;
  }

  public String label() {
    return label;
  }

  /** 容错解析：编码、枚举名、中文名都认；空值与未知值返回空 Optional。 */
  public static Optional<CollectType> fromCode(String value) {
    if (value == null || value.isBlank()) {
      return Optional.empty();
    }
    String normalized = value.trim();
    for (CollectType type : values()) {
      if (type.code.equalsIgnoreCase(normalized)
          || type.name().equalsIgnoreCase(normalized)
          || type.label.equals(normalized)) {
        return Optional.of(type);
      }
    }
    return Optional.empty();
  }

  /** 归一为领域编码；未知值原样保留（含首尾空白清理），不冒充个人。 */
  public static String codeOf(String value) {
    return fromCode(value).map(CollectType::code).orElse(value == null ? "" : value.trim());
  }

  /** 响应侧中文名；未知值返回空串（不把原始脏值当标签展示）。 */
  public static String labelOf(String value) {
    return fromCode(value).map(CollectType::label).orElse("");
  }
}
