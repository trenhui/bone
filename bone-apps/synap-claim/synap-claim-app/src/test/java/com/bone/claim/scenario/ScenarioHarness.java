package com.bone.claim.scenario;

import com.bone.claim.application.AiRolloutApplicationService;
import com.bone.claim.application.AppealApplicationService;
import com.bone.claim.application.AutoApprovalApplicationService;
import com.bone.claim.application.ClaimCaseApplicationService;
import com.bone.claim.application.CodeMappingApplicationService;
import com.bone.claim.application.DecisionExecutionApplicationService;
import com.bone.claim.application.DecisionGraphExecutor;
import com.bone.claim.application.DecisionRunApplicationService;
import com.bone.claim.application.FeatureTenantToggleService;
import com.bone.claim.application.IndemnityApplicationService;
import com.bone.claim.application.InspectionApplicationService;
import com.bone.claim.application.QuotaApplicationService;
import com.bone.claim.application.SettlementApplicationService;
import com.bone.claim.application.catalog.ItemCatalogGateway;
import com.bone.claim.application.handler.AdjustNodeHandler;
import com.bone.claim.application.handler.AiAssessNodeHandler;
import com.bone.claim.application.handler.ArbitrateNodeHandler;
import com.bone.claim.application.handler.EvidenceLoadNodeHandler;
import com.bone.claim.application.handler.RuleCheckNodeHandler;
import com.bone.claim.application.port.out.AccumulationPort;
import com.bone.claim.application.port.out.AiGatewayPort;
import com.bone.claim.application.port.out.ClaimContextPort;
import com.bone.claim.application.port.out.DecisionMetricsPort;
import com.bone.claim.application.port.out.DecisionNodeHandler;
import com.bone.claim.application.port.out.GraphFraudPort;
import com.bone.claim.application.port.out.KnowledgeRetrievalPort;
import com.bone.claim.application.port.out.NotificationPort;
import com.bone.claim.application.port.out.PolicyQueryPort;
import com.bone.claim.application.port.out.RuleEnginePort;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.application.port.out.VisualForensicsPort;
import com.bone.claim.application.quota.QuotaYearResolver;
import com.bone.claim.domain.model.adjustment.Adjustment;
import com.bone.claim.domain.model.adjustment.AdjustmentLine;
import com.bone.claim.domain.model.appeal.AppealRecord;
import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.claim.ClaimItem;
import com.bone.claim.domain.model.claim.ClaimReport;
import com.bone.claim.domain.model.claim.projection.ClaimHeadProjection;
import com.bone.claim.domain.model.claim.projection.ClaimTenantRef;
import com.bone.claim.domain.model.claim.projection.ClaimWithItemsProjection;
import com.bone.claim.domain.model.claim.valueobject.ClaimStatus;
import com.bone.claim.domain.model.claim.valueobject.ItemCategory;
import com.bone.claim.domain.model.decision.DecisionExecution;
import com.bone.claim.domain.model.decision.DecisionTraceNode;
import com.bone.claim.domain.model.decision.TriageLimits;
import com.bone.claim.domain.model.evidence.Evidence;
import com.bone.claim.domain.model.evidence.valueobject.DocType;
import com.bone.claim.domain.model.evidence.valueobject.OcrStatus;
import com.bone.claim.domain.model.inspection.InspectionRecord;
import com.bone.claim.domain.model.liability.AdjLiability;
import com.bone.claim.domain.model.liability.LiabilityFeeRule;
import com.bone.claim.domain.model.quota.QuotaAccount;
import com.bone.claim.domain.model.quota.QuotaTransaction;
import com.bone.claim.domain.model.settlement.FundingEvent;
import com.bone.claim.domain.model.settlement.SettlementOrder;
import com.bone.claim.domain.repository.AdjustmentRepository;
import com.bone.claim.domain.repository.AppealRepository;
import com.bone.claim.domain.repository.ClaimCaseRepository;
import com.bone.claim.domain.repository.ClaimItemRepository;
import com.bone.claim.domain.repository.ClaimReportRepository;
import com.bone.claim.domain.repository.DecisionExecutionRepository;
import com.bone.claim.domain.repository.EvidenceRepository;
import com.bone.claim.domain.repository.InspectionRepository;
import com.bone.claim.domain.repository.LiabilityFeeRuleRepository;
import com.bone.claim.domain.repository.LiabilityRepository;
import com.bone.claim.domain.repository.QuotaAccountRepository;
import com.bone.claim.domain.repository.SettlementRepository;
import com.bone.claim.infrastructure.ai.LocalAiGatewayPortAdapter;
import com.bone.claim.infrastructure.notify.LocalNotificationPortAdapter;
import com.bone.claim.infrastructure.quota.QuotaDrivenAccumulationPortAdapter;
import com.bone.claim.infrastructure.rule.LocalRuleEnginePortAdapter;
import com.bone.core.domain.entity.Entity;
import com.bone.core.domain.event.DomainEventPublisher;
import com.bone.core.model.PageParam;
import com.bone.core.model.PageResult;
import com.bone.core.model.Query;
import com.bone.core.model.QueryParam;
import com.bone.core.model.SortingField;
import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.metadata.sdk.sql.executor.SqlExecutor;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Field;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Year;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * 智能理赔端到端场景验证基础设施。
 *
 * <p>项目刻意回避 Spring+H2 集成测试（SDK 仓储实现硬依赖宿主元数据栈，且 H2 集成脆弱）， 本类用<b>真实生产服务</b> + <b>内存仓储/端口替身</b>
 * 把全链路（报案 → 核赔决策 → 结案 → 结算 → 额度） 真跑一遍，模拟企业真实场景数据并验证「整体串联」。
 *
 * <p>内存仓储仅实现场景实际调用的方法；未调用的 SDK 抽象方法返回安全默认值，不参与断言。
 */
public class ScenarioHarness {

  public final String tenant = "tenant-e2e-demo";
  public final long tenantId = 1000L;

