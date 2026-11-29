package com.bone.claim.application;

import com.bone.claim.application.port.out.DecisionFlowConfigPort;
import com.bone.claim.application.port.out.DecisionMetricsPort;
import com.bone.claim.application.port.out.DecisionNodeHandler;
import com.bone.claim.application.port.out.DecisionNodeHandler.DecisionNodeContext;
import com.bone.claim.application.port.out.DecisionNodeHandler.DecisionNodeOutcome;
import com.bone.claim.application.port.out.RuleEnginePort;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.application.port.out.TriageLimitsPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.claim.valueobject.ClaimStatus;
import com.bone.claim.domain.model.decision.AiConfidenceSource;
import com.bone.claim.domain.model.decision.AiDiscrepancyRouting;
import com.bone.claim.domain.model.decision.DecisionExecution;
import com.bone.claim.domain.model.decision.DecisionExecution.Status;
import com.bone.claim.domain.model.decision.DecisionGraph;
import com.bone.claim.domain.model.decision.DecisionNodeStatus;
import com.bone.claim.domain.model.decision.DecisionNodeType;
import com.bone.claim.domain.model.decision.DecisionResult;
import com.bone.claim.domain.model.decision.DecisionTier;
import com.bone.claim.domain.model.decision.DecisionTriage;
import com.bone.claim.domain.model.decision.TriageLimits;
import com.bone.claim.domain.model.rule.event.ClaimRulesEvaluatedEvent;
import com.bone.core.util.DistributedIdGenerator;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * 决策图执行器（自建轻量 DAG，§7.3）。
 *
 * <p>业界实践要点：
 *
 * <ul>
 *   <li><b>执行不在事务内</b>：节点可能含 LLM 调用（秒级），先在内存聚合轨迹，收敛后单次短事务落库， 避免长事务持锁（AGENTS §7 禁悲观锁）；
 *   <li><b>LLM 不可用 → 降级纯规则路径</b>（不是直接失败），执行状态记 FALLBACK；
 *   <li><b>确定性节点失败 → 中止并转人工</b>（fail-safe）；
 *   <li><b>结论由确定性分诊计算</b>，资金、拒赔、理算仍由确定性代码与人工独占（"AI 不碰钱"）；
 *   <li><b>AI 认知驱动非资金流程状态</b>：白名单内的差异提示可把「自动通过」拉回补件/复核档 （{@link
 *       AiDiscrepancyRouting}），原因码落轨迹可回放——这是 AI 输出首次真正改变流程走向；
 *   <li><b>可观测 + 可追溯</b>：终态分布与单节点耗时经 {@link DecisionMetricsPort} 出站埋点；调用方漏传模型/提示词 版本时，用 AI
 *       节点自报值回填，避免"回放与复算必需"的溯源字段静默留空。
 * </ul>
 */
@Service
public class DecisionGraphExecutor {

  private final DecisionExecutionApplicationService decisionExecutionApplicationService;
  private final ClaimCaseApplicationService claimCaseApplicationService;
  private final TenantPort tenantPort;
  private final DecisionMetricsPort decisionMetricsPort;

  /**
   * 模型缺席的分诊原因码。必须装得进 {@code claim_decision_execution.triage_reason VARCHAR(32)}： MySQL 严格模式下超长是整条语句
   * ERROR 1406 回滚，不是静默截断（见 AiDiscrepancyCodes 的实证）。
   */
  private static final String REASON_MODEL_ABSENT_AUTO_STAGE = "MODEL_ABSENT_AUTO_STAGE";

  private final TriageLimitsPort triageLimitsPort;
  private final Map<String, DecisionNodeHandler> handlers;
  private final AiRolloutApplicationService rolloutService;
  private final DecisionFlowConfigPort flowConfigPort;

  /** 流程配置显式跳过 AI 评估时的分诊原因码（triage_reason VARCHAR(32)，21 字符）。 */
  private static final String REASON_FLOW_CONFIG_AI_SKIPPED = "FLOW_CONFIG_AI_SKIPPED";

  /** 轨迹输出序列化：嵌套对象必须是真 JSON，不能用 Java toString（读侧按 JSON.parse 取 bbox/分步）。 */
  private static final ObjectMapper TRACE_MAPPER = new ObjectMapper();

