package com.bone.claim.application;

import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.claim.event.ClaimSubmittedEvent;
import com.bone.claim.domain.model.stakeholder.ClaimStakeholder;
import com.bone.claim.domain.model.stakeholder.StakeholderRole;
import com.bone.claim.domain.repository.ClaimCaseRepository;
import com.bone.claim.domain.repository.ClaimStakeholderRepository;
import com.bone.core.annotation.NoDomainEvent;
import com.bone.core.tenant.context.TenantContextRunner;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 报案干系人留痕记录器（§9.5 A1 / PIPL 29 条）。
 *
 * <p>订阅进程内 {@link ClaimSubmittedEvent}（报案受理成功必发，由 {@code ClaimCase.accept} 在原事务发布）， 在事务提交后按
 * {claimId, role} 维度 append 一笔 {@code t_claim_stakeholder}。写路径显式 {@link TenantContextRunner#runAs}
 * 声明租户（AFTER_COMMIT 后线程上下文已清空），同 {@code ClaimCaseTrackRecorder} / {@code ClaimReviewRecordRecorder}
 * 范式；零改动任何 emitter 与团队在途的报案/建案改造文件。
 *
 * <p><b>本记录器只落「被保人」这一条必然存在的干系人</b>：案件聚合仅持久化 {@code insured_id_hash} （实名关联锚点，存真实证件号——见 {@code
 * ClaimStakeholder} 类注），故 INSURED 行以 {@code person_id_hash} 为身份锚、{@code name_masked}
 * 等字段按上游实际口径存储（签收链路已写真实姓名）。 报案人 / 申请人 / 领款人通常在报案受理命令中随 KYC 一并提交，但其结构化字段当前尚未进入聚合——
 * 属团队在途的报案受理富化改造范围，待其落地后在受理入口同批补 recorder 调用即可，本次不触碰以免与在途工作冲突。
 *
 * <p><b>E-5.4 豁免</b>：本记录器仅 append 干系人台账（合规中间态），领域事件已由发起受理的聚合在原事务中发布， 此处不再派发领域事件。
 */
@NoDomainEvent
@Slf4j
@Component
@RequiredArgsConstructor
public class ClaimStakeholderRecorder {

  private final ClaimCaseRepository claimCaseRepository;
  private final ClaimStakeholderRepository stakeholderRepository;

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
  public void onClaimSubmitted(ClaimSubmittedEvent event) {
    try {
      TenantContextRunner.runAs(
          event.tenantId(),
          () -> {
            ClaimCase claim = claimCaseRepository.findByClaimNo(event.tenantId(), event.claimNo());
            if (claim == null
                || claim.getInsuredIdHash() == null
                || claim.getInsuredIdHash().isBlank()) {
              // 未携带被保人证件号（不应发生）：不写空锚点行，避免噪音台账。
              return;
            }
            // 自动建案链路已按实名口径写入 INSURED 行（明文姓名/证件号，用户裁决）；
            // 这里只补普通报案缺失的干系人，避免把实名行覆盖成空遮蔽字段。
            java.util.List<ClaimStakeholder> existing =
                stakeholderRepository.findByClaimId(event.tenantId(), event.claimId());
            if (existing != null
                && existing.stream()
                    .anyMatch(s -> ClaimStakeholder.ROLE_INSURED.equals(s.getRole()))) {
              return;
            }
            // TODO(claim 干系人富化): 受理命令携报案人/申请人/领款人后，将下方「只落 INSURED」改为遍历事件中的
            //   stakeholder 列表按 role 逐条 create+save（ClaimStakeholder.create 入参已对齐，零新依赖）。
            stakeholderRepository.save(
                ClaimStakeholder.create(
                    event.tenantId(),
                    event.claimId(),
                    StakeholderRole.INSURED,
                    claim.getInsuredIdHash(),
                    "",
                    "",
                    "",
                    "",
                    "",
                    event.occurredAt()));
          });
    } catch (Exception e) {
      // 留痕落库失败不应回滚主流程；[AUDIT_WRITE_FAILED] 结构化标记供合规监控告警 + 人工 / 对账兜底。
      log.error(
          "[AUDIT_WRITE_FAILED] stake_holder claimId={} tenantId={} event={}",
          event.claimId(),
          event.tenantId(),
          event.getClass().getSimpleName(),
          e);
    }
  }
}
