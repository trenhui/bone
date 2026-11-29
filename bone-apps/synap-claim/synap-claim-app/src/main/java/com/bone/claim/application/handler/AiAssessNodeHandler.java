package com.bone.claim.application.handler;

import com.bone.claim.application.port.out.AiGatewayPort;
import com.bone.claim.application.port.out.AiGatewayPort.EvidenceLocator;
import com.bone.claim.application.port.out.AiGatewayPort.Fact;
import com.bone.claim.application.port.out.AiGatewayUnavailableException;
import com.bone.claim.application.port.out.ClaimContextPort;
import com.bone.claim.application.port.out.DecisionNodeHandler;
import com.bone.claim.application.port.out.KnowledgeRetrievalPort;
import com.bone.claim.application.port.out.NotificationPort;
import com.bone.claim.domain.model.decision.DecisionGraph;
import com.bone.claim.domain.model.decision.DecisionNodeStatus;
import com.bone.claim.domain.model.decision.KnowledgeBasis;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * 决策节点 {@code AiAssess}（LLM 类）：AI 评估 + 临床合理性（C6 GraphRAG E3）+ 风险预警（C9）。
 *
 * <p>网关不可用 → 抛 {@link AiGatewayUnavailableException}，由执行器降级纯规则路径（FALLBACK），置信度回退到 RuleCheck 的
 * ruleConfidence。 临床不合理或 AI 建议拒赔 → {@code rejectSuggested=true}。风险/拒赔结论经 {@link NotificationPort}
 * 发预警（C9）。AI 只产建议与置信度，"AI 不碰钱"。
 *
 * <p><b>三态能力语义（关键安全契约）</b>：知识检索能力只有两种"可用"结论——"确认为合理"与"确认不合理"； 能力不可用是第三种状态「无法判定」，
 * <b>它既不是合理，也不是拒赔理由</b>：
 *
 * <ul>
 *   <li>能力不可用 → {@code capabilityMissing=true} + {@code
 *       capabilityReason=KNOWLEDGE_UNAVAILABLE}，由决策图统一 fail-safe 落 {@code MANUAL_REQUIRED}（转人工队列）；
 *   <li>拒赔建议（{@code rejectSuggested}）<b>只来自有依据的不利结论</b>：AI 自身给出带理由的拒赔，或知识库真实核验判定临床不合理。
 * </ul>
 *
 * <p><b>为什么不能把"无法判定"映射为拒赔</b>：拒赔要触发《保险法》24 条 3 日书面通知、五要素通知书、48h 申诉通道、AI 参与告知与监管投诉计量；
 * 转人工只是进一个队列。用"拒赔"做兜底，等于让"没接线"变成对客户的不利决定——且该结论会随决策轨迹落库， 成为对客户不利的"事实认定"。因此 fail-safe
 * 的落点必须是人工，而不是预设不利结论。
 */
@Component
public class AiAssessNodeHandler implements DecisionNodeHandler {

  /** 能力不可用受控原因码（禁自由文本，随 trace 落库供审计区分"没查"与"查出了问题"）。 */
  static final String REASON_KNOWLEDGE_UNAVAILABLE = "KNOWLEDGE_UNAVAILABLE";

  /** 轨迹键：模型给出但无材料出处的定位条数（幻觉计量，运行期健康度按此聚合）。 */
  static final String KEY_UNVERIFIABLE_LOCATORS = "aiUnverifiableLocators";

  /**
   * 轨迹键：结构化证据定位（{@code evidenceRef + pageNo + lineNo}），供前端渲染"发票号 X → 影像第 N 页"。
   *
   * <p>trace 表 append-only：本键是 JSON 输出扩展，不加列、不回填历史行。
   */
  static final String KEY_EVIDENCE_LOCATORS = "evidenceLocators";

  private final ClaimContextPort claimContextPort;
  private final AiGatewayPort aiGatewayPort;
  private final KnowledgeRetrievalPort knowledgeRetrievalPort;
  private final NotificationPort notificationPort;

  public AiAssessNodeHandler(
      ClaimContextPort claimContextPort,
      AiGatewayPort aiGatewayPort,
      KnowledgeRetrievalPort knowledgeRetrievalPort,
      NotificationPort notificationPort) {
    this.claimContextPort = claimContextPort;
    this.aiGatewayPort = aiGatewayPort;
    this.knowledgeRetrievalPort = knowledgeRetrievalPort;
    this.notificationPort = notificationPort;
  }

