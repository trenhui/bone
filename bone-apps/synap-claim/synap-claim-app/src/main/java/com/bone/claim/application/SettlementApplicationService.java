package com.bone.claim.application;

import com.bone.claim.application.port.out.PayeeResolutionPort;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.application.port.out.TriageLimitsPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.common.DisplayMask;
import com.bone.claim.domain.model.adjustment.Adjustment;
import com.bone.claim.domain.model.claim.projection.ClaimWithItemsProjection;
import com.bone.claim.domain.model.policy.ClaimPolicy;
import com.bone.claim.domain.model.settlement.AccountType;
import com.bone.claim.domain.model.settlement.PayeeSnapshot;
import com.bone.claim.domain.model.settlement.SettlementOrder;
import com.bone.claim.domain.model.stakeholder.ClaimParticipants;
import com.bone.claim.domain.model.stakeholder.CollectType;
import com.bone.claim.domain.model.stakeholder.PayeePolicy;
import com.bone.claim.domain.repository.AdjustmentRepository;
import com.bone.claim.domain.repository.ClaimPolicyRepository;
import com.bone.claim.domain.repository.ClaimStakeholderRepository;
import com.bone.claim.domain.repository.SettlementRepository;
import com.bone.core.domain.event.DomainEventPublisher;
import com.bone.core.exception.DomainException;
import com.bone.core.util.DistributedIdGenerator;
import java.math.BigDecimal;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A7 资金应用服务（结算编排）。
 *
 * <p>每个写方法只持久化 {@code SettlementOrder} 一个聚合（CORE-06）；额度占用/释放/确认/退款经 {@link QuotaApplicationService}
 * 完成。
 *
 * <p><b>事务边界（2026-10-31 资金 P0 修复）</b>：额度方法改为 {@code REQUIRED}，<b>加入本服务的事务</b>， 于是「结算单状态 + 个人账 +
 * 责任账」三者<b>同事务、要么全成要么全败</b>。
 *
 * <p>此前额度方法用 {@code REQUIRES_NEW} 独立事务，两本账与结算单分属三个事务 ⇒ 任一环节失败都会留下 "账已动、单未动" 的账实不符（个人账已解冻不回滚 /
 * 钱已扣但结算单未付 / 无结算单的幽灵预占）， 且结算单会永久卡死、无法再取消。这是一处<b>经登记的 CORE-06 例外</b>（同库本地跨聚合事务）， 业务不变量、失败语义与并发成本见
 * {@code QuotaApplicationService} 类注释与 impl-log 第 16 分册。
 */
@Service
@RequiredArgsConstructor
public class SettlementApplicationService {

  private final SettlementRepository settlementRepository;
  private final QuotaApplicationService quotaApplicationService;
  private final IndemnityApplicationService indemnityApplicationService;
  private final ClaimCaseApplicationService claimCaseApplicationService;
  private final TenantPort tenantPort;
  private final DomainEventPublisher domainEventPublisher;
  private final AdjustmentRepository adjustmentRepository;
  private final TriageLimitsPort triageLimitsPort;
  private final ClaimPolicyRepository claimPolicyRepository;
  private final InsurerPushWriter insurerPushWriter;
  private final ClaimStakeholderRepository claimStakeholderRepository;
  private final PayeeResolutionPort payeeResolutionPort;

  /**
   * 结算单响应（沿用既有 5 字段，追加收款人快照字段；老客户端忽略新字段即可）。
   *
   * <p>账号字段走掩码口径：即便历史行的 {@code payee_account_ref} 有完整卡号，出响应前仍再收敛一次。
   */
  public record SettlementResult(
      String settlementNo,
      Long claimId,
      BigDecimal amount,
      String fundingStage,
      Integer attempt,
      Long payeeStakeholderId,
      String payeeRole,
      String payeeName,
      String payeeCollectType,
      String payeeAccountMasked) {}