  // 可切换的反欺诈 / 知识图谱 行为（按场景设置）
  public boolean fraudHit = false;
  public boolean knowledgeReasonable = true;
  // 可切换的规则引擎可用性：默认 false（诚实本地桩，fail-closed 升级人工）；
  // 置 true 模拟「C2 规则引擎已生产部署」——自动通过 AUTO_APPROVE 以真实规则核责为前置。
  public boolean ruleEngineAvailable = false;

  public final InMemoryPolicyQueryPort policyPort = new InMemoryPolicyQueryPort();
  public final CapturingEventPublisher events = new CapturingEventPublisher();

  public final InMemoryClaimItemRepository itemRepo = new InMemoryClaimItemRepository();
  public final InMemoryClaimReportRepository reportRepo = new InMemoryClaimReportRepository();
  public final InMemoryClaimCaseRepository claimRepo;
  public final InMemoryAdjustmentRepository adjRepo = new InMemoryAdjustmentRepository();
  public final InMemoryLiabilityRepository liabRepo = new InMemoryLiabilityRepository();
  public final InMemoryLiabilityFeeRuleRepository feeRuleRepo =
      new InMemoryLiabilityFeeRuleRepository();
  public final InMemoryEvidenceRepository eviRepo = new InMemoryEvidenceRepository();
  public final InMemoryDecisionExecutionRepository decRepo =
      new InMemoryDecisionExecutionRepository();
  public final InMemorySettlementRepository settleRepo = new InMemorySettlementRepository();
  public final InMemoryQuotaAccountRepository quotaRepo = new InMemoryQuotaAccountRepository();
  public final InMemoryAppealRepository appealRepo = new InMemoryAppealRepository();
  public final InMemoryInspectionRepository inspectionRepo = new InMemoryInspectionRepository();

  public final ScenarioContextPort contextPort = new ScenarioContextPort();

  public final ClaimCaseApplicationService claimSvc;
  public final IndemnityApplicationService indemnitySvc;
  public final DecisionExecutionApplicationService decExecSvc;
  public final DecisionGraphExecutor decisionExecutor;
  public final DecisionRunApplicationService decisionRun;
  public final AutoApprovalApplicationService autoApproveSvc;
  public final SettlementApplicationService settleSvc;
  public final QuotaApplicationService quotaSvc;
  public final AppealApplicationService appealSvc;
  public final InspectionApplicationService inspectionSvc;

  public ScenarioHarness() {
    TenantPort tenantPort = () -> tenantId;
    claimRepo = new InMemoryClaimCaseRepository(itemRepo, reportRepo);
    // 映射解析依赖：场景报案的 insurerCode 恒为空（存量行为），解析分支不会被触达；
    // 需要验证「收单落双码」的场景应在 ClaimCaseApplicationServiceTest 单测层覆盖。
    claimSvc =
        new ClaimCaseApplicationService(
            claimRepo,
            reportRepo,
            // 用真实适配器而不是桩：它只是「报案 + 首案」同事务写入两条内存仓储，
            // 桩掉会让场景里的 1:0..N 结构（提交后报案行是否存在）失去验证意义。
            new com.bone.claim.infrastructure.persistence.ClaimIntakePortAdapter(
                reportRepo, claimRepo),
            // 签收是报案末端的旁路：场景断言报案/赔案结构，不关心签收批次，故 mock 掉。
            org.mockito.Mockito.mock(com.bone.claim.application.ClaimSignApplicationService.class),
            itemRepo,
            policyPort,
            tenantPort,
            events,
            org.mockito.Mockito.mock(CodeMappingApplicationService.class),
            org.mockito.Mockito.mock(
                com.bone.claim.domain.repository.ClaimInsurerRepository.class));
    // 累计读侧用真实适配器（不是桩）：场景里 A7 占额写的行，A6 下一次理算就能读到 —— 跨案闭环必须走同一条读路径
    AccumulationPort accumulationPort = new QuotaDrivenAccumulationPortAdapter(quotaRepo);
    indemnitySvc =
        new IndemnityApplicationService(
            adjRepo,
            liabRepo,
            feeRuleRepo,
            eviRepo,
            decRepo,
            claimSvc,
            accumulationPort,
            // 目录端口未接线：场景里没有责任配 catalog_policy=MANDATORY，故走与引入前一致的路径
            ItemCatalogGateway.unwired(),
            // 年度口径固定自然年（与生产默认值一致）：场景断言不随部署配置变化
            QuotaYearResolver.of(QuotaYearResolver.Basis.CALENDAR, policyPort),
            tenantPort,
            events,
            // ③ 3a 读开关：场景验证的是「默认关闭 ⇒ 行为与 ② 逐笔一致」，故显式传 false
            new com.bone.claim.application.LiabilityRuleReadGate(false),
            // 因子矩阵：场景无矩阵配置，mock 仓储返回空 ⇒ activeRatiosFor 回落 uniform(payPercent)，零行为变更
            new com.bone.claim.application.FactorMatrixApplicationService(
                org.mockito.Mockito.mock(
                    com.bone.claim.domain.repository.FactorMatrixRepository.class),
                tenantPort));
    decExecSvc = new DecisionExecutionApplicationService(decRepo, events);

    // 反欺诈 / 知识图谱 端口：默认「能力可用、无命中」，可按场景切换
    VisualForensicsPort visual =
        c -> new VisualForensicsPort.ForensicsResult(false, BigDecimal.ZERO, true);
    GraphFraudPort graph =
        c -> new GraphFraudPort.FraudResult(fraudHit, fraudHit ? "cluster-9" : null, true);
    KnowledgeRetrievalPort knowledge =
        c ->
            new KnowledgeRetrievalPort.KnowledgeResult(
                knowledgeReasonable, BigDecimal.ZERO, "integrated-E3", true);
    AiGatewayPort ai = new LocalAiGatewayPortAdapter();
    // 规则引擎端口：按 ruleEngineAvailable 动态决定「诚实本地桩(available=false, fail-closed)」
    // 还是「模拟已部署的真实引擎(available=true, 据证据核验结果诚实判定闸)」。
    RuleEnginePort rule =
        new RuleEnginePort() {
          private final LocalRuleEnginePortAdapter stub = new LocalRuleEnginePortAdapter();

          @Override
          public RuleCheckResult check(ClaimContextPort.ClaimContextView ctx) {
            if (ruleEngineAvailable) {
              return new RuleCheckResult(
                  true, false, false, ctx.evidenceAllVerifyPassed(), new BigDecimal("0.95"));
            }
            return stub.check(ctx);
          }

          @Override
          public BigDecimal calculatePayout(ClaimContextPort.ClaimContextView ctx) {
            return ctx.claimAmount();
          }
        };
    NotificationPort notif = new LocalNotificationPortAdapter();

    List<DecisionNodeHandler> handlers =
        List.of(
            new EvidenceLoadNodeHandler(contextPort),
            new RuleCheckNodeHandler(contextPort, rule, visual, graph),
            new AiAssessNodeHandler(contextPort, ai, knowledge, notif),
            new AdjustNodeHandler(contextPort, rule),
            new ArbitrateNodeHandler());
    DecisionMetricsPort metrics = DecisionMetricsPort.NOOP;
    decisionExecutor =
        new DecisionGraphExecutor(
            decExecSvc,
            claimSvc,
            tenantPort,
            metrics,
            tenantId -> TriageLimits.defaultResolution(),
            handlers);

    quotaSvc = new QuotaApplicationService(quotaRepo);
    settleSvc =
        new SettlementApplicationService(
            settleRepo,
            quotaSvc,
            indemnitySvc,
            claimSvc,
            tenantPort,
            events,
            adjRepo,
            tenantId -> TriageLimits.defaultResolution(),
            org.mockito.Mockito.mock(com.bone.claim.domain.repository.ClaimPolicyRepository.class),
            new com.bone.claim.application.InsurerPushWriter(
                org.mockito.Mockito.mock(
                    com.bone.claim.domain.repository.DomainEventOutboxRepository.class),
                new ObjectMapper()),
            org.mockito.Mockito.mock(
                com.bone.claim.domain.repository.ClaimStakeholderRepository.class),
            tenantId -> com.bone.claim.domain.model.stakeholder.PayeePolicy.defaults());
    // 场景基座不注入 @Value，auto-approve 全局开关因此为 false（= 关闭态），开关服务不会被真正问询；
    // 传 null 仓储即可，若日后场景要验证「自动放款开启」须换成内存仓储实现。
    autoApproveSvc =
        new AutoApprovalApplicationService(
            claimSvc,
            settleSvc,
            indemnitySvc,
            decExecSvc,
            new FeatureTenantToggleService(null, null),
            new AiRolloutApplicationService(
                null, inspectionRepo, decRepo, tenantPort, new ObjectMapper(), events));
    decisionRun =
        new DecisionRunApplicationService(
            decisionExecutor, autoApproveSvc, decExecSvc, claimSvc, indemnitySvc, tenantPort);
    appealSvc = new AppealApplicationService(appealRepo, claimSvc, tenantPort, events);
    inspectionSvc = new InspectionApplicationService(inspectionRepo, claimSvc, tenantPort, events);
  }

