package com.bone.claim.application;

import com.bone.claim.adapter.web.dto.response.ClaimStakeholderResp;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.stakeholder.ClaimStakeholder;
import com.bone.claim.domain.repository.ClaimCaseRepository;
import com.bone.claim.domain.repository.ClaimStakeholderRepository;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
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

  /**
   * 展示顺序 = 审核员核对顺序：先看「出险的是谁」，再看「钱付给谁」，最后看「谁在办」。
   *
   * <p>不按 id/创建顺序返回：角色顺序是业务事实，让前端再排一次等于把口径复制到第二处。
   */
  private static final List<String> ROLE_ORDER =
      List.of(
          ClaimStakeholder.ROLE_INSURED,
          ClaimStakeholder.ROLE_PAYEE,
          ClaimStakeholder.ROLE_BENEFICIARY,
          ClaimStakeholder.ROLE_APPLICANT,
          ClaimStakeholder.ROLE_REPORTER);

  private static final Map<String, Integer> ROLE_RANK = rank();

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
    if (rows == null || rows.isEmpty()) {
      return List.of();
    }
    return rows.stream()
        .sorted(
            Comparator.comparingInt(
                    (ClaimStakeholder s) -> ROLE_RANK.getOrDefault(s.getRole(), Integer.MAX_VALUE))
                .thenComparing(s -> s.getId() == null ? 0L : s.getId()))
        .map(ClaimStakeholderResp::of)
        .toList();
  }

  private static Map<String, Integer> rank() {
    Map<String, Integer> map = new java.util.HashMap<>();
    for (int i = 0; i < ROLE_ORDER.size(); i++) {
      map.put(ROLE_ORDER.get(i), i);
    }
    return Map.copyOf(map);
  }
}