  /**
   * 建结算单 + 软占额度（幂等：同 claim+attempt 已存在且未终态 → 返回首次结果）。
   *
   * @param attempt 占额周期序号（§7.5）：同一案件多轮退款/重占时递增
   */
  @Transactional
  public SettlementResult create(
      long claimId, int attempt, AccountType accountType, String operatorId) {
    long tenantId = tenantPort.currentTenantId();

    SettlementOrder latest = settlementRepository.findLatestByClaimId(claimId);
    if (latest != null
        && latest.getAttempt() == attempt
        && !latest.fundingStageEnum().isTerminal()) {
      return toResult(latest); // 幂等返回首次
    }

    // 资金路径 fail-closed：先于任何写入判定「账实是否可读」。
    // 理算侧不直接 422，是因为结果还要给人看；但占额是把钱从账本上划走的动作，账实不明时记账即超赔风险。
    //
    // 为什么不能只靠下游 loadLiability 的「找不到账户」兜底：那一步发生在 settlementOrder 落库与个人账软占
    // 之后。额度方法现已加入本事务（REQUIRED），所以那一步失败会把「结算单 + 两本账」一起回滚，
    // 不会留下"没有结算单对应的幽灵预占"（这正是旧 REQUIRES_NEW 语义下的 P0 洞）。
    // 但**先判后写**仍要保留：fail-fast 的报错语义（账实不可读）比"写了一半再回滚"更准确，
    // 也避免占用数据库事务做注定回滚的写。
    IndemnityApplicationService.AdjustmentResult adj = indemnityApplicationService.latest(claimId);
    if (adj == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_ADJUST_NOT_FOUND, claimId);
    }
    if (!adj.accumulationAvailable()) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_QUOTA_NOT_FOUND, claimId);
    }
    // 状态闸：能读到金额 ≠ 可据此出金。此前只判「有理算」，不判这一版理算是否还有效——
    //   · ROLLBACKED（已回滚）→ 建单等于为已作废的理算重新占额；
    //   · UNFROZEN（已解冻、待重算）→ 依据是上一版口径。
    // 金额对不对看 totalAmount，能不能用要看 resultStatus：同一行记录，两个不同判据。
    requireSettleableAdjustment(claimId);

    BigDecimal amount = adj.totalAmount();
    ClaimWithItemsProjection ctx = claimCaseApplicationService.getClaimWithItems(claimId).get(0);

    // 收款人决议：顺序来自租户配置（不同保司口径不同），人选来自已校验归属的干系人清单。
    // 多候选不按 id 猜一个——按份额受领的对象由系统代选就是错赔；此处 fail-closed，先于任何写入。
    PayeePolicy policy = payeeResolutionPort.payeePolicy(tenantId);
    ClaimParticipants participants =
        ClaimParticipants.of(
            claimId, tenantId, claimStakeholderRepository.findByClaimId(tenantId, claimId));
    PayeePolicy.Resolution resolution = policy.resolve(participants);
    if (resolution.ambiguous()) {
      throw new DomainException(
          "收款人无法唯一决议（claimId="
              + claimId
              + "，策略顺序="
              + policy.order()
              + "）："
              + resolution.reason()
              + "；本单未创建，也未占用额度");
    }
    PayeeSnapshot payee =
        resolution.resolved()
            ? PayeeSnapshot.of(resolution.stakeholder(), resolution.sourceRole())
            : null;

    String settlementNo = "SO" + claimId + "-" + attempt;
    // 额度年度由理算侧单点裁决（同一方法，读写两侧不会各算一次）：年度是账户行键的一部分，
    // 读侧看 A 年、写侧记 B 年，等于同一笔钱存在两本账。
    int quotaYear = indemnityApplicationService.quotaYear(claimId);

    SettlementOrder order =
        SettlementOrder.create(
            DistributedIdGenerator.generateLongId(),
            tenantId,
            settlementNo,
            claimId,
            ctx.getClaimNo(),
            amount,
            accountType,
            attempt,
            payee);
    settlementRepository.insert(order);

    // ① 个人账软占（与结算单同事务）
    quotaApplicationService.reserve(
        tenantId,
        ctx.getInsuredIdHash(),
        ctx.getPolicyNo(),
        ctx.getPlanId(),
        quotaYear,
        claimId,
        ctx.getClaimNo(),
        amount,
        settlementNo,
        attempt);

    // ② 责任账软占 + 免赔消抵回写（第二本账，仍在同一事务内）。
    //    只做 ① 不做 ② ⇒ 责任限额永远是配置常量、免赔永远从全额重扣：一案一满额、一案一免赔。
    //    ② 失败 ⇒ ① 与结算单一起回滚，不会留下"有个人账预占、无责任账对应"的幽灵占用。
    quotaApplicationService.reserveLiability(
        tenantId,
        ctx.getInsuredIdHash(),
        ctx.getPolicyNo(),
        ctx.getPlanId(),
        quotaYear,
        adj.liabilityUuid(),
        adj.sharedCode(),
        claimId,
        ctx.getClaimNo(),
        amount,
        adj.deductibleApplied(),
        settlementNo,
        attempt,
        // 日限额（Q-05）的业务日：与理算读侧同一口径（发票日期 / 赔案受理日）。
        // 读的时候看 A 天、写的时候记 B 天，跨天补赔场景下日限额必然错配，故由同一处推导。
        indemnityApplicationService.dailyWindow(claimId));

    domainEventPublisher.publishFrom(order);
    return toResult(order);
  }

  /**
   * 审核通过（第一道认证）：小额直接硬预占，≥1 万进入复核冻结。
   *
   * <p>职责分离的比较基准（第一审核人）取自赔案聚合的 {@code firstReviewerId}——那是经 token 认证、
   * 实际领取核赔任务的人。该值<b>不再接受调用方传入</b>：由客户端指定「谁被排除在复核之外」等于自我豁免。
   *
   * <p>复核人名单同样没有入参：大额的第二道认证由 {@link #confirmReview} 以另一个真实身份完成。
   */
  @Transactional
  public SettlementResult auditPass(long claimId, String operatorId) {
    SettlementOrder order = requireMutable(claimId);
    String firstReviewerId =
        claimCaseApplicationService.getClaimWithItems(claimId).get(0).getFirstReviewerId();
    // 双人复核门经 TriageLimits 外置（feature_toggle，§11.4）：未配置回落代码基线 1 万，配置只能收紧不放开。
    BigDecimal dualReviewThreshold =
        triageLimitsPort.triageLimits(tenantPort.currentTenantId()).limits().dualReviewAmount();
    order.auditPass(operatorId, firstReviewerId, dualReviewThreshold);
    settlementRepository.save(order);
    domainEventPublisher.publishFrom(order);
    return toResult(order);
  }

  /**
   * 大额复核放行（第二道认证）：{@code REVIEW_FREEZE → HARD_RESERVED}。
   *
   * <p>复核人与审核发起人的区分由聚合判定（同一个 userId 会被拒），本层不提供任何「指定复核人」参数。
   */
  @Transactional
  public SettlementResult confirmReview(long claimId, String operatorId) {
    SettlementOrder order = requireMutable(claimId);
    String firstReviewerId =
        claimCaseApplicationService.getClaimWithItems(claimId).get(0).getFirstReviewerId();
    order.confirmReview(operatorId, firstReviewerId);
    settlementRepository.save(order);
    domainEventPublisher.publishFrom(order);
    return toResult(order);
  }

  /** 支付成功（PAID）：额度 frozen→claim 确认扣减。 */
  @Transactional
  public SettlementResult pay(long claimId, String operatorId) {
    SettlementOrder order = requireMutable(claimId);
    order.pay(operatorId);
    settlementRepository.save(order);

    BigDecimal amount = order.getAmount();
    ClaimWithItemsProjection ctx = claimCaseApplicationService.getClaimWithItems(claimId).get(0);
    int attempt = order.getAttempt();
    int quotaYear = indemnityApplicationService.quotaYear(claimId);
    quotaApplicationService.confirmPay(
        order.getTenantId(),
        ctx.getInsuredIdHash(),
        ctx.getPolicyNo(),
        ctx.getPlanId(),
        quotaYear,
        claimId,
        order.getClaimNo(),
        amount,
        order.getSettlementNo(),
        attempt);

    // 责任账 frozen→claimed（第二本账，同一事务内 ⇒ 结算单不会"已扣钱却未支付"）
    quotaApplicationService.confirmLiabilityPay(
        order.getTenantId(),
        ctx.getInsuredIdHash(),
        ctx.getPolicyNo(),
        ctx.getPlanId(),
        quotaYear,
        adjustment(claimId).liabilityUuid(),
        adjustment(claimId).sharedCode(),
        claimId,
        order.getClaimNo(),
        amount,
        order.getSettlementNo(),
        attempt);

    // 小额直付结案（42 → 50）：大额案在双人复核通过时已终态（44→50），此处按状态幂等跳过。
    // 没有这一步，<1 万案件支付完成后永远停在 ADJUSTED——不能结案、进不了后督抽检样本。
    com.bone.claim.domain.model.claim.ClaimCase claim =
        claimCaseApplicationService.getClaimAggregate(claimId);
    if (claim.status() == com.bone.claim.domain.model.claim.valueobject.ClaimStatus.ADJUSTED) {
      claim.finishUponPaid(operatorId);
      claimCaseApplicationService.saveClaim(claim);
    }

    // 结案报送保司（ADR-0021）：与支付、结案同事务写一条 INSURER_PUSH 到 Outbox，
    // 保存成功则推送事件必在库；中继按 PENDING→SENT 投递、失败退避重试、耗尽进死信。
    // 小额在此结案、大额在双人复核时已终态，两条路径都经此登记（writer 内按 claimId 幂等）。
    ClaimPolicy policy = claimPolicyRepository.findByPolicyNo(ctx.getPolicyNo());
    insurerPushWriter.appendOnFinish(
        order.getTenantId(),
        claimId,
        order.getClaimNo(),
        ctx.getReportNo(),
        ctx.getPolicyNo(),
        policy == null ? "" : policy.getInsurerPolicyNo(),
        policy == null ? "" : policy.getBizIdentityCode(),
        policy == null ? "" : policy.getInsurerName(),
        amount,
        operatorId);

    domainEventPublisher.publishFrom(order);
    return toResult(order);
  }

  /** 撤销 / 拒赔 / 支付失败 → 释放预占。 */
  @Transactional
  public SettlementResult cancel(long claimId, String operatorId, boolean payFailed) {
    SettlementOrder order = requireMutable(claimId);
    order.cancel(operatorId, payFailed);
    settlementRepository.save(order);

    BigDecimal amount = order.getAmount();
    ClaimWithItemsProjection ctx = claimCaseApplicationService.getClaimWithItems(claimId).get(0);
    // 释放/退款必须落到<b>原占额那条账户行</b>：年度由同一方法按赔案业务日裁决，
    // 因此跨年释放（去年占额、今年撤销）仍回到去年那一行，不会去今年那本账上"凭空还钱"。
    int quotaYear = indemnityApplicationService.quotaYear(claimId);
    quotaApplicationService.release(
        order.getTenantId(),
        ctx.getInsuredIdHash(),
        ctx.getPolicyNo(),
        ctx.getPlanId(),
        quotaYear,
        claimId,
        order.getClaimNo(),
        amount,
        order.getSettlementNo(),
        order.getAttempt());

    // 责任账：frozen 归还 + 已消抵免赔回退（不回退免赔 ⇒ 客户下一案要重新消化一笔没赔出去的免赔）
    IndemnityApplicationService.AdjustmentResult adj = adjustment(claimId);
    quotaApplicationService.releaseLiability(
        order.getTenantId(),
        ctx.getInsuredIdHash(),
        ctx.getPolicyNo(),
        ctx.getPlanId(),
        quotaYear,
        adj.liabilityUuid(),
        adj.sharedCode(),
        claimId,
        order.getClaimNo(),
        amount,
        adj.deductibleApplied(),
        order.getSettlementNo(),
        order.getAttempt());

    domainEventPublisher.publishFrom(order);
    return toResult(order);
  }

  /** 已付退票退款（REFUNDED）：红冲并回冲 claimed。 */
  @Transactional
  public SettlementResult refund(long claimId, String operatorId) {
    SettlementOrder order = requireMutable(claimId);
    if (!order.isPaid()) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_SETTLEMENT_CONFLICT, claimId);
    }
    order.refund(operatorId);
    settlementRepository.save(order);

    BigDecimal amount = order.getAmount();
    ClaimWithItemsProjection ctx = claimCaseApplicationService.getClaimWithItems(claimId).get(0);
    int quotaYear = indemnityApplicationService.quotaYear(claimId);
    quotaApplicationService.refund(
        order.getTenantId(),
        ctx.getInsuredIdHash(),
        ctx.getPolicyNo(),
        ctx.getPlanId(),
        quotaYear,
        claimId,
        order.getClaimNo(),
        amount,
        order.getSettlementNo(),
        order.getAttempt());

    IndemnityApplicationService.AdjustmentResult adj = adjustment(claimId);
    quotaApplicationService.refundLiability(
        order.getTenantId(),
        ctx.getInsuredIdHash(),
        ctx.getPolicyNo(),
        ctx.getPlanId(),
        quotaYear,
        adj.liabilityUuid(),
        adj.sharedCode(),
        claimId,
        order.getClaimNo(),
        amount,
        adj.deductibleApplied(),
        order.getSettlementNo(),
        order.getAttempt());

    domainEventPublisher.publishFrom(order);
    return toResult(order);
  }

  @Transactional(readOnly = true)
  public SettlementResult latest(long claimId) {
    SettlementOrder order = settlementRepository.findLatestByClaimId(claimId);
    return order == null ? null : toResult(order);
  }

  // ===================== 内部 =====================

  private BigDecimal resolveAmount(long claimId) {
    return adjustment(claimId).totalAmount();
  }

  /** 当前生效理算（责任账接线需要 liabilityUuid 与 deductibleApplied，缺一无法定位账本）。 */
  private IndemnityApplicationService.AdjustmentResult adjustment(long claimId) {
    IndemnityApplicationService.AdjustmentResult adj = indemnityApplicationService.latest(claimId);
    if (adj == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_ADJUST_NOT_FOUND, claimId);
    }
    return adj;
  }

  /**
   * 出金依据状态闸：仅有「定稿且未作废」的理算结果可作为结算建单依据。
   *
   * <p>放过 {@code FROZEN}（理算定稿，等 A7 占额）与 {@code CONFIRMED}（核赔已确认）——两者都是「这一版算数」； 拒绝 {@code
   * UNFROZEN}（已解冻待重算）与 {@code ROLLBACKED}（已回滚作废）。重复建单由 {@code claim+attempt} 幂等挡， 不需要靠状态闸兼任，故
   * {@code CONFIRMED} 不必拦。
   *
   * <p>与 {@link #adjustment(long)} 的读侧职责分开：那边回答「金额是多少」，这里回答「这一版还算不算数」。不合并进 {@code AdjustmentResult}
   * 是刻意的——查询端点（{@code GET /adjustment}）必须能展示任何状态的理算， 而资金侧要有硬前置，两者的失败语义不能共用同一条读取路径。
   */
  private void requireSettleableAdjustment(long claimId) {
    Adjustment latest = adjustmentRepository.findLatestByClaimId(claimId);
    if (latest == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_ADJUST_NOT_FOUND, claimId);
    }
    Adjustment.ResultStatus status = latest.resultStatusEnum();
    if (status != Adjustment.ResultStatus.FROZEN && status != Adjustment.ResultStatus.CONFIRMED) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_ADJUST_STATUS_INVALID, claimId);
    }
  }

  private SettlementOrder requireMutable(long claimId) {
    SettlementOrder order = settlementRepository.findLatestByClaimId(claimId);
    if (order == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_SETTLEMENT_NOT_FOUND, claimId);
    }
    if (order.fundingStageEnum().isTerminal()) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_SETTLEMENT_CONFLICT, claimId);
    }
    return order;
  }

  private SettlementResult toResult(SettlementOrder order) {
    return new SettlementResult(
        order.getSettlementNo(),
        order.getClaimId(),
        order.getAmount(),
        order.getFundingStage(),
        order.getAttempt(),
        order.getPayeeStakeholderId(),
        order.getPayeeRole(),
        order.getPayeeName(),
        CollectType.codeOf(order.getPayeeCollectType()),
        DisplayMask.bankAccount(order.getPayeeAccountRef()));
  }
}