  // ===================== 种子数据助手（模拟企业真实配置/保单/额度） =====================

  /** 责任 UUID（种子责任配置与责任账分行共用，两处不同源即读写两本账）。 */
  public static final String LIABILITY_UUID = "LIAB-UUID-1";

  /** 种子责任配置：社保内、赔付比例 90%、免赔 0、年限额 10 万。 */
  public void seedLiability(Long planId) {
    liabRepo.insert(
        AdjLiability.of(
            1L,
            tenantId,
            LIABILITY_UUID,
            "v1",
            planId,
            "R01",
            "REIMBURSEMENT",
            new BigDecimal("90"),
            BigDecimal.ZERO,
            new BigDecimal("100000"),
            1,
            0,
            "ACTIVE"));
  }

  /**
   * 种子额度账户：个人账 + 责任账两本一起开。
   *
   * <p>为什么必须两本：{@code PERSONAL} 记"这个人今年还能赔多少"，{@code LIABILITY_CAP}（按 {@code liability_uuid}
   * 分行）记"这项责任今年还能赔多少"。只开个人账时 A6 理算读不到责任账（{@code accumulationAvailable=false}）， A7 结算会 fail-closed
   * 拒绝占额——这正是"账实不明不记账"的护栏，不是缺陷。
   */
  public void seedQuotaAccount(
      String insuredIdHash, String policyNo, Long planId, BigDecimal initial) {
    quotaRepo.insert(
        QuotaAccount.open(
            2L,
            tenantId,
            insuredIdHash,
            policyNo,
            planId,
            Year.now().getValue(),
            "PERSONAL",
            "",
            initial));
    quotaRepo.insert(
        QuotaAccount.open(
            3L,
            tenantId,
            insuredIdHash,
            policyNo,
            planId,
            Year.now().getValue(),
            "LIABILITY_CAP",
            LIABILITY_UUID,
            initial));
  }

  /** 种子保单快照：默认长期有效。 */
  public void seedPolicy(String policyNo, Long planId, String insuredIdHash) {
    policyPort.seed(
        policyNo,
        planId,
        insuredIdHash,
        Instant.parse("2020-01-01T00:00:00Z"),
        Instant.parse("2099-12-31T23:59:59Z"));
  }

  private long evidenceSeq = 5000L;

  /** 种子已解析+锁定证据（理算前置：证据须锁定）。 */
  public void seedEvidence(long claimId, boolean tampered) {
    Evidence e =
        Evidence.register(
            evidenceSeq++,
            tenantId,
            claimId,
            DocType.INVOICE,
            "file-ref-" + claimId,
            "content-hash-" + claimId,
            tampered ? "FAIL" : "PASS");
    e.markParsed(OcrStatus.DONE, new BigDecimal("0.95"), "{}", tampered ? "FAIL" : "PASS");
    e.lock("op-evidence", 1);
    eviRepo.insert(e);
  }

