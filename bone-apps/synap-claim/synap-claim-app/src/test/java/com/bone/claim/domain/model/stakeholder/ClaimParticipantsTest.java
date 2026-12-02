package com.bone.claim.domain.model.stakeholder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 干系人集合：顺序是业务事实，跨案件/跨租户混行必须 fail-closed。 */
class ClaimParticipantsTest {

  private static final long TENANT = 0L;
  private static final long CLAIM = 266400019001L;

  @Test
  @DisplayName("按出险人→领款人→受益人排序，与落库顺序无关")
  void ordersByReviewSequence() {
    ClaimParticipants parties =
        ClaimParticipants.of(
            List.of(
                row(3L, ClaimStakeholder.ROLE_BENEFICIARY, "受益人二", CLAIM),
                row(2L, ClaimStakeholder.ROLE_PAYEE, "王一加", CLAIM),
                row(1L, ClaimStakeholder.ROLE_INSURED, "小米一", CLAIM)));

    assertThat(parties.ordered())
        .extracting(ClaimStakeholder::getNameMasked)
        .containsExactly("小米一", "王一加", "受益人二");
    assertThat(parties.payees()).hasSize(1);
    assertThat(parties.beneficiaries()).hasSize(1);
    assertThat(parties.has(StakeholderRole.INSURED)).isTrue();
    assertThat(parties.hasPayee()).isTrue();
    assertThat(parties.isEmpty()).isFalse();
  }

  @Test
  @DisplayName("未知角色排最后且保留原码，不丢人也不猜角色")
  void unknownRoleGoesLast() {
    ClaimParticipants parties =
        ClaimParticipants.of(
            List.of(
                row(1L, "CUSTOM", "未知角色", CLAIM),
                row(2L, ClaimStakeholder.ROLE_INSURED, "小米一", CLAIM)));

    assertThat(parties.ordered())
        .extracting(ClaimStakeholder::getRole)
        .containsExactly("INSURED", "CUSTOM");
  }

  @Test
  @DisplayName("混入其它案件或租户的行直接拒绝，防止拼出假清单")
  void rejectsForeignRows() {
    assertThatThrownBy(
            () ->
                ClaimParticipants.of(
                    List.of(
                        row(1L, ClaimStakeholder.ROLE_INSURED, "小米一", CLAIM),
                        row(2L, ClaimStakeholder.ROLE_PAYEE, "别人", CLAIM + 1))))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("其它案件");

    ClaimStakeholder foreign = row(2L, ClaimStakeholder.ROLE_PAYEE, "别人", CLAIM);
    foreign.setTenantId(TENANT + 1);
    assertThatThrownBy(
            () ->
                ClaimParticipants.of(
                    List.of(row(1L, ClaimStakeholder.ROLE_INSURED, "小米一", CLAIM), foreign)))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("其它租户");
  }

  @Test
  @DisplayName("带期望归属构造：整份清单属于别的案件/租户也拒绝，不只校验内部一致")
  void rejectsWrongExpectedOwner() {
    List<ClaimStakeholder> rows = List.of(row(1L, ClaimStakeholder.ROLE_INSURED, "小米一", CLAIM));

    assertThat(ClaimParticipants.of(CLAIM, TENANT, rows).size()).isEqualTo(1);
    assertThatThrownBy(() -> ClaimParticipants.of(CLAIM + 1, TENANT, rows))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("不属于目标案件");
    assertThatThrownBy(() -> ClaimParticipants.of(CLAIM, TENANT + 1, rows))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("不属于目标租户");
  }

  @Test
  @DisplayName("返回的清单只读；空清单是真实空，不是读取失败")
  void immutableAndEmpty() {
    ClaimParticipants parties =
        ClaimParticipants.of(List.of(row(1L, ClaimStakeholder.ROLE_INSURED, "小米一", CLAIM)));
    assertThatThrownBy(() -> parties.ordered().clear())
        .isInstanceOf(UnsupportedOperationException.class);

    ClaimParticipants empty = ClaimParticipants.of(List.of());
    assertThat(empty.isEmpty()).isTrue();
    assertThat(empty.size()).isZero();
    assertThat(empty.payees()).isEmpty();
    assertThat(empty.hasPayee()).isFalse();
    assertThat(ClaimParticipants.of(null).isEmpty()).isTrue();
  }

  private static ClaimStakeholder row(long id, String role, String name, long claimId) {
    ClaimStakeholder stakeholder =
        ClaimStakeholder.create(
            TENANT, claimId, role, "110101198203073693", name, "", "", "person", "", Instant.now());
    stakeholder.setId(id);
    return stakeholder;
  }
}
