package com.bone.claim.application;

import com.bone.claim.adapter.web.dto.response.ClaimStakeholderResp;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.stakeholder.ClaimParticipants;
import com.bone.claim.domain.model.stakeholder.ClaimStakeholder;
import com.bone.claim.domain.repository.ClaimCaseRepository;
import com.bone.claim.domain.repository.ClaimStakeholderRepository;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 赔案干系人查询（出险人 / 领款人 / 受益人 / 报案人 / 申请人）。
 *
 * <p><b>为什么要先校验案件可见性</b>：干系人表按 {@code claim_id} 取，不带租户条件时，知道一个他租户的 claimId 就能读到别人的姓名与证件尾号
 * ——这比案件详情泄露得更彻底。故先走与案件详情同口径的「租户内查不到即 404」（§11.3 防枚举），再取人员清单。
 *
 * <p><b>为什么单独成一个服务</b>：{@code ClaimCaseApplicationService} 已是写路径主干（受理/分配/初审/核赔/复核），把只读的
 * 人员查询塞进去会让它继续膨胀，也会让「改受理逻辑」与「改展示口径」互相牵连。读侧独立，依赖面只有两个仓储。
 */
@Service
@RequiredArgsConstructor
public class ClaimStakeholderQueryService {

  private final ClaimCaseRepository claimCaseRepository;
  private final ClaimStakeholderRepository stakeholderRepository;
  private final TenantPort tenantPort;

  /** 按案件取干系人清单（已按核对顺序排序）；案件不可见 → 404。 */
  @Transactional(readOnly = true)
  public List<ClaimStakeholderResp> list(long claimId) {
    long tenantId = tenantPort.currentTenantId();
    ClaimCase claim = claimCaseRepository.findById(claimId);
    if (claim == null || !Long.valueOf(tenantId).equals(claim.getTenantId())) {
      throw ClaimErrors.supplier(ClaimErrorCodes.CLAIM_NOT_FOUND, claimId).get();
    }
    List<ClaimStakeholder> rows = stakeholderRepository.findByClaimId(tenantId, claimId);
    // 顺序、分组、同案同租户校验都属于领域语义，收在 ClaimParticipants；应用层只做取数与可见性校验。
    return ClaimParticipants.of(claimId, tenantId, rows).ordered().stream()
        .map(ClaimStakeholderResp::of)
        .toList();
  }
}
