package com.bone.claim.domain.model.stakeholder;

import static org.assertj.core.api.Assertions.assertThat;

import com.bone.claim.common.DisplayMask;
import com.bone.claim.domain.model.settlement.PayeeSnapshot;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 收款人决议：顺序可配、多候选不猜、空清单不伪造人选。 */
class PayeePolicyTest {

  private static final long TENANT = 0L;
  private static final long CLAIM = 266400019001L;

  @Test
  @DisplayName("默认顺序：领款人优先；没有领款人再依次回退受益人、出险人")
  void defaultPrefersPayeeThenBeneficiaryThenInsured() {
    ClaimParticipants all =
        participants(
            row(1L, StakeholderRole.INSURED, "出险人甲", ""),
            row(2L, StakeholderRole.BENEFICIARY, "受益人乙", ""),
            row(3L, StakeholderRole.PAYEE, "领款人丙", "person"));
    assertThat(PayeePolicy.defaults().resolve(all).stakeholder().getNameMasked()).isEqualTo("领款人丙");
    assertThat(PayeePolicy.defaults().resolve(all).sourceRole()).isEqualTo(StakeholderRole.PAYEE);

    ClaimParticipants noPayee =
        participants(
            row(1L, StakeholderRole.INSURED, "出险人甲", ""),
            row(2L, StakeholderRole.BENEFICIARY, "受益人乙", ""));
    assertThat(PayeePolicy.defaults().resolve(noPayee).sourceRole())
        .isEqualTo(StakeholderRole.BENEFICIARY);

    ClaimParticipants insuredOnly = participants(row(1L, StakeholderRole.INSURED, "出险人甲", ""));
    assertThat(PayeePolicy.defaults().resolve(insuredOnly).sourceRole())
        .isEqualTo(StakeholderRole.INSURED);
  }

  @Test
  @DisplayName("空清单是真实空：NONE 而不是 AMBIGUOUS，也不拿案件聚合的实名顶替")
  void emptyParticipantsYieldNone() {
    PayeePolicy.Resolution resolution = PayeePolicy.defaults().resolve(ClaimParticipants.empty());
    assertThat(resolution.status()).isEqualTo(PayeePolicy.Status.NONE);
    assertThat(resolution.stakeholder()).isNull();
    assertThat(resolution.ambiguous()).isFalse();
  }

  @Test
  @DisplayName("同一优先级多个候选人 fail-closed，不按 id 猜一个（按份额受领不能代选）")
  void ambiguousCandidatesFailClosed() {
    ClaimParticipants parties =
        participants(
            row(1L, StakeholderRole.PAYEE, "领款人甲", "person"),
            row(2L, StakeholderRole.PAYEE, "领款人乙", "person"),
            row(3L, StakeholderRole.INSURED, "出险人丙", ""));
    PayeePolicy.Resolution resolution = PayeePolicy.defaults().resolve(parties);

    assertThat(resolution.status()).isEqualTo(PayeePolicy.Status.AMBIGUOUS);
    assertThat(resolution.stakeholder()).isNull();
    assertThat(resolution.reason()).contains("2 位", "领款人");
  }

  @Test
  @DisplayName("租户配置改顺序后受益人优先；大小写与中文名都容错解析")
  void configuredOrderOverridesDefault() {
    PayeePolicy policy = PayeePolicy.from(Map.of("order", "beneficiary， INSURED , payee"));
    assertThat(policy.order())
        .containsExactly(
            StakeholderRole.BENEFICIARY, StakeholderRole.INSURED, StakeholderRole.PAYEE);
    assertThat(policy.fullyApplied()).isTrue();

    ClaimParticipants parties =
        participants(
            row(1L, StakeholderRole.PAYEE, "领款人丙", "person"),
            row(2L, StakeholderRole.BENEFICIARY, "受益人乙", ""));
    assertThat(policy.resolve(parties).stakeholder().getNameMasked()).isEqualTo("受益人乙");

    PayeePolicy byLabel = PayeePolicy.from(Map.of("order", List.of("受益人", "领款人")));
    assertThat(byLabel.order()).containsExactly(StakeholderRole.BENEFICIARY, StakeholderRole.PAYEE);
  }

  @Test
  @DisplayName("非法顺序项被逐条拒绝；全部非法时回落默认顺序而不是空顺序")
  void illegalConfigurationFallsBackToDefault() {
    PayeePolicy policy = PayeePolicy.from(Map.of("order", "REPORTER, 领款人, UNKNOWN"));
    assertThat(policy.order()).containsExactly(StakeholderRole.PAYEE);
    assertThat(policy.rejected()).containsKeys("REPORTER", "UNKNOWN");
    assertThat(policy.rejected().get("REPORTER")).contains("已忽略");

    PayeePolicy allBad = PayeePolicy.from(Map.of("order", "REPORTER,APPLICANT"));
    assertThat(allBad.order()).containsExactlyElementsOf(PayeePolicy.DEFAULT_ORDER);
    assertThat(allBad.rejected()).containsKey(PayeePolicy.CONFIG_KEY_ORDER);
  }

  @Test
  @DisplayName("重复角色只在首次位置生效；无配置/null 配置均为默认顺序")
  void duplicateAndMissingConfig() {
    PayeePolicy duplicate = PayeePolicy.from(Map.of("order", "INSURED, PAYEE, INSURED"));
    assertThat(duplicate.order()).containsExactly(StakeholderRole.INSURED, StakeholderRole.PAYEE);
    assertThat(duplicate.rejected()).containsKey("INSURED");
    assertThat(PayeePolicy.from(null).order()).containsExactlyElementsOf(PayeePolicy.DEFAULT_ORDER);
    assertThat(PayeePolicy.from(Map.of()).order())
        .containsExactlyElementsOf(PayeePolicy.DEFAULT_ORDER);
  }

  @Test
  @DisplayName("快照冻结来源角色与姓名，完整卡号先收敛为尾号再落库")
  void snapshotFreezesSelectedPartyAndMasksAccount() {
    // 模拟历史脏数据：上游误写完整卡号（带空格）
    ClaimStakeholder dirty =
        ClaimStakeholder.create(
            TENANT,
            CLAIM,
            StakeholderRole.PAYEE,
            "110101198203073693",
            "领款人丙",
            "",
            "",
            "PERSON",
            "6222 0212 3456 7890",
            Instant.now());
    dirty.setId(9L);
    assertThat(DisplayMask.bankAccount(dirty.getBankRef())).doesNotContain("6222 0212");

    PayeeSnapshot snapshot = PayeeSnapshot.of(dirty, StakeholderRole.PAYEE);
    assertThat(snapshot.stakeholderId()).isEqualTo(9L);
    assertThat(snapshot.sourceRole()).isEqualTo(StakeholderRole.PAYEE);
    assertThat(snapshot.name()).isEqualTo("领款人丙");
    assertThat(snapshot.collectType()).isEqualTo(CollectType.PERSON.code());
    assertThat(snapshot.accountRef()).endsWith("7890").doesNotContain("3456");
  }

  private static ClaimParticipants participants(ClaimStakeholder... rows) {
    return ClaimParticipants.of(CLAIM, TENANT, List.of(rows));
  }

  private static ClaimStakeholder row(
      long id, StakeholderRole role, String name, String collectType) {
    ClaimStakeholder stakeholder =
        ClaimStakeholder.create(
            TENANT,
            CLAIM,
            role,
            "110101198203073693",
            name,
            "",
            "",
            collectType,
            "招商银行(7890)",
            Instant.now());
    stakeholder.setId(id);
    return stakeholder;
  }
}