  @Override
  public String nodeName() {
    return DecisionGraph.AI_ASSESS;
  }

  @Override
  public DecisionNodeOutcome execute(DecisionNodeContext context) {
    ClaimContextPort.ClaimContextView v = claimContextPort.getContext(context.claimId());
    KnowledgeRetrievalPort.KnowledgeResult k = knowledgeRetrievalPort.match(v);
    // 三态：available=false 即"无法判定"，clinicallyReasonable 的默认值不可被采信（既非合理也非不合理）
    boolean knowledgeAvailable = k.available();
    // 仅"能力可用且确认为不合理"才是不利结论的依据
    boolean clinicallyUnreasonable = knowledgeAvailable && !k.clinicallyReasonable();

    boolean rejectSuggested;
    BigDecimal confidence;
    AiGatewayPort.AiAssessment a = null;
    try {
      a = aiGatewayPort.assess(v);
      // 拒赔建议 = AI 自身有依据的拒赔建议 ∪ 知识库真实核验判定的临床不合理；
      // 能力不可用绝不并入本字段（否则"没接线"会被落成对客户的不利决定）
      rejectSuggested = a.rejectSuggested() || clinicallyUnreasonable;
      confidence = a.confidence();
    } catch (AiGatewayUnavailableException ex) {
      // 执行器据此节点类型为 LLM → 记 FALLBACK，confidence 回退 ruleConfidence
      rejectSuggested = clinicallyUnreasonable;
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("rejectSuggested", rejectSuggested);
      // 可解释性：显式标注 AI 能力不可用（降级纯规则），供核赔员/审计区分"AI 未评估"与"AI 评估为无风险"
      out.put("aiAvailable", false);
      // 降级原因码：只有"不可用"一个事实无法指导处置（配 provider / 改提示词 / 扩容 是三种不同动作），
      // 故把受控原因随轨迹落库。actionResult 仍保持 "LLM_UNAVAILABLE"（既有读侧契约不变）。
      out.put("aiUnavailableReason", ex.reason().name());
      // v1.2：降级路径也输出同一套认知层键（空值），保证决策轨迹 schema 稳定，读侧不必判空分支
      putCognitiveEmpty(out);
      putCapability(out, knowledgeAvailable, k.basis());
      // 降级 = 模型没跑，不存在"编造定位"，此处恒空。键必须出现：读侧按 schema 稳定取数。
      out.put(KEY_EVIDENCE_LOCATORS, List.of());
      // 降级 = 模型没跑，不存在"编造定位"，此处恒 0。但键必须出现：读侧按 schema 稳定取数，
      // 用"键缺失"表达 0 会让「老数据没这字段」与「模型零编造」混为一谈。
      out.put(KEY_UNVERIFIABLE_LOCATORS, 0);
      if (rejectSuggested) {
        notificationPort.alert("WARN", "AI_RISK", v, out);
      }
      return new DecisionNodeOutcome(
          DecisionNodeStatus.FALLBACK, out, null, "LLM_UNAVAILABLE", "LLM_UNAVAILABLE");
    }

    Map<String, Object> out = new LinkedHashMap<>();
    out.put("rejectSuggested", rejectSuggested);
    // 结构化拒赔原因码随轨迹落库（可解释性 / 审计 / 申诉）：不利决定须可解释，自由文本理由已在前置层禁用
    out.put("rejectReasons", a == null ? List.of() : a.rejectReasons());
    // 溯源：AI 真实参与时自报上游模型 + 提示词契约版本，供决策复算 / 算法备案 / 投诉举证
    out.put("aiModel", a == null ? "" : a.modelVersion());
    out.put("aiPromptVersion", a == null ? "" : a.promptVersion());
    // 可解释性：AI 与临床知识能力是否真实参与（false=降级/未集成，核赔员须据此提高人工审查力度）
    out.put("aiAvailable", true);
    // v1.2 AI 原生：结构化认知随节点输出进入 claim_decision_trace —— 核赔员可解释材料 +
    // 独立盲标与评测集的候选样本源。只做留痕与展示，不参与金额、不改变 rejectSuggested 与分诊
    // Fact record 自带 pageNo/lineNo，序列化后 aiFacts 即含页码/行号，不另造平行结构。
    out.put("aiFacts", a == null ? List.of() : a.facts());
    // P0-B：结构化定位列表。无坐标时为空——不编造默认页，幻觉计量仍只看 unverifiableLocators。
    out.put(KEY_EVIDENCE_LOCATORS, locatorsOf(a == null ? List.of() : a.facts()));
    out.put("aiEvidenceRefs", a == null ? List.of() : a.evidenceRefs());
    out.put("aiClauseRefs", a == null ? List.of() : a.clauseRefs());
    out.put("aiDiscrepancies", a == null ? List.of() : a.discrepancies());
    putCapability(out, knowledgeAvailable, k.basis());
    // 幻觉计量：模型给出但在我送进去的材料里找不到出处的定位条数（适配器已丢弃那些条目）。
    // 丢弃保证展示面干净，计数保证「模型什么都没抽到」与「抽了一堆全不可核」在报表上可区分——
    // 后者是提示词/材料格式错配的典型信号，只看展示面永远发现不了。
    out.put(KEY_UNVERIFIABLE_LOCATORS, a == null ? 0 : a.unverifiableLocators());
    if (rejectSuggested) {
      notificationPort.alert("WARN", "AI_RISK", v, out);
    }
    return DecisionNodeOutcome.success(out, confidence, "ai assess", "OK");
  }

