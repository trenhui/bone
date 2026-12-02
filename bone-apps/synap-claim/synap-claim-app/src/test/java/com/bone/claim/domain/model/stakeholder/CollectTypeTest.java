package com.bone.claim.domain.model.stakeholder;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 领款类型：编码归一、空值不猜、未知值不冒充个人。 */
class CollectTypeTest {

  @Test
  @DisplayName("person/PERSON/个人 都归一到同一编码，并带中文名")
  void normalizesKnownValues() {
    assertThat(CollectType.codeOf("person")).isEqualTo("person");
    assertThat(CollectType.codeOf("PERSON")).isEqualTo("person");
    assertThat(CollectType.codeOf(" 个人 ")).isEqualTo("person");
    assertThat(CollectType.codeOf("company")).isEqualTo("company");
    assertThat(CollectType.labelOf("COMPANY")).isEqualTo("公司");
  }

  @Test
  @DisplayName("空值保持为空，未知值原样返回，不当成个人")
  void keepsUnknownAndBlank() {
    assertThat(CollectType.codeOf(null)).isEmpty();
    assertThat(CollectType.codeOf("  ")).isEmpty();
    assertThat(CollectType.codeOf("PARTNER")).isEqualTo("PARTNER");
    assertThat(CollectType.labelOf("PARTNER")).isEmpty();
    assertThat(CollectType.fromCode(null)).isEmpty();
  }
}
