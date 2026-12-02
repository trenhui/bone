package com.bone.claim.domain.model.stakeholder;

import java.util.Optional;

/**
 * 干系人与被保人/出险人的关系（归一后的领域取值）。
 *
 * <p><b>为什么收成枚举</b>：库里 {@code relation} 是自由文本。真实数据里「妻子」与「配偶」并存，同一个语义在页面分组、按关系筛选、 受益人核对时会被当成两类人；TPA
 * 的数据模型也把关系单列为 {@code relation_to_*} 字段，说明关系是需要归一的一等概念，而不是备注文本。
 * 本平台不改表结构，故在领域层收口：解析时把常见别名归一到同一枚举编码，响应侧下发统一标签。
 *
 * <p><b>空值与未知值不猜</b>：非亲属角色（如单位领款）关系为空是合法态；枚举未覆盖的关系（如「表兄」）原样保留、不强行归到 OTHER， 与 {@link CollectType} /
 * {@link StakeholderRole} 的处理纪律一致——「没填」和「填了但不认识」是两个不同状态。
 */
public enum RelationKind {
  SPOUSE("spouse", "配偶"),
  PARENT("parent", "父母"),
  CHILD("child", "子女"),
  SIBLING("sibling", "兄弟姐妹"),
  SELF("self", "本人"),
  OTHER("other", "其他");

  private final String code;
  private final String label;

  RelationKind(String code, String label) {
    this.code = code;
    this.label = label;
  }

  public String code() {
    return code;
  }

  public String label() {
    return label;
  }

  /** 容错解析：编码、枚举名、标准中文、常见别名都认；空值与未识别值返回空 Optional。 */
  public static Optional<RelationKind> fromCode(String value) {
    if (value == null || value.isBlank()) {
      return Optional.empty();
    }
    String normalized = value.trim();
    for (RelationKind kind : values()) {
      if (kind.code.equalsIgnoreCase(normalized)
          || kind.name().equalsIgnoreCase(normalized)
          || kind.label.equals(normalized)) {
        return Optional.of(kind);
      }
      for (String alias : aliasesOf(kind)) {
        if (alias.equals(normalized)) {
          return Optional.of(kind);
        }
      }
    }
    return Optional.empty();
  }

  /**
   * 归一为领域编码；未知值原样保留（清理首尾空白），不冒充 OTHER。
   *
   * <p>注意返回的是编码而非中文标签：与 {@code collectType} 一致，前端按同一组 key 分组，不依赖展示文案。
   */
  public static String codeOf(String value) {
    return fromCode(value).map(RelationKind::code).orElse(value == null ? "" : value.trim());
  }

  /** 响应侧中文标签：已知值下发归一标签（妻子→配偶），未知值原样返回以便核对，空值返回空串。 */
  public static String labelOf(String value) {
    if (value == null || value.isBlank()) {
      return "";
    }
    return fromCode(value).map(RelationKind::label).orElse(value.trim());
  }

  /** 同一语义的中文别名。仅收录确定等价的写法，不做「长得像」的模糊匹配。 */
  private static String[] aliasesOf(RelationKind kind) {
    return switch (kind) {
      case SPOUSE -> new String[] {"妻子", "丈夫", "老婆", "老公", "爱人"};
      case PARENT -> new String[] {"父亲", "母亲", "爸爸", "妈妈", "父", "母"};
      case CHILD -> new String[] {"儿子", "女儿", "孩子"};
      case SIBLING -> new String[] {"哥哥", "弟弟", "姐姐", "妹妹", "兄弟", "姐妹"};
      case SELF -> new String[] {"自己"};
      case OTHER -> new String[0];
    };
  }
}
