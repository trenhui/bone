package com.bone.claim.domain.model.stakeholder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 借鉴 TPA 人员建模的三组值对象：关系三视角 / 受益份额 / 对公主体。 */
class StakeholderProfileValuesTest {

  @Test
  @DisplayName("关系三视角：新维度为空时回落历史单列 relation，旧数据一行不丢")
  void relationScopeFallsBackToLegacy() {
    assertThat(RelationScope.of("", "", "", "妻子").toInsured()).isEqualTo("spouse");
    assertThat(RelationScope.of("", "", "", "妻子").insuredLabel()).isEqualTo("配偶");
    assertThat(RelationScope.of("", "", "", "妻子").toApplicant()).isEqualTo("spouse");
    // 受益人视角没有历史基线，不回落——不知道就是不知道，不冒充。
    assertThat(RelationScope.of("", "", "", "妻子").toBeneficiary()).isEmpty();
  }

  @Test
  @DisplayName("关系三视角：各维度独立，不被单列压平；未知关系原样保留")
  void relationScopeKeepsIndependentViews() {
    RelationScope scope = RelationScope.of("女儿", "配偶", "unknown-relation", "妻子");
    assertThat(scope.insuredLabel()).isEqualTo("子女");
    assertThat(scope.applicantLabel()).isEqualTo("配偶");
    assertThat(scope.beneficiaryLabel()).isEqualTo("unknown-relation");
    assertThat(scope.isEmpty()).isFalse();
    assertThat(RelationScope.EMPTY.isEmpty()).isTrue();
  }

  @Test
  @DisplayName("受益份额：NULL=未登记，与 0% 严格区分；值域 0..100")
  void benefitShareDistinguishesUnregisteredFromZero() {
    assertThat(BenefitShare.EMPTY.unregistered()).isTrue();
    assertThat(BenefitShare.EMPTY.display()).isEmpty();
    BenefitShare zero = new BenefitShare(BigDecimal.ZERO, null);
    assertThat(zero.unregistered()).isFalse();
    assertThat(zero.display()).isEqualTo("0.00%");
    assertThat(zero.valid()).isTrue();
    assertThat(new BenefitShare(new BigDecimal("100.001"), null).valid()).isFalse();
    assertThat(new BenefitShare(new BigDecimal("-0.01"), null).valid()).isFalse();
    assertThat(new BenefitShare(new BigDecimal("30"), null).percentage())
        .isEqualByComparingTo(new BigDecimal("30.00"));
  }

  @Test
  @DisplayName("对公主体：person/company 容错；对公缺企业名或信用代码即拒绝")
  void businessIdentityRequiresCompanyFields() {
    assertThat(BusinessIdentity.EMPTY.validForCompany()).isTrue();
    assertThat(
            new BusinessIdentity("COMPANY", "某某保险", "91110000MA0000000X", "张三").validForCompany())
        .isTrue();
    assertThat(new BusinessIdentity("company", "某某保险", "", "").validForCompany()).isFalse();
    assertThat(new BusinessIdentity("person", "", "", "").isCompany()).isFalse();
    assertThat(new BusinessIdentity("company", "某某保险", "91110000MA0000000X", "张三").displayName())
        .isEqualTo("某某保险");
  }

  @Test
  @DisplayName("实体富化：只改扩展字段，不改姓名/证件/角色/账户/单列 relation")
  void enrichDoesNotTouchIdentityOrAccount() {
    ClaimStakeholder s =
        ClaimStakeholder.create(
            1L,
            2L,
            StakeholderRole.BENEFICIARY,
            "110101199001011234",
            "张三",
            "妻子",
            "13800000000",
            "",
            "中国银行 ****0123",
            java.time.Instant.now());
    s.enrich(
        RelationScope.of("女儿", "配偶", "", "妻子"),
        new BenefitShare(new BigDecimal("30"), null),
        new BusinessIdentity("company", "某某保险", "91110000MA0000000X", "李四"));
    assertThat(s.getNameMasked()).isEqualTo("张三");
    assertThat(s.getPersonIdHash()).isEqualTo("110101199001011234");
    assertThat(s.getRole()).isEqualTo(StakeholderRole.BENEFICIARY.name());
    assertThat(s.getBankRef()).isEqualTo("中国银行 ****0123");
    assertThat(s.getRelation()).isEqualTo("妻子");
    assertThat(s.getRelationToInsured()).isEqualTo("child");
    assertThat(s.getBenefitPercentage().setScale(2, RoundingMode.HALF_UP))
        .isEqualByComparingTo(new BigDecimal("30.00"));
    assertThat(s.getBusinessName()).isEqualTo("某某保险");
  }

