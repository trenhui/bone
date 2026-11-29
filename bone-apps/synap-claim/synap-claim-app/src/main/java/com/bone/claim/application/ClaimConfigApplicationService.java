package com.bone.claim.application;

import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.common.PageBounds;
import com.bone.claim.domain.model.mapping.ClaimInsurer;
import com.bone.claim.domain.model.policy.ClaimCoverage;
import com.bone.claim.domain.model.policy.ClaimPlan;
import com.bone.claim.domain.model.policy.ClaimPolicy;
import com.bone.claim.domain.repository.ClaimCoverageRepository;
import com.bone.claim.domain.repository.ClaimInsurerRepository;
import com.bone.claim.domain.repository.ClaimPlanRepository;
import com.bone.claim.domain.repository.ClaimPolicyRepository;
import com.bone.core.domain.event.DomainEventPublisher;
import com.bone.core.exception.DomainException;
import com.bone.core.model.PageResult;
import com.bone.core.security.auth.CurrentOperator;
import com.bone.core.util.DistributedIdGenerator;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 保单 / 计划 / 险种配置应用服务（配置面）。
 *
 * <p><b>与理赔作业面（{@code ClaimCaseApplicationService}）的分工</b>：作业面处理"一件赔案从报案到结案"，
 * 本类处理"一张保单配了什么计划、计划下配了什么险种与责任"。两者共享同一套仓储，但事务边界完全独立 （配置面一次事务只碰一张聚合，符合 CORE-06 一事务一聚合）。
 *
 * <p><b>为什么配置面要独立成服务而不是塞进作业面</b>：作业面的每个方法都带"案件状态机 + 幂等 + 复核"， 把配置 CRUD
 * 混进去会让那个类同时承担两种节奏完全不同的业务（一个是逐单流转，一个是低频批量编辑）。 分开后各自的测试面也小得多。
 *
 * <p><b>租户口径</b>：一律经 {@link TenantPort} 取当前租户（ArchUnit 禁业务层直读 {@code TenantContext}）。
 */
@Service
@RequiredArgsConstructor
public class ClaimConfigApplicationService {

  private final ClaimPolicyRepository claimPolicyRepository;
  private final ClaimPlanRepository claimPlanRepository;
  private final ClaimCoverageRepository claimCoverageRepository;
  private final ClaimInsurerRepository claimInsurerRepository;
  private final TenantPort tenantPort;
  private final DomainEventPublisher domainEventPublisher;

  // ===================== 保单 =====================

  /**
   * 保单列表查询入参（应用层值对象，不依赖 adapter DTO）。
   *
   * <p>结构化字段对齐 TPA 团险保单列表：保单号精确、保险公司/投保公司模糊、生效起止区间； 时间统一用 ISO-8601 Instant，避免"2026-01-01"
   * 在前后端被解释成不同时区导致边界差一天。
   */
  public record PolicyListQuery(
      String keyword,
      String configStatus,
      String policyNo,
      String insurerPolicyNo,
      String insuranceName,
      String insureName,
      String effectiveStartFrom,
      String effectiveStartTo,
      String effectiveEndFrom,
      String effectiveEndTo) {

    public static PolicyListQuery basic(String keyword, String configStatus) {
      return new PolicyListQuery(
          keyword, configStatus, null, null, null, null, null, null, null, null);
    }

    public boolean hasStructuredFilters() {
      return present(policyNo)
          || present(insurerPolicyNo)
          || present(insuranceName)
          || present(insureName)
          || present(effectiveStartFrom)
          || present(effectiveStartTo)
          || present(effectiveEndFrom)
          || present(effectiveEndTo);
    }

    private static boolean present(String value) {
      return value != null && !value.isBlank();
    }
  }

  /** 保单列表（分页；结构化筛选与 keyword 可叠加）。 */
  @Transactional(readOnly = true)
  public PageResult<PolicyView> listPolicies(
      String keyword, String configStatus, int page, int size) {
    return listPolicies(PolicyListQuery.basic(keyword, configStatus), page, size);
  }

