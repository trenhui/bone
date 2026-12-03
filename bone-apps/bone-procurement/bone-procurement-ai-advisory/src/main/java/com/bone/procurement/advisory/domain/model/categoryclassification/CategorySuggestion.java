package com.bone.procurement.advisory.domain.model.categoryclassification;

import java.util.List;

/**
 * 品类分类建议结果（纯 domain 值对象）。
 *
 * <p>合规骨架：三态显式建模，缺双标识（规则标识 + 证据引用）时保持 {@link Status#UNDETERMINED}， 不得作为可出域建议。本类不承载任何 AI
 * 能力码、模型版本或效果声明。
 */
public record CategorySuggestion(
    Status status,
    String suggestedCategory,
    List<String> candidates,
    String ruleId,
    String evidenceRef) {

  public enum Status {
    SUGGESTED,
    AMBIGUOUS,
    UNDETERMINED
  }

  public static CategorySuggestion undetermined() {
    return new CategorySuggestion(Status.UNDETERMINED, "", List.of(), "", "");
  }
}