  /** 测试基座 / 无阶段机装配：保持既有降级行为逐位不变。 */
  public DecisionGraphExecutor(
      DecisionExecutionApplicationService decisionExecutionApplicationService,
      ClaimCaseApplicationService claimCaseApplicationService,
      TenantPort tenantPort,
      DecisionMetricsPort decisionMetricsPort,
      TriageLimitsPort triageLimitsPort,
      List<DecisionNodeHandler> handlers) {
    this(
        decisionExecutionApplicationService,
        claimCaseApplicationService,
        tenantPort,
        decisionMetricsPort,
        triageLimitsPort,
        handlers,
        null);
  }

  /** 测试基座（7 参）：不带流程配置端口，行为与本轮改造前逐位一致。 */
  public DecisionGraphExecutor(
      DecisionExecutionApplicationService decisionExecutionApplicationService,
      ClaimCaseApplicationService claimCaseApplicationService,
      TenantPort tenantPort,
      DecisionMetricsPort decisionMetricsPort,
      TriageLimitsPort triageLimitsPort,
      List<DecisionNodeHandler> handlers,
      AiRolloutApplicationService rolloutService) {
    this(
        decisionExecutionApplicationService,
        claimCaseApplicationService,
        tenantPort,
        decisionMetricsPort,
        triageLimitsPort,
        handlers,
        rolloutService,
        null);
  }

  /** Spring 装配入口：注入放量阶段机与流程配置端口（v2 校准 A3-1 / M5）。 */
  @Autowired
  public DecisionGraphExecutor(
      DecisionExecutionApplicationService decisionExecutionApplicationService,
      ClaimCaseApplicationService claimCaseApplicationService,
      TenantPort tenantPort,
      DecisionMetricsPort decisionMetricsPort,
      TriageLimitsPort triageLimitsPort,
      List<DecisionNodeHandler> handlers,
      AiRolloutApplicationService rolloutService,
      DecisionFlowConfigPort flowConfigPort) {
    this.decisionExecutionApplicationService = decisionExecutionApplicationService;
    this.claimCaseApplicationService = claimCaseApplicationService;
    this.tenantPort = tenantPort;
    this.decisionMetricsPort = decisionMetricsPort;
    this.triageLimitsPort = triageLimitsPort;
    this.rolloutService = rolloutService;
    this.flowConfigPort = flowConfigPort;
    this.handlers =
        handlers.stream()
            .collect(
                Collectors.toMap(
                    DecisionNodeHandler::nodeName, h -> h, (a, b) -> a, LinkedHashMap::new));
  }

  /**
   * 诊断用访问器：返回已装配的决策节点处理器（键=节点名）。
   *
   * <p>供装配冒烟测试断言「Spring 真的把 N 个 handler 收进执行器」，以及运行时健康自检 （历史上曾因零实现导致 map 为空、决策图永远 {@code
   * MANUAL_REQUIRED} 的假绿）。
   */
  public Map<String, DecisionNodeHandler> handlers() {
    return handlers;
  }

  /** 版本快照（复算与回放的前提）。 */
  public record DecisionVersions(
      String graphVersion,
      String ruleVersion,
      String modelVersion,
      String promptVersion,
      String catalogVersion) {

    /** 版本快照是 NOT NULL 列：缺省 graph/rule 统一收敛到 canonical 图的 "v1"。 */
    public DecisionVersions effective() {
      return new DecisionVersions(
          blank(graphVersion) ? "v1" : graphVersion,
          blank(ruleVersion) ? "v1" : ruleVersion,
          modelVersion,
          promptVersion,
          catalogVersion);
    }

    private static boolean blank(String value) {
      return value == null || value.isBlank();
    }
  }

  /** 执行结果。 */
  public record DecisionExecutionResult(
      String traceId,
      Long claimId,
      String decisionResult,
      String decisionTier,
      String status,
      int traceCount,
      java.math.BigDecimal aiConfidence,
      String confidenceSource,
      String triageReason) {

    /** 兼容：既有执行侧调用只关心六项基础字段，置信度三字段缺省为「未提供」。 */
    public DecisionExecutionResult(
        String traceId,
        Long claimId,
        String decisionResult,
        String decisionTier,
        String status,
        int traceCount) {
      this(traceId, claimId, decisionResult, decisionTier, status, traceCount, null, null, null);
    }
  }

