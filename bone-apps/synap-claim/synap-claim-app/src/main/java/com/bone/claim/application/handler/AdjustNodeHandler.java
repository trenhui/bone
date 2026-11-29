package com.bone.claim.application.handler;

import com.bone.claim.application.IndemnityApplicationService;
import com.bone.claim.application.port.out.ClaimContextPort;
import com.bone.claim.application.port.out.DecisionNodeHandler;
import com.bone.claim.application.port.out.RuleEnginePort;
import com.bone.claim.domain.model.decision.DecisionGraph;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * 决策节点 {@code Adjust}（RULE 类）：理算金额。
 *
 * <p>金额只经 {@link RuleEnginePort#calculatePayout}（确定性），AI 永不参与数值判定（§4.1 资金安全）。
 * 理算因子（免赔/封顶/责任比例）由端口适配层承载，一期桩回显申请金额，二期接责任配置。
 */
@Component
public class AdjustNodeHandler implements DecisionNodeHandler {

  private final ClaimContextPort claimContextPort;
  private final RuleEnginePort ruleEnginePort;
  private final IndemnityApplicationService indemnityApplicationService;

  /** 测试用：没有理算读服务时只输出金额信号，不编造分步明细。 */
  public AdjustNodeHandler(ClaimContextPort claimContextPort, RuleEnginePort ruleEnginePort) {
    this(claimContextPort, ruleEnginePort, null);
  }

  @Autowired
  public AdjustNodeHandler(
      ClaimContextPort claimContextPort,
      RuleEnginePort ruleEnginePort,
      IndemnityApplicationService indemnityApplicationService) {
    this.claimContextPort = claimContextPort;
    this.ruleEnginePort = ruleEnginePort;
    this.indemnityApplicationService = indemnityApplicationService;
  }

  @Override
  public String nodeName() {
    return DecisionGraph.ADJUST;
  }

  @Override
  public DecisionNodeOutcome execute(DecisionNodeContext context) {
    ClaimContextPort.ClaimContextView v = claimContextPort.getContext(context.claimId());
    java.math.BigDecimal amount = ruleEnginePort.calculatePayout(v);
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("amount", amount);
    Map<String, Object> breakdown = breakdownOf(context.claimId());
    if (breakdown != null) {
      out.put("adjustmentBreakdown", breakdown);
    }
    return DecisionNodeOutcome.success(out, null, "payout=" + amount, "OK");
  }

  /**
   * 把已落库的理算分步（免赔 / 比例 / 封顶后金额）写入 trace output JSON。
   *
   * <p>trace 表 append-only，这里只扩 JSON 键、不加列；没有理算结果时返回 null，不编造分步。
   * 读取失败也不能打断决策链——分步属于"解释增强"，金额仍由确定性端口给出。
   */
  private Map<String, Object> breakdownOf(long claimId) {
    if (indemnityApplicationService == null) {
      return null;
    }
    try {
      IndemnityApplicationService.AdjustmentResult latest =
          indemnityApplicationService.latest(claimId);
      if (latest == null) {
        return null;
      }
      Map<String, Object> breakdown = new LinkedHashMap<>();
      breakdown.put("totalAmount", latest.totalAmount());
      breakdown.put("deductibleApplied", latest.deductibleApplied());
      breakdown.put("formulaHash", latest.formulaHash());
      List<Map<String, Object>> lines = new java.util.ArrayList<>();
      if (latest.lines() != null) {
        for (var line : latest.lines()) {
          Map<String, Object> row = new LinkedHashMap<>();
          row.put("liabilityUuid", line.getLiabilityUuid());
          row.put("lineType", line.getLineType());
          row.put("feeCalculate", line.getFeeCalculate());
          row.put("feeDeduct", line.getFeeDeduct());
          row.put("ratioPayout", line.getRatioPayout());
          row.put("feeOccupied", line.getFeeOccupied());
          row.put("feePayout", line.getFeePayout());
          row.put("feeRemain", line.getFeeRemain());
          row.put("zeroReason", line.getZeroReason());
          lines.add(row);
        }
      }
      breakdown.put("lines", lines);
      return breakdown;
    } catch (RuntimeException ex) {
      return null;
    }
  }
}