  /** 降级路径的认知层空值：保持与成功路径相同的键集合，读侧不做 null 分支。 */
  private static void putCognitiveEmpty(Map<String, Object> out) {
    out.put("aiFacts", List.of());
    out.put("aiEvidenceRefs", List.of());
    out.put("aiClauseRefs", List.of());
    out.put("aiDiscrepancies", List.of());
  }

  /**
   * 从 AI 事实投影证据定位：只有材料侧真实带页码才产出 locator，行号可缺省。
   *
   * <p>"无坐标"不是异常，而是如实输出空列表；绝不把 text@offset 之类文本定位伪装成影像页。
   */
  static List<EvidenceLocator> locatorsOf(List<Fact> facts) {
    List<EvidenceLocator> locators = new ArrayList<>();
    for (Fact fact : facts) {
      if (fact.pageNo() != null) {
        locators.add(
            new EvidenceLocator(fact.evidenceRef(), fact.pageNo(), fact.lineNo(), fact.bbox()));
      }
    }
    return List.copyOf(locators);
  }

  /**
   * 能力可用性出站字段：{@code capabilityMissing=true} 表示"本节点无法判定"（不是否决），由决策图统一转人工。
   *
   * <p>与 {@code rejectSuggested} 严格分离：前者进人工队列，后者才是不利决定。历史上二者被合并（{@code rejectSuggested = ... ||
   * !knowledgeConfirmed}），导致"知识库未接入"被落成"系统建议拒赔"。
   *
   * <p><b>为什么要一并落 {@code knowledgeBasis}</b>：{@code capabilityReason} 只有 {@code
   * KNOWLEDGE_UNAVAILABLE} 一个码，成因却有四种且处置动作互斥；适配器算出的基据若在上一步丢弃， 运维视角就只剩「知识不可用」，等于把可归因事实降级成不可归因。
   */
  private static void putCapability(
      Map<String, Object> out, boolean knowledgeAvailable, String knowledgeBasis) {
    out.put("knowledgeAvailable", knowledgeAvailable);
    out.put("capabilityMissing", !knowledgeAvailable);
    if (!knowledgeAvailable) {
      out.put("capabilityReason", REASON_KNOWLEDGE_UNAVAILABLE);
      // 二级归因：KNOWLEDGE_UNAVAILABLE 一个码盖住四种互斥成因（改解析 / 换材料 / 补目录 / 接能力），
      // 故把适配器算出的基据单独成字段落库。不拼进 capabilityReason：那是既有读侧契约与历史指标维度，
      // 改其取值会让新旧数据不可比。未知 / 缺失一律归一为受控码，不把自由文本带进审计面。
      out.put("knowledgeBasis", KnowledgeBasis.of(knowledgeBasis).code());
    }
  }
}