  /** 保单列表（分页；结构化筛选与 keyword 可叠加）。 */
  @Transactional(readOnly = true)
  public PageResult<PolicyView> listPolicies(PolicyListQuery query, int page, int size) {
    long tenantId = tenantPort.currentTenantId();
    PageBounds bounds = PageBounds.of(page, size);
    ClaimPolicyRepository.PolicyListFilter filter = toFilter(query);
    List<ClaimPolicy> records =
        claimPolicyRepository.findPolicyPage(tenantId, filter, bounds.page(), bounds.size());
    long total = claimPolicyRepository.countPolicyPage(tenantId, filter);
    return PageResult.of(
        records.stream().map(PolicyView::from).toList(), total, bounds.page(), bounds.size());
  }

  /**
   * 同筛选条件的全量保单（CSV 导出用，不翻页）。
   *
   * <p>与 {@link #listPolicies(PolicyListQuery, int, int)} 共用 {@code toFilter}：导出必须与列表页所见一致， 否则"页面 3
   * 条、导出 300 条"会让运营对数据失去信任。
   */
  @Transactional(readOnly = true)
  public List<PolicyView> exportPolicies(String keyword, String configStatus) {
    return exportPolicies(PolicyListQuery.basic(keyword, configStatus));
  }

  @Transactional(readOnly = true)
  public List<PolicyView> exportPolicies(PolicyListQuery query) {
    long tenantId = tenantPort.currentTenantId();
    return claimPolicyRepository.findPolicyAll(tenantId, toFilter(query)).stream()
        .map(PolicyView::from)
        .toList();
  }

  private static ClaimPolicyRepository.PolicyListFilter toFilter(PolicyListQuery query) {
    if (query == null) {
      return ClaimPolicyRepository.PolicyListFilter.basic(null, null);
    }
    Instant startFrom = parseInstant(query.effectiveStartFrom(), "生效起下界");
    Instant startTo = parseInstant(query.effectiveStartTo(), "生效起上界");
    Instant endFrom = parseInstant(query.effectiveEndFrom(), "生效止下界");
    Instant endTo = parseInstant(query.effectiveEndTo(), "生效止上界");
    validateRange(startFrom, startTo, "生效起");
    validateRange(endFrom, endTo, "生效止");
    return new ClaimPolicyRepository.PolicyListFilter(
        query.keyword(),
        query.configStatus(),
        query.policyNo(),
        query.insurerPolicyNo(),
        query.insuranceName(),
        query.insureName(),
        startFrom,
        startTo,
        endFrom,
        endTo);
  }