  /** 同步执行一次决策图（内存聚合轨迹，收敛后首次落库）。 */
  public DecisionExecutionResult execute(long claimId, DecisionVersions versions) {
    return executeInternal(claimId, versions, null);
  }

  /** 恢复异步提交已预落的 RUNNING 行执行；传入的 traceId 即 jobId，绝不为同一次提交插入第二条执行记录。 */
  public DecisionExecutionResult execute(long claimId, DecisionVersions versions, String traceId) {
    DecisionExecution submitted = decisionExecutionApplicationService.findByTraceId(traceId);
    if (submitted == null || !submitted.getClaimId().equals(claimId)) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_DECISION_NOT_FOUND, traceId);
    }
    if (submitted.statusEnum() != Status.RUNNING) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_DECISION_ACTIVE_CONFLICT, claimId);
    }
    return executeInternal(claimId, versions, submitted);
  }

  /** 异步提交前置校验：预落 RUNNING 行之前，先挡掉不允许进入决策段的状态。 */
  public void requireExecutable(long claimId) {
    requireDecisionSegment(claimCaseApplicationService.getClaimAggregate(claimId));
  }

  private DecisionExecutionResult executeInternal(
      long claimId, DecisionVersions versions, DecisionExecution submittedExecution) {
    long decisionBegin = System.nanoTime();
    ClaimCase claim = claimCaseApplicationService.getClaimAggregate(claimId);
    requireDecisionSegment(claim);

    DecisionExecution active = decisionExecutionApplicationService.findActive(claimId);
    if (active != null
        && (submittedExecution == null
            || !active.getTraceId().equals(submittedExecution.getTraceId()))) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_DECISION_ACTIVE_CONFLICT, claimId);
    }

    DecisionGraph graph = DecisionGraph.canonical();
    // M5：流程配置的真实读取点。空集/读失败/未注入端口 → 按 canonical 图原样执行，逐位不变。
    Set<String> skippable = safeSkippable(claim.getTenantId());
    boolean flowConfigAiSkipped = false;
    DecisionVersions effective = versions.effective();
    DecisionExecution execution =
        submittedExecution != null
            ? submittedExecution
            : DecisionExecution.start(
                DistributedIdGenerator.generateLongId(),
                tenantPort.currentTenantId(),
                UUID.randomUUID().toString(),
                claimId,
                effective.graphVersion(),
                effective.ruleVersion(),
                effective.modelVersion(),
                effective.promptVersion(),
                effective.catalogVersion());

    // G2-1：规则命中留痕在节点执行完毕、outputs 汇总后注册（见下方 execution.recordRuleHits）。
    // 不在此处注册：此刻节点尚未执行、命中明细还未产生，且基类 addDomainEvent 是 protected。

    Map<String, Object> outputs = new HashMap<>();
    BigDecimal confidence = null;
    // 置信度溯源：与 confidence 的每一次覆写同步推导（见下各分支），落结论时随 ai_confidence 一起入库。
    AiConfidenceSource confidenceSource = AiConfidenceSource.UNKNOWN;
    boolean fallback = false;
    // 结构性缺能力：确定性节点根本没有处理器（装配不全），此时任何下游结论都不可信 → 一刀切转人工。
    boolean structuralMissing = false;
    // 节点自报"无法判定"：依赖能力未接入（知识/规则/视觉/图计算），节点仍产出了其余字段 → 只兜"本会自动放款"。
    boolean capabilityMissing = false;
    // 能力缺失的受控原因码：节点自报优先（如 KNOWLEDGE_UNAVAILABLE / CAPABILITY_MISSING:RULE_ENGINE），
    // 缺省为处理器未装配的通用码。只进 trace/审计，不参与金额计算。
    String capabilityReason = "CAPABILITY_MISSING";
    boolean evidenceMissing = false;
    int seq = 0;

    for (DecisionGraph.Node node : graph.nodes()) {
      seq++;
      if (skippable.contains(node.name())
          && node.type() == DecisionNodeType.LLM
          && DecisionGraph.isSkippable(node.name())) {
        // 白名单二次确认：只有 LLM 的 AiAssess 可跳；Adjust 等金额节点绝不外放。
        flowConfigAiSkipped = true;
        execution.recordTrace(
            seq,
            node.type(),
            node.name(),
            "",
            null,
            DecisionNodeStatus.SKIPPED,
            "FLOW_CONFIG_SKIP",
            0);
        decisionMetricsPort.recordNode(node.name(), DecisionNodeStatus.SKIPPED.name(), 0);
        continue;
      }
      DecisionNodeHandler handler = handlers.get(node.name());
      if (handler == null) {
        if (node.type() == DecisionNodeType.LLM) {
          // LLM 能力不可用 → 降级纯规则路径（非中止）
          fallback = true;
          execution.recordTrace(
              seq,
              node.type(),
              node.name(),
              "",
              null,
              DecisionNodeStatus.FALLBACK,
              "LLM_UNAVAILABLE",
              0);
          confidence = asDecimal(outputs.get("ruleConfidence"));
          confidenceSource = AiConfidenceSource.FALLBACK;
          decisionMetricsPort.recordNode(node.name(), DecisionNodeStatus.FALLBACK.name(), 0);
          continue;
        }
        // 确定性节点能力缺失：链路不完整 → fail-safe 转人工
        structuralMissing = true;
        execution.recordTrace(
            seq, node.type(), node.name(), "", null, DecisionNodeStatus.SKIPPED, "NO_HANDLER", 0);
        decisionMetricsPort.recordNode(node.name(), DecisionNodeStatus.SKIPPED.name(), 0);
        continue;
      }
      long begin = System.nanoTime();
      try {
        DecisionNodeOutcome outcome =
            handler.execute(
                new DecisionNodeContext(claimId, execution.getTraceId(), node, outputs));
        int cost = (int) ((System.nanoTime() - begin) / 1_000_000);
        execution.recordTrace(
            seq,
            node.type(),
            node.name(),
            outcome.inputSummary(),
            toJson(outcome.output()),
            outcome.status(),
            outcome.actionResult(),
            cost);
        decisionMetricsPort.recordNode(node.name(), outcome.status().name(), cost);
        outputs.putAll(outcome.output());
        // 节点自报"无法判定"（knowledge/rule/vision/graph 任一能力缺失）：并入统一的 fail-safe 通道。
        // 与 rejectSuggested 严格分离——前者转人工，后者才是不利决定（见 AiAssessNodeHandler）。
        if (Boolean.TRUE.equals(outcome.output().get("capabilityMissing"))) {
          capabilityMissing = true;
          Object reason = outcome.output().get("capabilityReason");
          if (reason instanceof String s && !s.isBlank()) {
            capabilityReason = s;
          }
        }
        if (outcome.confidence() != null) {
          confidence = outcome.confidence();
          // 置信度来源随覆写同步推导：LLM 节点的数按模型标识归因（桩/真实模型/缺标识），
          // 确定性节点给的数本质是规则路径计算（与 LLM 降级分支同性质）。
          confidenceSource =
              node.type() == DecisionNodeType.LLM
                  ? AiConfidenceSource.derive(false, aiVersion(outputs, "aiModel"))
                  : AiConfidenceSource.FALLBACK;
        }
        if (node.type() == DecisionNodeType.LLM
            && outcome.status() == DecisionNodeStatus.FALLBACK) {
          fallback = true;
        }
        if (Boolean.FALSE.equals(outcome.output().get("hasEvidence"))) {
          // 证据未齐 → 短路：结论已定（补件），不再执行后续节点
          evidenceMissing = true;
          break;
        }
      } catch (RuntimeException ex) {
        int cost = (int) ((System.nanoTime() - begin) / 1_000_000);
        if (node.type() == DecisionNodeType.LLM) {
          // LLM 不可用 → 降级纯规则路径（置信度取规则路径结论）
          fallback = true;
          execution.recordTrace(
              seq,
              node.type(),
              node.name(),
              "",
              null,
              DecisionNodeStatus.FALLBACK,
              "LLM_UNAVAILABLE",
              cost);
          confidence = asDecimal(outputs.get("ruleConfidence"));
          confidenceSource = AiConfidenceSource.FALLBACK;
          decisionMetricsPort.recordNode(node.name(), DecisionNodeStatus.FALLBACK.name(), cost);
        } else {
          // 确定性节点失败 → 中止并转人工
          execution.recordTrace(
              seq,
              node.type(),
              node.name(),
              "",
              null,
              DecisionNodeStatus.FAILED,
              ex.getClass().getSimpleName(),
              cost);
          decisionMetricsPort.recordNode(node.name(), DecisionNodeStatus.FAILED.name(), cost);
          execution.backfillAiVersions(
              aiVersion(outputs, "aiModel"), aiVersion(outputs, "aiPromptVersion"));
          execution.fail();
          saveExecution(execution, submittedExecution != null);
          decisionMetricsPort.recordDecision(
              new DecisionMetricsPort.DecisionMetric(
                  execution.getDecisionResult(),
                  execution.getDecisionTier(),
                  false,
                  elapsedMillis(decisionBegin)));
          return toResult(execution);
        }
      }
    }

    DecisionTriage.Outcome outcome;
    if (evidenceMissing) {
      outcome =
          new DecisionTriage.Outcome(
              DecisionResult.NEED_MORE_EVIDENCE, DecisionTier.MANUAL, "EVIDENCE_MISSING");
    } else if (structuralMissing) {
      // 装配不全（节点无处理器）：输出全部来自缺省值，连"是否缺件"都不可信 → 不得误判为补件
      outcome =
          new DecisionTriage.Outcome(
              DecisionResult.MANUAL_REQUIRED, DecisionTier.MANUAL, "CAPABILITY_MISSING");
    } else {
      // 阈值外置（§8.3 / §11.4）：按案件所属租户取生效阈值；无配置 / 配置非法 / 越界项均回落代码基线，
      // 因此「不加配置」时本行与硬编码常量的结果逐位一致。
      TriageLimits.Resolution limits = triageLimitsPort.triageLimits(claim.getTenantId());
      outcome =
          DecisionTriage.evaluate(
              new DecisionTriage.Input(
                  asBoolean(outputs.get("hasEvidence")),
                  !Boolean.FALSE.equals(outputs.get("evidenceParsed")),
                  asBoolean(outputs.get("ruleConflict")),
                  asDecimal(outputs.get("amount")),
                  confidence,
                  asDecimal(outputs.get("ocrConfidence")),
                  asBoolean(outputs.get("riskHit")),
                  asBoolean(outputs.get("fraudGatePassed")),
                  asBoolean(outputs.get("rejectSuggested"))),
              limits.limits());
      // 能力缺失只兜"唯一危险态"：本会 AUTO_APPROVE（自动放款）但存在"无法判定"的能力环节。
      // 其余结论本就走人工/复核档，且带更精确的原因码（大额复核档位、风控命中、验真未过等），不得被本兜底覆盖，
      // 否则会把"大额双人复核"降级成"普通人工"，或把"有依据的拒赔建议"抹成"无法判定"。
      if (capabilityMissing && outcome.result() == DecisionResult.AUTO_APPROVE) {
        outcome =
            new DecisionTriage.Outcome(
                DecisionResult.MANUAL_REQUIRED, DecisionTier.MANUAL, capabilityReason);
      }
    }

    // M5：配置显式跳过 AI 评估 → 一律转人工（fail-closed）。跳过不是提速、更不是绕过 AI 收紧；
    // 无条件覆盖而非只兜 AUTO_APPROVE，避免 SHADOW 档用「少了一条 AI 认知」静默换自动通过。
    if (flowConfigAiSkipped) {
      outcome =
          new DecisionTriage.Outcome(
              DecisionResult.MANUAL_REQUIRED, DecisionTier.MANUAL, REASON_FLOW_CONFIG_AI_SKIPPED);
    }

    // v2 校准 A3-1「分桶必需」：只在 CANARY / AUTOMATED（允许自动出金）档要求模型真实参与。
    // LLM 节点 FALLBACK 意味着模型没跑过；此时不得由纯规则路径产出 AUTO_APPROVE——摘除模型即断流。
    // SHADOW / ASSISTED 与未注入阶段机的测试基座保持原有降级行为，零行为变更；本收紧只改结论档位，
    // 不碰金额、不产拒赔、不改资金状态。原因码落 triage_reason 供回放与聚合。
    if (fallback
        && outcome.result() == DecisionResult.AUTO_APPROVE
        && modelParticipationRequired(claim)) {
      outcome =
          new DecisionTriage.Outcome(
              DecisionResult.MANUAL_REQUIRED, DecisionTier.MANUAL, REASON_MODEL_ABSENT_AUTO_STAGE);
    }

    // v1.4：AI 结构化认知驱动非资金流程状态。放在能力缺失兜底之后，保证「无法判定」优先于 AI 建议；
    // 且路由只做安全方向的单向收紧（AUTO_APPROVE → 补件/复核），绝不产生拒赔或改动金额。
    outcome = AiDiscrepancyRouting.apply(outputs.get("aiDiscrepancies"), outcome);

    // AI 溯源回填：调用方漏传 model/prompt 版本时，用 AI 节点自报的真实上游模型与提示词契约版本兜底
    // （显式传入优先，见 DecisionExecution#backfillAiVersions）——避免"回放与复算必需"的字段静默为空。
    execution.backfillAiVersions(
        aiVersion(outputs, "aiModel"), aiVersion(outputs, "aiPromptVersion"));
    execution.complete(outcome.result(), outcome.tier(), confidence, fallback, confidenceSource);
    // 分诊原因码随结论落库（RISK_HIT / AMOUNT_OVER_LIMIT / AI_CONFIDENCE_LOW 等）：
    // 读侧（快捷赔付风险闸、核赔工作台、处置归因）要能从库内证明"为什么转人工"，而非翻决策响应日志。
    execution.markTriageReason(outcome.reason());
    // G2-1：规则节点真实命中明细 → 聚合发布领域事件 → ClaimRuleHitRecorder 在 AFTER_COMMIT 落
    // t_claim_rule_hit。空命中不发事件；非 RuleHit 的脏数据忽略，避免一次异常输出打断整条决策链。
    Object rawRuleHits = outputs.get("ruleHits");
    if (rawRuleHits instanceof List<?> raw && !raw.isEmpty()) {
      Instant hitAt = Instant.now();
      List<ClaimRulesEvaluatedEvent.RuleHit> ruleHits = new ArrayList<>();
      for (Object item : raw) {
        if (item instanceof RuleEnginePort.RuleHit hit) {
          ruleHits.add(
              new ClaimRulesEvaluatedEvent.RuleHit(
                  hit.code(),
                  hit.version(),
                  hit.category(),
                  hit.priority(),
                  hit.inputSnapshot(),
                  hit.conclusion(),
                  hitAt));
        }
      }
      execution.recordRuleHits(ruleHits);
    }
    saveExecution(execution, submittedExecution != null);
    decisionMetricsPort.recordDecision(
        new DecisionMetricsPort.DecisionMetric(
            outcome.result().name(),
            outcome.tier().name(),
            fallback,
            elapsedMillis(decisionBegin)));
    return toResult(execution);
  }

  // ===================== 内部 =====================

  /**
   * 本案是否处于「模型必须参与」的放量桶。
   *
   * <p>未注入阶段机（纯单测基座）返回 false：保证既有测试与旧行为逐位一致。阶段查询异常时返回 true —— 拿不到配置不得放宽，按更严的转人工处理（fail-closed）。
   */
  private boolean modelParticipationRequired(ClaimCase claim) {
    if (rolloutService == null) {
      return false;
    }
    try {
      return rolloutService.modelParticipationRequired(
          claim.getTenantId(), claim.getId(), claim.getSourceChannel());
    } catch (RuntimeException ex) {
      return true;
    }
  }

  /** 同步首落用 insert；异步恢复预落行用 update，防止同一 jobId 产生两条执行。 */
  private void saveExecution(DecisionExecution execution, boolean resumed) {
    if (resumed) {
      decisionExecutionApplicationService.update(execution);
    } else {
      decisionExecutionApplicationService.persist(execution);
    }
  }

  private void requireDecisionSegment(ClaimCase claim) {
    ClaimStatus status = claim.status();
    boolean allowed =
        status == ClaimStatus.PENDING_PRE_EXAM
            || status == ClaimStatus.AUTO_PRE_EXAMINING
            || status == ClaimStatus.PRE_EXAMINING;
    if (!allowed) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_STATUS_CONFLICT, claim.getId());
    }
  }

  private DecisionExecutionResult toResult(DecisionExecution execution) {
    return new DecisionExecutionResult(
        execution.getTraceId(),
        execution.getClaimId(),
        execution.getDecisionResult(),
        execution.getDecisionTier(),
        execution.getStatus(),
        execution.traces().size(),
        execution.getAiConfidence(),
        execution.getConfidenceSource(),
        execution.getTriageReason());
  }

  private static boolean asBoolean(Object v) {
    return Boolean.TRUE.equals(v);
  }

  /** 取 AI 节点自报的版本字段；缺失/空值统一返回空串，交由回填逻辑判空跳过（绝不臆造版本号）。 */
  private static String aiVersion(Map<String, Object> outputs, String key) {
    Object v = outputs.get(key);
    return v == null ? "" : String.valueOf(v).trim();
  }

  private static long elapsedMillis(long beginNanos) {
    return (System.nanoTime() - beginNanos) / 1_000_000;
  }

  private static BigDecimal asDecimal(Object v) {
    if (v instanceof BigDecimal d) {
      return d;
    }
    if (v instanceof Number n) {
      return new BigDecimal(n.toString());
    }
    if (v instanceof String s && !s.isBlank()) {
      try {
        return new BigDecimal(s.trim());
      } catch (NumberFormatException ignored) {
        return null;
      }
    }
    return null;
  }

  /** 节点输出 → JSON 文本（trace 完整保留输出；无第三方依赖，确定性输出便于回放比对）。 */
  private static String toJson(Map<String, Object> output) {
    if (output == null || output.isEmpty()) {
      return null;
    }
    StringBuilder sb = new StringBuilder("{");
    boolean first = true;
    for (Map.Entry<String, Object> e : output.entrySet()) {
      if (!first) {
        sb.append(',');
      }
      first = false;
      sb.append('"').append(escape(e.getKey())).append("\":");
      Object v = e.getValue();
      if (v == null) {
        sb.append("null");
      } else if (v instanceof Number || v instanceof Boolean) {
        sb.append(v);
      } else if (v instanceof java.util.Map || v instanceof java.util.Collection) {
        // 证据定位、理算分步等嵌套结构必须保持 JSON 类型；此前 String.valueOf 产出
        // "[{pageNo=1,...}]"，前端 JSON.parse 后得到字符串，bbox/六归因全部丢失。
        try {
          sb.append(TRACE_MAPPER.writeValueAsString(v));
        } catch (JsonProcessingException ex) {
          // 解释性字段序列化失败不能打断决策链；降级为字符串并保留原始内容。
          sb.append('"').append(escape(String.valueOf(v))).append('"');
        }
      } else {
        sb.append('"').append(escape(String.valueOf(v))).append('"');
      }
    }
    return sb.append('}').toString();
  }

  private static String escape(String s) {
    return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n");
  }

  private static boolean isBlank(String s) {
    return s == null || s.isBlank();
  }

  /** 流程配置读取的 fail-closed 回落：端口缺失 / 抛异常 / 返回 null 一律空集。 方向必须是「不跳过」——跳过是放宽，读失败时按原图跑才不会静默改结论档。 */
  private Set<String> safeSkippable(long tenantId) {
    if (flowConfigPort == null) {
      return Set.of();
    }
    try {
      Set<String> nodes = flowConfigPort.skippableNodes(tenantId);
      return nodes == null ? Set.of() : nodes;
    } catch (RuntimeException e) {
      return Set.of();
    }
  }
}