  /** 种子费用明细（与报案 DTO 同口径；社保内标记以满足社保内赔付责任）。 */
  public void seedClaimItems(long claimId, List<ItemSeed> items) {
    for (ItemSeed it : items) {
      ClaimItem item =
          ClaimItem.of(
              it.id,
              tenantId,
              claimId,
              it.name,
              it.code,
              it.category,
              it.quantity,
              it.unitPrice,
              it.amount);
      setPrivateField(item, "socialFlag", "IN");
      itemRepo.insert(item);
    }
  }

  /** 强制登记第一审核人（自动通过路径不经过核赔领取，补充 SoD 比较基准）。 */
  public void setClaimFirstReviewer(long claimId, String reviewer) {
    ClaimCase claim = claimRepo.findById(claimId);
    if (claim != null) {
      setPrivateField(claim, "firstReviewerId", reviewer);
    }
  }

  private static void setPrivateField(Object target, String name, Object value) {
    try {
      Field f = target.getClass().getDeclaredField(name);
      f.setAccessible(true);
      f.set(target, value);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  /** 费用明细种子。 */
  public record ItemSeed(
      long id,
      String name,
      String code,
      ItemCategory category,
      BigDecimal quantity,
      BigDecimal unitPrice,
      BigDecimal amount) {}

  // ===================== 内存仓储基类 =====================

  static class InMemoryRepository<T extends Entity<Long>> implements Repository<T, Long> {
    protected final Map<Long, T> store = new LinkedHashMap<>();

    @Override
    public T findById(Long id) {
      return store.get(id);
    }

    @Override
    public T findByIdIncludingDeleted(Long id) {
      return store.get(id);
    }

    @Override
    public List<T> findByIds(List<Long> ids) {
      List<T> r = new ArrayList<>();
      for (Long id : ids) {
        T v = store.get(id);
        if (v != null) r.add(v);
      }
      return r;
    }

    @Override
    public List<T> findByIdsIncludingDeleted(List<Long> ids) {
      return findByIds(ids);
    }

    @Override
    public Long insert(T entity) {
      store.put(entity.getId(), entity);
      return entity.getId();
    }

    @Override
    public void batchInsert(List<T> entities) {
      for (T e : entities) store.put(e.getId(), e);
    }

    @Override
    public boolean update(T entity) {
      store.put(entity.getId(), entity);
      return true;
    }

    @Override
    public int updateByCriteria(T entity, Criteria<T> criteria) {
      store.put(entity.getId(), entity);
      return 1;
    }

    @Override
    public Long save(T entity) {
      store.put(entity.getId(), entity);
      return entity.getId();
    }

    @Override
    public void batchSave(List<T> entities) {
      for (T e : entities) store.put(e.getId(), e);
    }

    @Override
    public boolean deleteById(Long id) {
      return store.remove(id) != null;
    }

    @Override
    public void deleteByIds(List<Long> ids) {
      ids.forEach(store::remove);
    }

    @Override
    public int deleteByCriteria(Criteria<T> criteria) {
      int n = store.size();
      store.clear();
      return n;
    }

    @Override
    public List<T> findByCriteria(Criteria<T> criteria) {
      return new ArrayList<>(store.values());
    }

    @Override
    public T findOneByCriteria(Criteria<T> criteria) {
      return store.values().stream().findFirst().orElse(null);
    }

    @Override
    public PageResult<T> pageByCriteria(Criteria<T> criteria) {
      return PageResult.of(
          new ArrayList<>(store.values()), (long) store.size(), 1, Math.max(1, store.size()));
    }

    @Override
    public Long countByCriteria(Criteria<T> criteria) {
      return (long) store.size();
    }

    @Override
    public PageResult<T> queryByCondition(
        List<QueryParam> qp, List<SortingField> sf, Integer page, Integer size, String biz) {
      return PageResult.of(
          new ArrayList<>(store.values()),
          (long) store.size(),
          page == null ? 1 : page,
          size == null ? 10 : size);
    }

    @Override
    public List<T> query(Query query) {
      return new ArrayList<>(store.values());
    }

    @Override
    public PageResult<T> queryPage(PageParam pageParam) {
      int page = pageParam == null || pageParam.getPage() == null ? 1 : pageParam.getPage();
      int size = pageParam == null || pageParam.getSize() == null ? 10 : pageParam.getSize();
      return PageResult.of(new ArrayList<>(store.values()), (long) store.size(), page, size);
    }

    @Override
    public List<Map<String, Object>> aggregate(List<String> a, Criteria<T> c, List<String> g) {
      return List.of();
    }

    @Override
    public List<Map<String, Object>> aggregate(
        List<String> a, Criteria<T> c, List<String> g, List<String> h) {
      return List.of();
    }

    @Override
    public List<Map<String, Object>> aggregate(
        List<String> a, Criteria<T> c, List<String> g, List<String> h, boolean inc) {
      return List.of();
    }

    @Override
    public Map<String, Object> aggregate(List<String> a, Criteria<T> c) {
      return Map.of();
    }

    @Override
    public Map<String, Object> aggregate(List<String> a, Criteria<T> c, boolean inc) {
      return Map.of();
    }

    @Override
    public PageResult<Map<String, Object>> aggregateWithPagination(
        List<String> a, Criteria<T> c, List<String> g, List<String> h, int page, int size) {
      return PageResult.of(List.of(), 0L, page, size);
    }

    @Override
    public PageResult<Map<String, Object>> aggregateWithPagination(
        List<String> a,
        Criteria<T> c,
        List<String> g,
        List<String> h,
        int page,
        int size,
        boolean inc) {
      return PageResult.of(List.of(), 0L, page, size);
    }

    @Override
    public SqlExecutor getSqlExecutor() {
      return null;
    }
  }

  // ===================== 各聚合内存仓储 =====================

  /**
   * 报案聚合的内存夹具。
   *
   * <p>只覆盖 {@code findByReportNo} 一条读路径（走接口 default 方法 → {@code findOneByCriteria}），
   * 与场景里的用法一致：报案在场景中只承担「提交时落一行、追加时反查一行」的职责，聚合自身的 状态机由 {@code ClaimReportTest} 在领域层覆盖。
   */
  static class InMemoryClaimReportRepository extends InMemoryRepository<ClaimReport>
      implements ClaimReportRepository {}

  static class InMemoryClaimCaseRepository extends InMemoryRepository<ClaimCase>
      implements ClaimCaseRepository {
    private final InMemoryClaimItemRepository itemRepo;
    private final InMemoryClaimReportRepository reportRepo;

    InMemoryClaimCaseRepository(
        InMemoryClaimItemRepository itemRepo, InMemoryClaimReportRepository reportRepo) {
      this.itemRepo = itemRepo;
      this.reportRepo = reportRepo;
    }

    @Override
    public List<com.bone.claim.domain.model.claim.projection.ClaimSettlementRef>
        findFinishedBetween(java.sql.Timestamp from, java.sql.Timestamp to) {
      java.time.Instant start = from == null ? null : from.toInstant();
      java.time.Instant end = to == null ? null : to.toInstant();
      List<com.bone.claim.domain.model.claim.projection.ClaimSettlementRef> rows =
          new ArrayList<>();
      for (ClaimCase c : store.values()) {
        if (!com.bone.claim.domain.model.claim.valueobject.ClaimStatus.FINISHED.equals(
            c.status())) {
          continue;
        }
        java.time.Instant closedAt = c.closedAt();
        if (closedAt == null || start == null || end == null) {
          continue;
        }
        if (!closedAt.isBefore(start) && closedAt.isBefore(end)) {
          rows.add(
              new com.bone.claim.domain.model.claim.projection.ClaimSettlementRef(
                  c.getId(), c.getClaimNo(), c.getApprovedAmount()));
        }
      }
      return rows;
    }

    /**
     * 时间窗内进入复核态的案件数，与 {@code countReviewedInWindow.sql} 同口径： {@code second_reviewer_id} 非空且非空串 +
     * 状态落在三态复核区间 + {@code created_at} ∈ [from, to)。
     */
    @Override
    public long countReviewedInWindow(java.sql.Timestamp from, java.sql.Timestamp to) {
      java.time.Instant start = from == null ? null : from.toInstant();
      java.time.Instant end = to == null ? null : to.toInstant();
      if (start == null || end == null) {
        return 0L;
      }
      long count = 0L;
      for (ClaimCase c : store.values()) {
        String reviewer = c.getSecondReviewerId();
        if (reviewer == null || reviewer.isEmpty()) {
          continue;
        }
        ClaimStatus status = c.status();
        if (status != ClaimStatus.REVIEWING
            && status != ClaimStatus.RE_REVIEW_PENDING
            && status != ClaimStatus.RE_REVIEW_PASSED) {
          continue;
        }
        java.time.Instant createdAt = c.getCreatedAt();
        if (createdAt == null || createdAt.isBefore(start) || !createdAt.isBefore(end)) {
          continue;
        }
        count++;
      }
      return count;
    }

    @Override
    public List<com.bone.claim.domain.model.claim.projection.CaseDurationProjection>
        caseDurationsInWindow(java.sql.Timestamp from, java.sql.Timestamp to) {
      java.time.Instant start = from == null ? null : from.toInstant();
      java.time.Instant end = to == null ? null : to.toInstant();
      List<com.bone.claim.domain.model.claim.projection.CaseDurationProjection> rows =
          new ArrayList<>();
      for (ClaimCase c : store.values()) {
        java.time.Instant closedAt = c.closedAt();
        if (closedAt == null || start == null || end == null) {
          continue;
        }
        // 与 SQL 同口径：左闭右开区间 [from, to)
        if (closedAt.isBefore(start) || !closedAt.isBefore(end)) {
          continue;
        }
        java.time.Instant createdAt = c.getCreatedAt();
        long durationMs =
            createdAt == null ? 0L : closedAt.toEpochMilli() - createdAt.toEpochMilli();
        rows.add(
            new com.bone.claim.domain.model.claim.projection.CaseDurationProjection(
                c.getId(), durationMs));
      }
      return rows;
    }

    @Override
    public List<ClaimWithItemsProjection> findClaimWithItems(long claimId) {
      ClaimCase c = store.get(claimId);
      if (c == null) return List.of();
      List<ClaimItem> items = itemRepo.findByClaimId(claimId);
      List<ClaimWithItemsProjection> rows = new ArrayList<>();
      for (ClaimItem it : items) {
        ClaimWithItemsProjection p = new ClaimWithItemsProjection();
        p.setClaimId(c.getId());
        p.setClaimNo(c.getClaimNo());
        // 与 findClaimWithItems.sql 的 LEFT JOIN 同口径：报案缺行时报告案号为空串，
        // 而不是让整行消失（回填窗口内 report_id 尚未落库的真实形态）。
        ClaimReport report = reportRepo.findById(c.getReportId());
        p.setReportId(c.getReportId());
        p.setReportNo(report == null ? "" : report.getReportNo());
        p.setPolicyNo(c.getPolicyNo());
        p.setPlanId(c.getPlanId());
        p.setInsuredIdHash(c.getInsuredIdHash());
        p.setClaimType(c.getClaimType());
        p.setStatus(c.status().name());
        p.setStage(c.status().name());
        p.setHangUpStatus(0);
        p.setInvoiceCode(c.getInvoiceCode());
        p.setInvoiceNo(c.getInvoiceNo());
        p.setOutInsureTime(c.getOutInsureTime());
        p.setSourceChannel(c.getSourceChannel());
        p.setSourceSystem(c.getSourceSystem());
        p.setClaimAmount(c.getClaimAmount());
        p.setApprovedAmount(c.getApprovedAmount());
        p.setFirstReviewerId(c.getFirstReviewerId());
        p.setSecondReviewerId(c.getSecondReviewerId());
        p.setRejectComment(c.getRejectComment());
        p.setRejectType(c.getRejectType());
        p.setPlanVersion(c.getPlanVersion());
        p.setCreatedAt(c.getCreatedAt());
        p.setItemId(it.getId());
        p.setItemName(it.getItemName());
        p.setItemCode(it.getItemCode());
        p.setItemCategory(it.getCategory());
        p.setItemQuantity(it.getQuantity());
        p.setItemUnitPrice(it.getUnitPrice());
        p.setItemAmount(it.getAmount());
        p.setItemSocialFlag(it.getSocialFlag());
        p.setItemSelfPay1(it.getSelfPay1());
        p.setItemValidAmount(it.getValidAmount());
        p.setItemInvalidAmount(it.getInvalidAmount());
        rows.add(p);
      }
      return rows;
    }

    /**
     * 跨键检索的内存夹具：与 {@code searchByKeyword.sql} 同口径的最小实现。
     *
     * <p>SQL 的 {@code LIKE :pattern}（{@code %xxx%}）在内存里退化为 contains；{@code matchedKey}
     * 仍只回受控分类码，绝不回被匹配到的 PII 值。此夹具此前漏实现该接口，因增量编译长期未暴露，全量 {@code mvn test} 会在 test-compile 阶段直接失败。
     */
    @Override
    public List<com.bone.claim.domain.model.claim.projection.ClaimSearchHit> searchByKeyword(
        String pattern, int limit) {
      String needle = pattern == null ? "" : pattern.replace("%", "").replace("!", "");
      if (needle.isEmpty() || limit <= 0) {
        return List.of();
      }
      List<com.bone.claim.domain.model.claim.projection.ClaimSearchHit> rows = new ArrayList<>();
      for (ClaimCase c : store.values()) {
        String matchedKey = searchMatchedKey(c, needle);
        if (matchedKey == null) {
          continue;
        }
        rows.add(
            new com.bone.claim.domain.model.claim.projection.ClaimSearchHit(
                c.getId(),
                c.getClaimNo(),
                c.getPolicyNo(),
                c.status().name(),
                c.status().name(),
                matchedKey,
                c.getCreatedAt()));
        if (rows.size() >= limit) {
          break;
        }
      }
      return rows;
    }

    /** CASE 顺序与 SQL 一致； insure/person hash 命中归为 OTHER（不回 PII 原值）。 */
    private static String searchMatchedKey(ClaimCase c, String needle) {
      if (searchLike(c.getClaimNo(), needle)) return "CLAIM_NO";
      if (searchLike(c.getPolicyNo(), needle)) return "POLICY_NO";
      if (searchLike(c.getInvoiceNo(), needle)) return "INVOICE_NO";
      if (searchLike(c.getInvoiceCode(), needle)) return "INVOICE_CODE";
      if (searchLike(c.getInsuredIdHash(), needle)) return "OTHER";
      return null;
    }

    private static boolean searchLike(String value, String needle) {
      return value != null && value.toLowerCase().contains(needle.toLowerCase());
    }

    @Override
    public List<ClaimTenantRef> findStaleEvidenceClaimsAllTenants(java.sql.Timestamp before) {
      return List.of();
    }

    @Override
    public List<ClaimTenantRef> findFinishedForInspectionAllTenants(int limit) {
      return List.of();
    }

    @Override
    public List<ClaimTenantRef> findActiveClaimsAllTenants(int limit) {
      return List.of();
    }

    @Override
    public ClaimCase findByClaimNo(Long t, String claimNo) {
      return store.values().stream()
          .filter(c -> Objects.equals(c.getClaimNo(), claimNo))
          .findFirst()
          .orElse(null);
    }

    @Override
    public ClaimCase findByIdempotencyKey(Long t, String key) {
      return store.values().stream()
          .filter(c -> Objects.equals(c.getIdempotencyKey(), key))
          .findFirst()
          .orElse(null);
    }

    @Override
    public PageResult<ClaimHeadProjection> findClaimPage(
        Long t, List<ClaimStatus> statuses, String sourceChannel, int page, int size) {
      List<ClaimHeadProjection> list =
          store.values().stream()
              .filter(c -> statuses == null || statuses.isEmpty() || statuses.contains(c.status()))
              .map(ClaimHeadProjection::from)
              .toList();
      return PageResult.of(list, (long) list.size(), page, size);
    }
  }

  static class InMemoryClaimItemRepository extends InMemoryRepository<ClaimItem>
      implements ClaimItemRepository {
    @Override
    public List<ClaimItem> findByClaimId(long claimId) {
      return store.values().stream()
          .filter(it -> Objects.equals(it.getClaimId(), claimId))
          .toList();
    }
  }

  static class InMemoryAdjustmentRepository extends InMemoryRepository<Adjustment>
      implements AdjustmentRepository {
    @Override
    public Adjustment findById(long id) {
      return store.get(id);
    }

    @Override
    public Adjustment findLatestByClaimId(long claimId) {
      return store.values().stream()
          .filter(a -> Objects.equals(a.getClaimId(), claimId))
          .max(Comparator.comparingLong(Adjustment::getId))
          .orElse(null);
    }

    /**
     * 内存态：归因行挂在聚合内、重算即整体替换集合，故"清旧行"无副作用。
     *
     * <p>真实库的旧行叠加只出现在 SQL 层（级联写 orphanRemoval=false），由 {@code
     * scripts/e2e/claim-fee-category-e2e.mjs} 的「撤规则后逐行比例全为 90%」守住。
     */
    @Override
    public int supersedeLinesByCalculationId(long id) {
      return 0;
    }

    @Override
    public List<AdjustmentLine> findLinesByCalculationId(long id) {
      Adjustment a = store.get(id);
      return a == null ? List.of() : a.getLines();
    }
  }

  static class InMemoryLiabilityRepository extends InMemoryRepository<AdjLiability>
      implements LiabilityRepository {
    @Override
    public AdjLiability findById(long id) {
      return store.get(id);
    }

    @Override
    public List<AdjLiability> findActiveByPlanId(long planId) {
      return store.values().stream()
          .filter(l -> Objects.equals(l.getPlanId(), planId) && l.isActive())
          .toList();
    }

    @Override
    public AdjLiability findActiveByUuid(String liabilityUuid) {
      return store.values().stream()
          .filter(l -> Objects.equals(l.getLiabilityUuid(), liabilityUuid) && l.isActive())
          .findFirst()
          .orElse(null);
    }

    @Override
    public List<AdjLiability> findByPlanId(long planId) {
      return store.values().stream().filter(l -> Objects.equals(l.getPlanId(), planId)).toList();
    }

    @Override
    public AdjLiability findByUuidAndVersion(String uuid, String version) {
      return store.values().stream()
          .filter(
              l ->
                  Objects.equals(l.getLiabilityUuid(), uuid)
                      && Objects.equals(l.getLiabilityVersion(), version))
          .findFirst()
          .orElse(null);
    }
  }

  static class InMemoryLiabilityFeeRuleRepository extends InMemoryRepository<LiabilityFeeRule>
      implements LiabilityFeeRuleRepository {}

  static class InMemoryEvidenceRepository extends InMemoryRepository<Evidence>
      implements EvidenceRepository {
    @Override
    public Evidence findById(long id) {
      return store.get(id);
    }

    @Override
    public List<Evidence> findByClaimId(long claimId) {
      return store.values().stream().filter(e -> Objects.equals(e.getClaimId(), claimId)).toList();
    }
  }

  static class InMemoryDecisionExecutionRepository extends InMemoryRepository<DecisionExecution>
      implements DecisionExecutionRepository {
    @Override
    public DecisionExecution findActiveByClaimId(long claimId) {
      return store.values().stream()
          .filter(
              e ->
                  Objects.equals(e.getClaimId(), claimId)
                      && Integer.valueOf(1).equals(e.getActiveFlag()))
          .findFirst()
          .orElse(null);
    }

    @Override
    public DecisionExecution findLatestByClaimId(long claimId) {
      return store.values().stream()
          .filter(e -> Objects.equals(e.getClaimId(), claimId))
          .max(Comparator.comparingLong(DecisionExecution::getId))
          .orElse(null);
    }

    @Override
    public List<DecisionTraceNode> findTracesByTraceId(String traceId) {
      return List.of();
    }

    @Override
    public DecisionExecution findByTraceId(String traceId) {
      return store.values().stream()
          .filter(e -> Objects.equals(e.getTraceId(), traceId))
          .findFirst()
          .orElse(null);
    }

    /**
     * 评测样本导出的数据源替身：与真实 SQL 同口径——只取收敛态（SUCCESS/FALLBACK）、按完成时间倒序。
     *
     * <p>替身必须复制真实 SQL 的<b>过滤语义</b>而不是「返回全部」：否则评测导出在用例里看起来能用， 上生产却因为把 RUNNING/FAILED
     * 也算进去而让准确率被未完成项稀释。
     */
    @Override
    public List<DecisionExecution> findConvergedInWindow(Instant from, Instant to) {
      return store.values().stream()
          .filter(e -> "SUCCESS".equals(e.getStatus()) || "FALLBACK".equals(e.getStatus()))
          .filter(
              e ->
                  e.getFinishedAt() != null
                      && !e.getFinishedAt().isBefore(from)
                      && e.getFinishedAt().isBefore(to))
          .sorted(Comparator.comparing(DecisionExecution::getFinishedAt).reversed())
          .toList();
    }

    /**
     * 运行期健康度的数据源替身：与真实 SQL 同口径——按节点名 + 落库时间窗过滤。
     *
     * <p>同样复制真实 SQL 的<b>过滤语义</b>而不是「返回全部」：节点名写错或时间窗写错时，替身若照样返回数据， 用例会绿、生产会静默空窗——
     * 而「空窗」在健康度报表里看起来正是「近期没有决策」。
     */
    @Override
    public List<DecisionTraceNode> findAiAssessNodesInWindow(
        String nodeName, Instant from, Instant to) {
      return store.values().stream()
          .flatMap(e -> e.traces().stream())
          .filter(n -> Objects.equals(n.getNodeName(), nodeName))
          .filter(
              n ->
                  n.getCreatedAt() != null
                      && !n.getCreatedAt().toInstant().isBefore(from)
                      && n.getCreatedAt().toInstant().isBefore(to))
          .toList();
    }
  }

  static class InMemorySettlementRepository extends InMemoryRepository<SettlementOrder>
      implements SettlementRepository {
    @Override
    public SettlementOrder findLatestByClaimId(long claimId) {
      return store.values().stream()
          .filter(s -> Objects.equals(s.getClaimId(), claimId))
          .max(Comparator.comparingLong(SettlementOrder::getId))
          .orElse(null);
    }

    @Override
    public List<SettlementOrder> findByClaimId(long claimId) {
      return store.values().stream()
          .filter(s -> Objects.equals(s.getClaimId(), claimId))
          .sorted(Comparator.comparingInt(SettlementOrder::getAttempt))
          .toList();
    }

    @Override
    public List<SettlementOrder> findByBizDate(LocalDate bizDate) {
      return List.of();
    }

    @Override
    public List<FundingEvent> findFundingEventsBySettlementId(long settlementId) {
      return List.of();
    }
  }

  static class InMemoryQuotaAccountRepository extends InMemoryRepository<QuotaAccount>
      implements QuotaAccountRepository {
    @Override
    public QuotaAccount findById(long id) {
      return store.get(id);
    }

    @Override
    public QuotaAccount findAccount(
        String insuredIdHash,
        String policyNo,
        long planId,
        int quotaYear,
        String quotaType,
        String liabilityUuid) {
      return store.values().stream()
          .filter(
              a ->
                  Objects.equals(a.getInsuredIdHash(), insuredIdHash)
                      && Objects.equals(a.getPolicyNo(), policyNo)
                      && Objects.equals(a.getPlanId(), planId)
                      && Objects.equals(a.getQuotaYear(), quotaYear)
                      && Objects.equals(a.getQuotaType(), quotaType)
                      && Objects.equals(a.getLiabilityUuid(), liabilityUuid))
          .findFirst()
          .orElse(null);
    }

    @Override
    public List<QuotaTransaction> findTransactions(long accountId) {
      QuotaAccount a = store.get(accountId);
      return a == null ? List.of() : a.getTransactions();
    }

    @Override
    public List<QuotaTransaction> findAllTransactions() {
      List<QuotaTransaction> all = new ArrayList<>();
      for (QuotaAccount a : store.values()) {
        if (a.getTransactions() != null) {
          all.addAll(a.getTransactions());
        }
      }
      return all;
    }

    @Override
    public List<QuotaAccount> findAllAccounts() {
      return new ArrayList<>(store.values());
    }

    @Override
    public List<QuotaAccount> findAccountsByPolicyNo(String policyNo) {
      return store.values().stream()
          .filter(a -> Objects.equals(a.getPolicyNo(), policyNo))
          .collect(Collectors.toList());
    }

    @Override
    public List<QuotaAccount> findAccountsByPolicyAndInsured(
        String policyNo, String insuredIdHash) {
      return store.values().stream()
          .filter(
              a ->
                  Objects.equals(a.getPolicyNo(), policyNo)
                      && Objects.equals(a.getInsuredIdHash(), insuredIdHash))
          .collect(Collectors.toList());
    }
  }

  static class InMemoryAppealRepository extends InMemoryRepository<AppealRecord>
      implements AppealRepository {
    @Override
    public AppealRecord findLatestByClaimId(long claimId) {
      return store.values().stream()
          .filter(a -> Objects.equals(a.getClaimId(), claimId))
          .max(Comparator.comparingLong(AppealRecord::getId))
          .orElse(null);
    }
  }

  static class InMemoryInspectionRepository extends InMemoryRepository<InspectionRecord>
      implements InspectionRepository {
    @Override
    public InspectionRecord findByInspectionNo(String inspectionNo) {
      return store.values().stream()
          .filter(r -> Objects.equals(r.getInspectionNo(), inspectionNo))
          .findFirst()
          .orElse(null);
    }

    @Override
    public InspectionRecord findLatestByClaimId(long claimId) {
      return store.values().stream()
          .filter(r -> Objects.equals(r.getClaimId(), claimId))
          .max(Comparator.comparingLong(InspectionRecord::getId))
          .orElse(null);
    }

    @Override
    public java.util.List<InspectionRecord> findConcludedInWindow(
        java.time.Instant from, java.time.Instant to) {
      return store.values().stream()
          .filter(r -> "CONCLUDED".equals(r.getStatus()))
          .filter(
              r ->
                  r.getInspectedAt() != null
                      && !r.getInspectedAt().isBefore(from)
                      && r.getInspectedAt().isBefore(to))
          .sorted(Comparator.comparingLong(InspectionRecord::getId).reversed())
          .toList();
    }

    /**
     * 与 {@code findDiffConcludedInWindow.sql} 同窗同过滤：只取 CONCLUDED 且 result=DIFF， 按结论时间 / id 倒序，500
     * 条上界。错误预算用 {@link #findConcludedInWindow} 的 PASS+DIFF 全量做分母，本方法只做差异样本分子，两者不得在替身里复用同一实现 （复用会被
     * PASS 挤满上界，静默裁掉真正的 DIFF）。
     */
    @Override
    public java.util.List<InspectionRecord> findDiffConcludedInWindow(
        java.time.Instant from, java.time.Instant to) {
      return store.values().stream()
          .filter(r -> "CONCLUDED".equals(r.getStatus()))
          .filter(r -> "DIFF".equals(r.getResult()))
          .filter(
              r ->
                  r.getInspectedAt() != null
                      && !r.getInspectedAt().isBefore(from)
                      && r.getInspectedAt().isBefore(to))
          .sorted(
              (a, b) -> {
                int byTime = b.getInspectedAt().compareTo(a.getInspectedAt());
                return byTime != 0 ? byTime : Long.compare(b.getId(), a.getId());
              })
          .limit(500)
          .toList();
    }
  }

  // ===================== 端口替身 =====================

  static class InMemoryPolicyQueryPort implements PolicyQueryPort {
    private final Map<String, PolicySnapshot> map = new LinkedHashMap<>();

    void seed(String policyNo, Long planId, String insuredIdHash, Instant from, Instant to) {
      map.put(
          policyNo + "|" + planId,
          new PolicySnapshot(
              policyNo, "", planId, "v1", java.util.List.of(insuredIdHash), from, to));
    }

    @Override
    public Optional<PolicySnapshot> findActivePolicy(String policyNo, Long planId) {
      return Optional.ofNullable(map.get(policyNo + "|" + planId));
    }

    /**
     * 场景夹具不建保司号（{@code seed} 一律写空串）⇒ 本方法恒返回空。
     *
     * <p>按保司号收单的解析规则（唯一命中 / 按被保人收敛 / 多命中 fail-closed）由 {@code ClaimCaseApplicationServiceTest}
     * 直接覆盖：那几条是纯编排判定，不需要拖整套场景夹具。
     */
    @Override
    public java.util.List<PolicySnapshot> findActivePoliciesByInsurerNo(
        String insurerPolicyNo, Long planId) {
      return map.values().stream()
          .filter(s -> insurerPolicyNo != null && insurerPolicyNo.equals(s.insurerPolicyNo()))
          .toList();
    }

    /** 场景里不区分"生效中"与"仅期间"：年度口径需要能回答已满期保单。 */
    @Override
    public Optional<PolicySnapshot> findByPolicy(String policyNo, Long planId) {
      return Optional.ofNullable(map.get(policyNo + "|" + planId));
    }
  }

  static class CapturingEventPublisher implements DomainEventPublisher {
    public final List<Object> published = new ArrayList<>();

    @Override
    public void publish(com.bone.core.domain.DomainEvent event) {
      published.add(event);
    }

    @Override
    public void publishAll(
        java.util.Collection<? extends com.bone.core.domain.DomainEvent> events) {
      published.addAll(events);
    }
  }

  static class ScenarioContextPort implements ClaimContextPort {
    private final Map<Long, ClaimContextView> views = new LinkedHashMap<>();

    void set(long claimId, ClaimContextView view) {
      views.put(claimId, view);
    }

    @Override
    public ClaimContextView getContext(long claimId) {
      return views.getOrDefault(
          claimId,
          new ClaimContextView(
              claimId, "OUTPATIENT", BigDecimal.ZERO, false, false, BigDecimal.ZERO, false));
    }
  }
}
