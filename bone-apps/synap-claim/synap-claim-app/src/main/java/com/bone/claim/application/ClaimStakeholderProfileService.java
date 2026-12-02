package com.bone.claim.application;

import com.bone.claim.adapter.web.dto.request.StakeholderProfileReq;
import com.bone.claim.adapter.web.dto.response.ClaimStakeholderResp;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.stakeholder.BenefitShare;
import com.bone.claim.domain.model.stakeholder.BusinessIdentity;
import com.bone.claim.domain.model.stakeholder.ClaimParticipants;
import com.bone.claim.domain.model.stakeholder.ClaimStakeholder;
import com.bone.claim.domain.model.stakeholder.RelationScope;
import com.bone.claim.domain.repository.ClaimCaseRepository;
import com.bone.claim.domain.repository.ClaimStakeholderRepository;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 干系人扩展信息补录（关系三视角 / 受益份额 / 对公主体）。
 *
 * <p><b>为什么单独一个写服务</b>：读侧 {@link ClaimStakeholderQueryService}
 * 只做取数与展示，写侧要处理租户隔离、乐观锁、跨行份额校验；混在一起会让只读端点背上事务与权限面。
 *
 * <p><b>不可覆盖实名</b>：请求 DTO 显式拒绝实名/角色/账户字段。这里再查一次目标行必须属于同一案件同一租户——就算有人绕过 DTO 直接调服务，也拿不到别的案子的行。
 *
 * <p><b>份额是校验不是计算</b>：{@link ClaimParticipants#validateBenefitShares()}
 * 只保证事实自洽，不按份额拆金额；出金金额由理算/核赔决定。
 */
@Service
@RequiredArgsConstructor
@com.bone.core.annotation.NoDomainEvent
public class ClaimStakeholderProfileService {

  private final ClaimCaseRepository claimCaseRepository;
  private final ClaimStakeholderRepository stakeholderRepository;
  private final TenantPort tenantPort;

  /**
   * 补录扩展信息；返回更新后的完整干系人清单（前端直接替换本地缓存，避免再发一次 GET）。
   *
   * @param expectedVersion 客户端看到的版本号（乐观锁），不匹配返回 409
   */
  @Transactional
  public List<ClaimStakeholderResp> update(
      long claimId, long stakeholderId, long expectedVersion, StakeholderProfileReq req) {
    long tenantId = tenantPort.currentTenantId();
    ClaimCase claim = claimCaseRepository.findById(claimId);
    if (claim == null || !Long.valueOf(tenantId).equals(claim.getTenantId())) {
      throw ClaimErrors.supplier(ClaimErrorCodes.CLAIM_NOT_FOUND, claimId).get();
    }
    if (req.hasForbiddenKeys()) {
      throw ClaimErrors.supplier(
              ClaimErrorCodes.SC_CLAIM_STAKEHOLDER_PROFILE_INVALID, "禁止在此端点修改实名/角色/账户/单列关系")
          .get();
    }

    ClaimStakeholder target = stakeholderRepository.findById(stakeholderId);
    if (target == null
        || !Long.valueOf(tenantId).equals(target.getTenantId())
        || !Long.valueOf(claimId).equals(target.getClaimId())) {
      throw ClaimErrors.of(
          ClaimErrorCodes.SC_CLAIM_STAKEHOLDER_NOT_FOUND,
          "干系人 " + stakeholderId + " 不属于案件 " + claimId);
    }
    if (!Long.valueOf(expectedVersion).equals(target.getVersion())) {
      throw ClaimErrors.supplier(
              ClaimErrorCodes.SC_CLAIM_STAKEHOLDER_VERSION_CONFLICT,
              "期望版本 " + expectedVersion + "，当前 " + target.getVersion())
          .get();
    }

    RelationScope relations =
        new RelationScope(
            req.getRelationToInsured(),
            req.getRelationToApplicant(),
            req.getRelationToBeneficiary());
    BenefitShare benefit = new BenefitShare(req.getBenefitPercentage(), req.getRelatedBenefitId());
    BusinessIdentity business =
        new BusinessIdentity(
            req.getBusinessType(),
            req.getBusinessName(),
            req.getBusinessLicenseNo(),
            req.getBusinessLegalPerson());

    // 值域校验先于写库：错误输入不产生任何持久化副作用。
    if (!benefit.valid()) {
      throw ClaimErrors.supplier(
              ClaimErrorCodes.SC_CLAIM_STAKEHOLDER_PROFILE_INVALID, "受益份额必须在 0..100 之间")
          .get();
    }
    if (!business.validForCompany()) {
      throw ClaimErrors.supplier(
              ClaimErrorCodes.SC_CLAIM_STAKEHOLDER_PROFILE_INVALID, "对公主体必须登记企业名称与统一社会信用代码")
          .get();
    }
    target.enrich(relations, benefit, business);

    // 跨行事实在整份清单上校验：改一条受益人的份额可能影响另一条的合计语义。
    List<ClaimStakeholder> rows = stakeholderRepository.findByClaimId(tenantId, claimId);
    ClaimParticipants participants = ClaimParticipants.of(claimId, tenantId, rows);
    try {
      participants.validateBenefitShares();
      participants.validateRelatedBenefit();
    } catch (IllegalArgumentException ex) {
      throw ClaimErrors.supplier(ClaimErrorCodes.SC_CLAIM_BENEFIT_SHARE_INVALID, ex.getMessage())
          .get();
    }

    stakeholderRepository.save(target);
    // 返回更新后的清单：用刚落库的目标行替换原行，避免仓储缓存造成的「返回还是旧值」。
    List<ClaimStakeholderResp> result =
        ClaimParticipants.of(claimId, tenantId, replace(rows, target)).ordered().stream()
            .map(ClaimStakeholderResp::of)
            .toList();
    return result;
  }

  private static List<ClaimStakeholder> replace(
      List<ClaimStakeholder> rows, ClaimStakeholder target) {
    return rows.stream()
        .map(r -> Long.valueOf(r.getId()).equals(target.getId()) ? target : r)
        .toList();
  }
}
