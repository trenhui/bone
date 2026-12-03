package com.bone.procurement.advisory.domain.model.categoryclassification;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class CategorySuggestionTest {

  private static final CategoryClassificationRules.CategoryRule OFFICE =
      new CategoryClassificationRules.CategoryRule(
          "R-OFFICE", "办公耗材", Set.of("打印纸", "墨盒"), "EV-OFFICE-1");
  private static final CategoryClassificationRules.CategoryRule IT =
      new CategoryClassificationRules.CategoryRule("R-IT", "电子设备", Set.of("笔记本", "打印纸"), "EV-IT-1");

  @Test
  void uniqueHitReturnsSuggestedWithDoubleIdentity() {
    CategorySuggestion result = CategoryClassificationRules.suggest(Set.of("打印纸"), List.of(OFFICE));

    assertEquals(CategorySuggestion.Status.SUGGESTED, result.status());
    assertEquals("办公耗材", result.suggestedCategory());
    assertEquals("R-OFFICE", result.ruleId());
    assertEquals("EV-OFFICE-1", result.evidenceRef());
    assertTrue(result.candidates().isEmpty());
  }

  @Test
  void ambiguousHitReturnsAmbiguousWithoutSingleCategory() {
    CategorySuggestion result =
        CategoryClassificationRules.suggest(Set.of("打印纸"), List.of(OFFICE, IT));

    assertEquals(CategorySuggestion.Status.AMBIGUOUS, result.status());
    assertEquals("", result.suggestedCategory());
    assertEquals(2, result.candidates().size());
    assertTrue(result.candidates().containsAll(Set.of("办公耗材", "电子设备")));
  }

  @Test
  void blankOrEmptyKeywordsFailClosed() {
    assertEquals(
        CategorySuggestion.Status.UNDETERMINED,
        CategoryClassificationRules.suggest(Set.of(), List.of(OFFICE)).status());
    assertEquals(
        CategorySuggestion.Status.UNDETERMINED,
        CategoryClassificationRules.suggest(Set.of("  ", "\t"), List.of(OFFICE)).status());
  }

  @Test
  void noHitFailsClosed() {
    CategorySuggestion result = CategoryClassificationRules.suggest(Set.of("无关词"), List.of(OFFICE));

    assertEquals(CategorySuggestion.Status.UNDETERMINED, result.status());
    assertEquals("", result.suggestedCategory());
  }

  @Test
  void missingEvidenceRefDoesNotLeaveDomain() {
    CategoryClassificationRules.CategoryRule noEvidence =
        new CategoryClassificationRules.CategoryRule("R-NO-EV", "办公耗材", Set.of("打印纸"), "");
    CategorySuggestion result =
        CategoryClassificationRules.suggest(Set.of("打印纸"), List.of(noEvidence));

    assertEquals(CategorySuggestion.Status.UNDETERMINED, result.status());
    assertEquals("", result.suggestedCategory());
  }

  @Test
  void missingRuleIdDoesNotLeaveDomain() {
    CategoryClassificationRules.CategoryRule noRuleId =
        new CategoryClassificationRules.CategoryRule("", "办公耗材", Set.of("打印纸"), "EV-1");
    CategorySuggestion result =
        CategoryClassificationRules.suggest(Set.of("打印纸"), List.of(noRuleId));

    assertEquals(CategorySuggestion.Status.UNDETERMINED, result.status());
    assertEquals("", result.suggestedCategory());
  }
}