  @Test
  @DisplayName("实体富化：份额越界与对公缺字段都在写库前拒绝")
  void enrichRejectsInvalidValues() {
    ClaimStakeholder s =
        ClaimStakeholder.create(
            1L, 2L, StakeholderRole.PAYEE, "x", "张三", "", "", "", "", java.time.Instant.now());
    assertThatThrownBy(
            () ->
                s.enrich(
                    RelationScope.EMPTY,
                    new BenefitShare(new BigDecimal("101"), null),
                    BusinessIdentity.EMPTY))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () ->
                s.enrich(
                    RelationScope.EMPTY,
                    BenefitShare.EMPTY,
                    new BusinessIdentity("company", "", "", "")))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  @DisplayName("份额合计：未登记全部放行；合计 >100 或合计为 0 拒绝；只校验不计算金额")
  void validatesBenefitSharesAtAggregateLevel() {
    ClaimStakeholder a = beneficiary(1L, 10L, "30.00");
    ClaimStakeholder b = beneficiary(2L, 10L, "70.00");
    ClaimParticipants participants = participants(List.of(a, b));
    assertThat(participants.validateBenefitShares()).isEqualByComparingTo(new BigDecimal("100.00"));

    ClaimParticipants none =
        participants(List.of(beneficiary(1L, 10L, null), beneficiary(2L, 10L, null)));
    assertThat(none.validateBenefitShares()).isNull();

    assertThatThrownBy(
            () ->
                participants(List.of(beneficiary(1L, 10L, "60"), beneficiary(2L, 10L, "60")))
                    .validateBenefitShares())
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("超过 100%");
    assertThatThrownBy(
            () ->
                participants(List.of(beneficiary(1L, 10L, "0"), beneficiary(2L, 10L, "0")))
                    .validateBenefitShares())
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("合计为 0%");
  }

  @Test
  @DisplayName("关联受益行：必须同案受益人且不能自关联")
  void validatesRelatedBenefit() {
    ClaimStakeholder a = beneficiary(1L, 10L, "50");
    ClaimStakeholder b = beneficiary(2L, 10L, "50");
    a.enrich(
        RelationScope.EMPTY, new BenefitShare(new BigDecimal("50"), 2L), BusinessIdentity.EMPTY);
    b.enrich(
        RelationScope.EMPTY, new BenefitShare(new BigDecimal("50"), 1L), BusinessIdentity.EMPTY);
    participants(List.of(a, b)).validateRelatedBenefit();

    a.enrich(
        RelationScope.EMPTY, new BenefitShare(new BigDecimal("50"), 999L), BusinessIdentity.EMPTY);
    assertThatThrownBy(() -> participants(List.of(a, b)).validateRelatedBenefit())
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("不属于本案件");

    a.enrich(
        RelationScope.EMPTY, new BenefitShare(new BigDecimal("50"), 1L), BusinessIdentity.EMPTY);
    assertThatThrownBy(() -> participants(List.of(a, b)).validateRelatedBenefit())
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("不能关联自己");
  }

  private static ClaimStakeholder beneficiary(long id, long claimId, String pct) {
    ClaimStakeholder s =
        ClaimStakeholder.create(
            1L,
            claimId,
            StakeholderRole.BENEFICIARY,
            "id" + id,
            "受益人" + id,
            "",
            "",
            "",
            "",
            java.time.Instant.now());
    s.setId(id);
    if (pct != null) {
      s.enrich(
          RelationScope.EMPTY, new BenefitShare(new BigDecimal(pct), null), BusinessIdentity.EMPTY);
    }
    return s;
  }

  private static ClaimParticipants participants(List<ClaimStakeholder> rows) {
    return ClaimParticipants.of(10L, 1L, rows);
  }
}