  private static Instant parseInstant(String raw, String label) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    try {
      return Instant.parse(raw.trim());
    } catch (Exception ex) {
      throw new DomainException(label + "不是合法 ISO-8601 时间: " + raw);
    }
  }

  private static void validateRange(Instant from, Instant to, String label) {
    if (from != null && to != null && from.isAfter(to)) {
      throw new DomainException(label + "下界不能晚于上界");
    }
  }

  /** 保单详情。 */
  @Transactional(readOnly = true)
  public PolicyView getPolicy(String policyNo) {
    return PolicyView.from(requirePolicy(policyNo));
  }

  /** 新建保单（草稿态：规则未启用，需另行启用）。 */
  @Transactional
  public PolicyView createPolicy(CreatePolicy command) {
    long tenantId = tenantPort.currentTenantId();
    if (claimPolicyRepository.findByPolicyNo(command.policyNo()) != null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_POLICY_DUPLICATED, command.policyNo());
    }
    assertBizIdentityUsable(command.bizIdentityCode());
    ClaimPolicy policy =
        ClaimPolicy.open(
            DistributedIdGenerator.generateLongId(),
            tenantId,
            command.policyNo(),
            command.policyName(),
            command.insurerName(),
            command.branchName(),
            command.insureName(),
            command.bizIdentityCode(),
            command.productType(),
            command.policyType(),
            command.effectiveStart(),
            command.effectiveEnd(),
            command.waitingPeriod(),
            command.policyVersion(),
            command.insuredSnapshot(),
            Instant.now());
    policy.configureDocs(command.docClaimApply(), command.docClaimNotice());
    policy.assignInsurerPolicyNo(command.insurerPolicyNo());
    claimPolicyRepository.save(policy);
    domainEventPublisher.publishFrom(policy);
    return PolicyView.from(policy);
  }

  /** 启用保单责任（INACTIVE/PAUSE → ACTIVE）。 */
  @Transactional
  public PolicyView activatePolicy(String policyNo) {
    ClaimPolicy policy = requirePolicy(policyNo);
    policy.activate(CurrentOperator.requireId());
    claimPolicyRepository.save(policy);
    domainEventPublisher.publishFrom(policy);
    return PolicyView.from(policy);
  }

  /** 停用保单责任（ACTIVE → PAUSE）。 */
  @Transactional
  public PolicyView pausePolicy(String policyNo) {
    ClaimPolicy policy = requirePolicy(policyNo);
    policy.pause(CurrentOperator.requireId());
    claimPolicyRepository.save(policy);
    domainEventPublisher.publishFrom(policy);
    return PolicyView.from(policy);
  }

  /** 编辑保单可修正字段（不改动保单号与规则开关）。启用中的保单锁定承保期间。 */
  @Transactional
  public PolicyView updatePolicy(String policyNo, UpdatePolicy command) {
    ClaimPolicy policy = requirePolicy(policyNo);
    assertEditableVersion("保单", policy.getVersion(), command.version());
    assertBizIdentityUsable(command.bizIdentityCode());
    policy.edit(
        command.policyName(),
        command.insurerName(),
        command.branchName(),
        command.insureName(),
        command.bizIdentityCode(),
        command.productType(),
        command.policyType(),
        command.effectiveStart(),
        command.effectiveEnd(),
        command.waitingPeriod(),
        command.policyVersion(),
        command.insuredSnapshot(),
        command.docClaimApply(),
        command.docClaimNotice());
    // 保司侧保单号单独的写入闸门：null 视为"本次不改"（旧前端不传该字段时不得抹掉存量值），
    // 空串才是显式清空。若直接 assign（null→""），一次普通编辑就会把保司号静默清零。
    if (command.insurerPolicyNo() != null) {
      policy.assignInsurerPolicyNo(command.insurerPolicyNo());
    }
    claimPolicyRepository.save(policy);
    domainEventPublisher.publishFrom(policy);
    return PolicyView.from(policy);
  }

  // ===================== 计划 =====================

  /** 某保单下的计划列表。 */
  @Transactional(readOnly = true)
  public List<PlanView> listPlans(String policyNo) {
    requirePolicy(policyNo);
    return claimPlanRepository.findByPolicyNo(policyNo).stream().map(PlanView::from).toList();
  }

  /** 新建计划（草稿态）。 */
  @Transactional
  public PlanView createPlan(CreatePlan command) {
    long tenantId = tenantPort.currentTenantId();
    requirePolicy(command.policyNo());
    if (claimPlanRepository.findByPolicyNoAndCode(command.policyNo(), command.planCode()) != null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_PLAN_DUPLICATED, command.planCode());
    }
    ClaimPlan plan =
        ClaimPlan.draft(
            DistributedIdGenerator.generateLongId(),
            tenantId,
            command.policyNo(),
            command.planCode(),
            command.planName(),
            command.planLimit(),
            command.waitingPeriod(),
            command.versionNo());
    claimPlanRepository.save(plan);
    domainEventPublisher.publishFrom(plan);
    return PlanView.from(plan);
  }

  /** 发布计划（DRAFT → ACTIVE）：激活后其下生效责任才参与理算。 */
  @Transactional
  public PlanView publishPlan(long planId) {
    ClaimPlan plan = requirePlan(planId);
    plan.publish(CurrentOperator.requireId());
    claimPlanRepository.save(plan);
    domainEventPublisher.publishFrom(plan);
    return PlanView.from(plan);
  }

  /** 下线计划。 */
  @Transactional
  public PlanView retirePlan(long planId) {
    ClaimPlan plan = requirePlan(planId);
    plan.retire(CurrentOperator.requireId());
    claimPlanRepository.save(plan);
    domainEventPublisher.publishFrom(plan);
    return PlanView.from(plan);
  }

  /** 编辑计划可修正字段（不改动计划编码与状态）。 */
  @Transactional
  public PlanView updatePlan(long planId, UpdatePlan command) {
    ClaimPlan plan = requirePlan(planId);
    assertEditableVersion("计划", plan.getVersion(), command.version());
    plan.edit(
        command.planName(), command.planLimit(), command.waitingPeriod(), command.versionNo());
    claimPlanRepository.save(plan);
    domainEventPublisher.publishFrom(plan);
    return PlanView.from(plan);
  }

  // ===================== 险种 =====================

  /** 某计划下的险种列表。 */
  @Transactional(readOnly = true)
  public List<CoverageView> listCoverages(long planId) {
    requirePlan(planId);
    return claimCoverageRepository.findByPlanId(planId).stream().map(CoverageView::from).toList();
  }

  /** 新建险种（草稿态）。 */
  @Transactional
  public CoverageView createCoverage(CreateCoverage command) {
    long tenantId = tenantPort.currentTenantId();
    requirePlan(command.planId());
    if (claimCoverageRepository.findByPlanIdAndCode(command.planId(), command.coverageCode())
        != null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_COVERAGE_DUPLICATED, command.coverageCode());
    }
    ClaimCoverage coverage =
        ClaimCoverage.draft(
            DistributedIdGenerator.generateLongId(),
            tenantId,
            command.planId(),
            command.coverageCode(),
            command.coverageName(),
            command.coverageLimit(),
            command.liabilityType());
    claimCoverageRepository.save(coverage);
    domainEventPublisher.publishFrom(coverage);
    return CoverageView.from(coverage);
  }

  /** 编辑险种可修正字段（不改动险种编码与状态）。 */
  @Transactional
  public CoverageView updateCoverage(long coverageId, UpdateCoverage command) {
    ClaimCoverage coverage = requireCoverage(coverageId);
    assertEditableVersion("险种", coverage.getVersion(), command.version());
    coverage.edit(command.coverageName(), command.coverageLimit(), command.liabilityType());
    claimCoverageRepository.save(coverage);
    domainEventPublisher.publishFrom(coverage);
    return CoverageView.from(coverage);
  }

  /** 发布险种（DRAFT → ACTIVE）：与计划同语义的二级发布。 */
  @Transactional
  public CoverageView publishCoverage(long coverageId) {
    ClaimCoverage coverage = requireCoverage(coverageId);
    coverage.publish(CurrentOperator.requireId());
    claimCoverageRepository.save(coverage);
    domainEventPublisher.publishFrom(coverage);
    return CoverageView.from(coverage);
  }

  /** 下线险种（ACTIVE/DRAFT → RETIRED）。 */
  @Transactional
  public CoverageView retireCoverage(long coverageId) {
    ClaimCoverage coverage = requireCoverage(coverageId);
    coverage.retire(CurrentOperator.requireId());
    claimCoverageRepository.save(coverage);
    domainEventPublisher.publishFrom(coverage);
    return CoverageView.from(coverage);
  }

  // ===================== 内部 =====================

  /**
   * 主体引用收紧：{@code bizIdentityCode} 非空时必须引用本租户 ACTIVE 的承保主体。
   *
   * <p><b>空值放行是刻意的</b>：存量保单的主体是自由文本迁移过来的，读取不强校验（spec：reading 不 enforce），
   * 只挡「新写入一个注定解析不出来的键」。停用主体也拒绝新引用——否则「停用保司冻结映射面」 会被新保单绕开。校验放在写入侧而非数据库外键，因为主体码是业务键而非主键，且空值合法。
   */
  private void assertBizIdentityUsable(String bizIdentityCode) {
    if (bizIdentityCode == null || bizIdentityCode.isBlank()) {
      return;
    }
    String code = bizIdentityCode.trim();
    ClaimInsurer insurer =
        claimInsurerRepository.findByInsurerCode(tenantPort.currentTenantId(), code);
    if (insurer == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_BIZ_IDENTITY_INVALID, "承保主体不存在: " + code);
    }
    if (!insurer.isActive()) {
      throw ClaimErrors.of(
          ClaimErrorCodes.CLAIM_BIZ_IDENTITY_INVALID, "承保主体已停用或终止，不允许新引用: " + code);
    }
  }

  private ClaimPolicy requirePolicy(String policyNo) {
    ClaimPolicy policy = claimPolicyRepository.findByPolicyNo(policyNo);
    if (policy == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_POLICY_NOT_FOUND, policyNo);
    }
    return policy;
  }

  private ClaimPlan requirePlan(long planId) {
    ClaimPlan plan = claimPlanRepository.findPlanById(planId);
    if (plan == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_PLAN_NOT_FOUND, planId);
    }
    return plan;
  }

  private ClaimCoverage requireCoverage(long coverageId) {
    ClaimCoverage coverage = claimCoverageRepository.findCoverageById(coverageId);
    if (coverage == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_COVERAGE_NOT_FOUND, coverageId);
    }
    return coverage;
  }

  /**
   * 乐观锁冲突校验：前端编辑时带回它加载到的版本号，与当前实体版本不一致即说明在编辑期间被他人改过。
   *
   * <p><b>为什么显式比对而非只依赖 SDK 的 {@code @Version} 落库拦截</b>： 显式比对可在<b>业务层</b>给出确定、可测的 409
   * （不依赖数据库并发窗口，单测即可稳定复现），且错误消息明确指向"请刷新后重试"； SDK 的版本列拦截作为最后一道防线兜底，二者不冲突。
   *
   * <p><b>{@code submittedVersion == null} 时放行</b>：兼容不带版本的非前端调用方，不破坏既有契约。
   */
  static void assertEditableVersion(String kind, long currentVersion, Long submittedVersion) {
    if (submittedVersion != null && submittedVersion.longValue() != currentVersion) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_CONCURRENT_CONFLICT, kind + "已被其他人修改，请刷新后重试");
    }
  }

  // ===================== 命令 =====================

  /** 新建保单命令。 */
  public record CreatePolicy(
      String policyNo,
      String policyName,
      String insurerName,
      String branchName,
      String insureName,
      String bizIdentityCode,
      String productType,
      String policyType,
      Instant effectiveStart,
      Instant effectiveEnd,
      int waitingPeriod,
      String policyVersion,
      String insuredSnapshot,
      String docClaimApply,
      String docClaimNotice,
      String insurerPolicyNo) {}

  /** 新建计划命令。 */
  public record CreatePlan(
      String policyNo,
      String planCode,
      String planName,
      BigDecimal planLimit,
      int waitingPeriod,
      String versionNo) {}

  /** 新建险种命令。 */
  public record CreateCoverage(
      long planId,
      String coverageCode,
      String coverageName,
      BigDecimal coverageLimit,
      String liabilityType) {}

  /** 编辑保单命令（不改动保单号与规则开关）。 */
  public record UpdatePolicy(
      String policyName,
      String insurerName,
      String branchName,
      String insureName,
      String bizIdentityCode,
      String productType,
      String policyType,
      Instant effectiveStart,
      Instant effectiveEnd,
      int waitingPeriod,
      String policyVersion,
      String insuredSnapshot,
      String docClaimApply,
      String docClaimNotice,
      /** 保司侧保单号（§16-2）。<b>null = 不修改</b>（旧前端/脚本不传该字段时不得抹掉存量值）；空串 = 显式清空。 */
      String insurerPolicyNo,
      Long version) {}

  /** 编辑计划命令（不改动计划编码与状态）。 */
  public record UpdatePlan(
      String planName, BigDecimal planLimit, int waitingPeriod, String versionNo, Long version) {}

  /** 编辑险种命令（不改动险种编码与状态）。 */
  public record UpdateCoverage(
      String coverageName, BigDecimal coverageLimit, String liabilityType, Long version) {}

  // ===================== 视图 =====================

  /** 保单视图（配置面读模型；放在 application 层是因为它是给 adapter 消费的投影）。 */
  public record PolicyView(
      String policyNo,
      String policyName,
      String insurerName,
      String branchName,
      String insureName,
      String bizIdentityCode,
      String productType,
      String policyType,
      Instant effectiveStart,
      Instant effectiveEnd,
      int waitingPeriod,
      String policyVersion,
      String insuredSnapshot,
      String insurerPolicyNo,
      String configStatus,
      String docClaimApply,
      String docClaimNotice,
      boolean stale,
      Instant createdAt,
      Instant updatedAt,
      Long version) {

    static PolicyView from(ClaimPolicy p) {
      return new PolicyView(
          p.getPolicyNo(),
          p.getPolicyName(),
          p.getInsurerName(),
          p.getBranchName(),
          p.getInsureName(),
          p.getBizIdentityCode(),
          p.getProductType(),
          p.getPolicyType(),
          p.getEffectiveStart(),
          p.getEffectiveEnd(),
          p.waitingPeriodDays(),
          p.getPolicyVersion(),
          p.getInsuredSnapshot(),
          p.getInsurerPolicyNo(),
          p.configStatus(),
          normalizeDocFlag(p.getDocClaimApply()),
          normalizeDocFlag(p.getDocClaimNotice()),
          p.isStale(),
          p.getCreatedAt(),
          p.getUpdatedAt(),
          p.getVersion());
    }

    private static String normalizeDocFlag(String value) {
      return value == null || value.isBlank() ? ClaimPolicy.DOC_NEED : value;
    }
  }

  /** 计划视图。 */
  public record PlanView(
      String planId,
      String policyNo,
      String planCode,
      String planName,
      BigDecimal planLimit,
      int waitingPeriod,
      String versionNo,
      String status,
      Instant createdAt,
      Instant updatedAt,
      Long version) {

    static PlanView from(ClaimPlan p) {
      return new PlanView(
          String.valueOf(p.getId()),
          p.policyNo(),
          p.getPlanCode(),
          p.getPlanName(),
          p.getPlanLimit(),
          p.waitingPeriodDays(),
          p.getVersionNo(),
          p.status(),
          p.getCreatedAt(),
          p.getUpdatedAt(),
          p.getVersion());
    }
  }

  /** 险种视图。 */
  public record CoverageView(
      String coverageId,
      String planId,
      String coverageCode,
      String coverageName,
      BigDecimal coverageLimit,
      String liabilityType,
      String status,
      Instant createdAt,
      Instant updatedAt,
      Long version) {

    static CoverageView from(ClaimCoverage c) {
      return new CoverageView(
          String.valueOf(c.getId()),
          String.valueOf(c.planId()),
          c.getCoverageCode(),
          c.getCoverageName(),
          c.getCoverageLimit(),
          c.getLiabilityType(),
          c.status(),
          c.getCreatedAt(),
          c.getUpdatedAt(),
          c.getVersion());
    }
  }
}
