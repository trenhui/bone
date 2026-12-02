package com.bone.claim.domain.model.stakeholder;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 关系归一：同义写法归一到同一编码/标签，空值不猜、未知值原样保留。 */
class RelationKindTest {

  @Test
  @DisplayName("妻子/配偶/爱人 归一到同一编码，标签统一为配偶")
  void normalizesSpouseAliases() {
    assertThat(RelationKind.codeOf("妻子")).isEqualTo("spouse");
    assertThat(RelationKind.codeOf("配偶")).isEqualTo("spouse");
    assertThat(RelationKind.codeOf("爱人")).isEqualTo("spouse");
    assertThat(RelationKind.labelOf("妻子")).isEqualTo("配偶");
    assertThat(RelationKind.labelOf("SPOUSE")).isEqualTo("配偶");
    assertThat(RelationKind.fromCode("丈夫")).contains(RelationKind.SPOUSE);
  }

  @Test
  @DisplayName("父母/子女/兄弟姐妹/本人 的常见写法都归一")
  void normalizesOtherKinds() {
    assertThat(RelationKind.codeOf("父亲")).isEqualTo("parent");
    assertThat(RelationKind.codeOf("妈妈")).isEqualTo("parent");
    assertThat(RelationKind.labelOf("儿子")).isEqualTo("子女");
    assertThat(RelationKind.codeOf("姐姐")).isEqualTo("sibling");
    assertThat(RelationKind.labelOf("自己")).isEqualTo("本人");
    assertThat(RelationKind.codeOf("other")).isEqualTo("other");
  }

  @Test
  @DisplayName("空值保持为空，未覆盖关系原样保留，不冒充其他")
  void keepsUnknownAndBlank() {
    assertThat(RelationKind.codeOf(null)).isEmpty();
    assertThat(RelationKind.codeOf("  ")).isEmpty();
    assertThat(RelationKind.labelOf(null)).isEmpty();
    assertThat(RelationKind.codeOf("表兄")).isEqualTo("表兄");
    assertThat(RelationKind.labelOf("表兄")).isEqualTo("表兄");
    assertThat(RelationKind.fromCode("表兄")).isEmpty();
  }
}
