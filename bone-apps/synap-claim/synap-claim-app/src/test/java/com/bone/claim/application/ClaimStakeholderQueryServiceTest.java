package com.bone.claim.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import com.bone.claim.adapter.web.dto.response.ClaimStakeholderResp;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.stakeholder.ClaimStakeholder;
import com.bone.claim.domain.model.stakeholder.StakeholderRole;
import com.bone.claim.domain.repository.ClaimCaseRepository;
import com.bone.claim.domain.repository.ClaimStakeholderRepository;
import com.bone.core.exception.BizException;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

/**
 * 干系人查询：角色顺序、掩码口径、案件不可见即 404。
 *
 * <p>这几条都是「看起来对、线上会错」的地方：顺序一乱审核员就要重新扫一遍找人； 姓名被掩码等于没给；404 不拦住就能靠 claimId 探测他租户案件。
 */
class ClaimStakeholderQueryServiceTest {

  private static final long TENANT = 0L;
  private static final long CLAIM_ID = 266400019001L;

  private ClaimCaseRepository claimCaseRepository;
  private ClaimStakeholderRepository stakeholderRepository;
  private TenantPort tenantPort;
  private ClaimStakeholderQueryService service;

  @BeforeEach
  void setUp() {
    claimCaseRepository = Mockito.mock(ClaimCaseRepository.class);
    stakeholderRepository = Mockito.mock(ClaimStakeholderRepository.class);
    tenantPort = Mockito.mock(TenantPort.class);
    service =
        new ClaimStakeholderQueryService(claimCaseRepository, stakeholderRepository, tenantPort);
    when(tenantPort.currentTenantId()).thenReturn(TENANT);
  }

  @Test
  @DisplayName("按核对顺序返回：出险人 → 领款人 → 受益人，与落库顺序无关")
  void ordersByReviewSequence() {
    when(claimCaseRepository.findById(CLAIM_ID)).thenReturn(caseOf(CLAIM_ID, TENANT));
    // 故意按「受益人 / 领款人 / 出险人」的逆序落库
    when(stakeholderRepository.findByClaimId(TENANT, CLAIM_ID))
        .thenReturn(
            List.of(
                stakeholder(ClaimStakeholder.ROLE_BENEFICIARY, "受益人二", "362332201401278751"),
                stakeholder(ClaimStakeholder.ROLE_PAYEE, "王一加", "2025-08921"),
                stakeholder(ClaimStakeholder.ROLE_INSURED, "小米一", "110101198203073693")));

    List<ClaimStakeholderResp> rows = service.list(CLAIM_ID);

    assertThat(rows)
        .extracting(ClaimStakeholderResp::role)
        .containsExactly("INSURED", "PAYEE", "BENEFICIARY");
    assertThat(rows)
        .extracting(ClaimStakeholderResp::roleLabel)
        .containsExactly("出险人", "领款人", "受益人");
  }

  @Test
  @DisplayName("姓名明文、证件与手机掩码：审核要核对姓名，但不应拿到完整证件号")
  void masksIdButKeepsName() {
    when(claimCaseRepository.findById(CLAIM_ID)).thenReturn(caseOf(CLAIM_ID, TENANT));
    when(stakeholderRepository.findByClaimId(TENANT, CLAIM_ID))
        .thenReturn(
            List.of(stakeholder(ClaimStakeholder.ROLE_INSURED, "小米一", "110101198203073693")));

    ClaimStakeholderResp row = service.list(CLAIM_ID).get(0);

    assertThat(row.name()).isEqualTo("小米一");
    assertThat(row.idNoMasked()).isEqualTo("110101********3693");
    assertThat(row.idNoMasked()).doesNotContain("198203");
  }

  @Test
  @DisplayName("他租户案件一律 404：不能凭 claimId 读到别人的姓名与证件尾号")
  void otherTenantIsNotFound() {
    when(claimCaseRepository.findById(CLAIM_ID)).thenReturn(caseOf(CLAIM_ID, TENANT + 1));

    assertThatThrownBy(() -> service.list(CLAIM_ID))
        .isInstanceOf(BizException.class)
        .satisfies(
            ex ->
                assertThat(((BizException) ex).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.CLAIM_NOT_FOUND));
  }

  @Test
  @DisplayName("案件存在但未登记干系人：返回空清单，不报错也不补假数据")
  void emptyWhenNoStakeholder() {
    when(claimCaseRepository.findById(CLAIM_ID)).thenReturn(caseOf(CLAIM_ID, TENANT));
    when(stakeholderRepository.findByClaimId(TENANT, CLAIM_ID)).thenReturn(List.of());

    assertThat(service.list(CLAIM_ID)).isEmpty();
  }

  @Test
  @DisplayName("历史角色码大小写漂移时归一到枚举，前端不会因 key 不一致漏人")
  void normalizesLegacyRoleCode() {
    when(claimCaseRepository.findById(CLAIM_ID)).thenReturn(caseOf(CLAIM_ID, TENANT));
    when(stakeholderRepository.findByClaimId(TENANT, CLAIM_ID))
        .thenReturn(List.of(stakeholder("payee", "王一加", "2025-08921")));

    ClaimStakeholderResp row = service.list(CLAIM_ID).get(0);

    assertThat(row.role()).isEqualTo("PAYEE");
    assertThat(row.roleLabel()).isEqualTo("领款人");
  }

  @Test
  @DisplayName("领款账户即使误存完整卡号，响应也只给后 4 位；类型编码与关系中文名统一")
  void masksFullBankAccountAndNormalizesCollectType() {
    when(claimCaseRepository.findById(CLAIM_ID)).thenReturn(caseOf(CLAIM_ID, TENANT));
    ClaimStakeholder payee =
        ClaimStakeholder.create(
            TENANT,
            CLAIM_ID,
            StakeholderRole.PAYEE,
            "2025-08921",
            "王一加",
            "妻子",
            "",
            "PERSON",
            "中国银行 6222021234567890123",
            Instant.now());
    when(stakeholderRepository.findByClaimId(TENANT, CLAIM_ID)).thenReturn(List.of(payee));

    ClaimStakeholderResp row = service.list(CLAIM_ID).get(0);

    assertThat(row.accountMasked()).isEqualTo("中国银行 ***************0123");
    assertThat(row.accountMasked()).doesNotContain("622202123456");
    assertThat(row.collectType()).isEqualTo("person");
    assertThat(row.relation()).isEqualTo("配偶");
  }

  private static ClaimCase caseOf(long id, long tenantId) {
    ClaimCase claim =
        ClaimCase.draft(
            id,
            tenantId,
            2664000190011L,
            "890000029275",
            782601716922056704L,
            "110101198203073693",
            "OUTPATIENT",
            null,
            "102225Z",
            Instant.parse("2026-04-10T07:58:12Z"),
            "266400019001",
            "pk-tpa-sign-266400019-266400019001",
            "",
            List.of(
                com.bone.claim.domain.model.claim.ClaimItem.of(
                    1L,
                    tenantId,
                    id,
                    "治疗费",
                    "Z554",
                    com.bone.claim.domain.model.claim.valueobject.ItemCategory.SERVICE,
                    java.math.BigDecimal.ONE,
                    java.math.BigDecimal.TEN,
                    java.math.BigDecimal.TEN)));
    return claim;
  }

  private static ClaimStakeholder stakeholder(String role, String name, String idNo) {
    return ClaimStakeholder.create(
        TENANT, CLAIM_ID, role, idNo, name, "", "", "person", "", Instant.now());
  }
}
