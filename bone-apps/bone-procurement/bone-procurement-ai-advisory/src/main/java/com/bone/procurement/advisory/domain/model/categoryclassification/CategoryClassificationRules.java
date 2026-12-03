package com.bone.procurement.advisory.domain.model.categoryclassification;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * G10 品类分类的纯 domain 规则骨架（rules_only）。
 *
 * <p>仅做确定性规则匹配：唯一命中给建议态、多品类命中回落歧义态、无命中/空白/缺双标识 fail-closed。 刻意不接模型、不声明效果、不挂能力码、不进评测集与 CI 判据集合（D-16
 * / D-20 / A14 合规边界）。
 */
public final class CategoryClassificationRules {

  private CategoryClassificationRules() {}

  /** 一条确定性品类规则：规则标识 + 品类 + 关键词集合 + 证据引用。 */
  public record CategoryRule(
      String ruleId, String category, Set<String> keywords, String evidenceRef) {}

  /** 纯规则判定：返回三态建议结果，不做任何 I/O、不产生副作用。 */
  public static CategorySuggestion suggest(Collection<String> keywords, List<CategoryRule> rules) {
    Set<String> normalized = normalize(keywords);
    if (normalized.isEmpty()) {
      return CategorySuggestion.undetermined();
    }

    LinkedHashSet<String> matchedCategories = new LinkedHashSet<>();
    CategoryRule singleMatch = null;
    int matchCount = 0;
    for (CategoryRule rule : rules) {
      if (rule == null || rule.category() == null || rule.keywords() == null) {
        continue;
      }
      boolean hit =
          rule.keywords().stream()
              .map(CategoryClassificationRules::blankSafe)
              .anyMatch(normalized::contains);
      if (!hit) {
        continue;
      }
      matchCount++;
      matchedCategories.add(rule.category());
      singleMatch = rule;
    }

    if (matchCount == 0) {
      return CategorySuggestion.undetermined();
    }
    if (matchCount > 1 || matchedCategories.size() > 1) {
      return new CategorySuggestion(
          CategorySuggestion.Status.AMBIGUOUS, "", List.copyOf(matchedCategories), "", "");
    }
    // 唯一命中：必须双标识（规则标识 + 证据引用）齐备才可出域，否则 fail-closed。
    if (isBlank(singleMatch.ruleId()) || isBlank(singleMatch.evidenceRef())) {
      return CategorySuggestion.undetermined();
    }
    return new CategorySuggestion(
        CategorySuggestion.Status.SUGGESTED,
        singleMatch.category(),
        List.of(),
        singleMatch.ruleId(),
        singleMatch.evidenceRef());
  }

  private static Set<String> normalize(Collection<String> keywords) {
    if (keywords == null) {
      return Set.of();
    }
    LinkedHashSet<String> result = new LinkedHashSet<>();
    for (String keyword : keywords) {
      String value = blankSafe(keyword);
      if (!value.isEmpty()) {
        result.add(value);
      }
    }
    return result;
  }

  private static String blankSafe(String value) {
    return value == null ? "" : value.trim();
  }

  private static boolean isBlank(String value) {
    return blankSafe(value).isEmpty();
  }
}
