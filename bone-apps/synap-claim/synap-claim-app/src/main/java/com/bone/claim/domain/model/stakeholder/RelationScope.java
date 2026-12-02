package com.bone.claim.domain.model.stakeholder;

import java.util.Objects;
import java.util.Optional;

/**
 * 干系人关系视角：同一个人在不同基准下关系不同（TPA SaaS 把关系拆成 relation_to_out_insure / relation_to_main_insure /
 * relation_to_benefit 三列，本平台沿用这一洞察）。
 *
 * <p><b>为什么不照搬三列</b>：本平台历史只有单列 {@code
 * relation}（语义「与被保人关系」），真实数据里「妻子/配偶」并存。直接加三列会让历史行三个维度全空，页面反而丢掉已有关系。故这里把 {@code relation}
 * 当作<b>主被保人视角的兼容基线</b>：新维度为空时回落它，旧数据一行不丢；写入新维度后各视角独立。
 *
 * <p><b>只读值对象</b>：不做 setter，归一走 {@link RelationKind}。未知关系原样保留，不猜成
 * OTHER——对账时要能看出「这是没见过的关系」，而不是被吞进通用桶。
 *
 * @param toInsured 与出险人的关系（归一编码；空串=未登记）
 * @param toApplicant 与主被保人/申请人的关系（归一编码；空串=未登记）
 * @param toBeneficiary 与收益人的关系（归一编码；空串=未登记）
 */
public record RelationScope(String toInsured, String toApplicant, String toBeneficiary) {

  public static final RelationScope EMPTY = new RelationScope("", "", "");

  public RelationScope {
    toInsured = nullToEmpty(toInsured);
    toApplicant = nullToEmpty(toApplicant);
    toBeneficiary = nullToEmpty(toBeneficiary);
  }

  /**
   * 从实体取三视角；新维度为空时回落兼容基线 {@code legacyRelation}。
   *
   * <p>回落只发生在「该维度没填」时，不是把三个维度强行写成一个值——否则 TPA 那种「与出险人是女儿、与主被保人是配偶」的实际情况会被抹平。
   */
  public static RelationScope of(
      String toInsured, String toApplicant, String toBeneficiary, String legacyRelation) {
    // 回落的历史单列也归一：否则「妻子」与「配偶」在新维度里继续分成两种编码。
    String baseline = RelationKind.codeOf(legacyRelation);
    return new RelationScope(
        firstNonBlank(toInsured, baseline), firstNonBlank(toApplicant, baseline), toBeneficiary);
  }

  public Optional<RelationKind> insuredKind() {
    return RelationKind.fromCode(toInsured);
  }

  public Optional<RelationKind> applicantKind() {
    return RelationKind.fromCode(toApplicant);
  }

  public Optional<RelationKind> beneficiaryKind() {
    return RelationKind.fromCode(toBeneficiary);
  }

  public boolean isEmpty() {
    return toInsured.isBlank() && toApplicant.isBlank() && toBeneficiary.isBlank();
  }

  /** 归一到标准中文供展示；空返回空串，未知关系保留原值。 */
  public String insuredLabel() {
    return RelationKind.labelOf(toInsured);
  }

  public String applicantLabel() {
    return RelationKind.labelOf(toApplicant);
  }

  public String beneficiaryLabel() {
    return RelationKind.labelOf(toBeneficiary);
  }

  private static String firstNonBlank(String preferred, String fallback) {
    return preferred != null && !preferred.isBlank() ? preferred : fallback;
  }

  private static String nullToEmpty(String value) {
    return value == null ? "" : value;
  }

  @Override
  public boolean equals(Object other) {
    if (this == other) {
      return true;
    }
    if (!(other instanceof RelationScope that)) {
      return false;
    }
    return Objects.equals(toInsured, that.toInsured)
        && Objects.equals(toApplicant, that.toApplicant)
        && Objects.equals(toBeneficiary, that.toBeneficiary);
  }

  @Override
  public int hashCode() {
    return Objects.hash(toInsured, toApplicant, toBeneficiary);
  }
}
