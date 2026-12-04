package com.bone.procurement.business.application;

import com.bone.procurement.business.domain.gateway.BusinessIdentityPort;
import com.bone.procurement.business.domain.gateway.SourcingWindowPort;
import com.bone.procurement.business.domain.gateway.SourcingWindowPort.SourcingWindow;
import com.bone.procurement.business.domain.model.business.Award;
import com.bone.procurement.business.domain.model.business.Bid;
import com.bone.procurement.business.domain.model.business.Capa;
import com.bone.procurement.business.domain.model.business.EvaluationReminder;
import com.bone.procurement.business.domain.model.business.Quotation;
import com.bone.procurement.business.domain.model.business.QuotationComparison;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.stereotype.Service;

/** 只读查询与具名人工操作；身份只来自登录态端口，租户不一致一律 fail-closed。 */
@Service
public class BusinessApplicationService {

  private final BusinessRepository repository;
  private final BusinessIdentityPort identity;
  private final SourcingWindowPort sourcingWindow;

  public BusinessApplicationService(
      BusinessRepository repository,
      BusinessIdentityPort identity,
      SourcingWindowPort sourcingWindow) {
    this.repository = repository;
    this.identity = identity;
    this.sourcingWindow = sourcingWindow;
  }

  /**
   * 投标提交：截止时间只取寻源 RFx 的权威值，请求体不得自报。
   *
   * <p>来源引用幂等优先于时间窗判定——已受理的投标重放仍返回原事实，不会因截止后重试而丢失。
   */
  public Bid submitBid(
      Long requestedTenantId,
      String bidId,
      String rfxNo,
      String supplierId,
      String sourceRef,
      Date now) {
    Long tenantId = tenant(requestedTenantId);
    if (sourceRef != null && !sourceRef.isBlank()) {
      Optional<Bid> existing = repository.findBidBySourceRef(tenantId, sourceRef);
      if (existing.isPresent()) {
        return existing.get();
      }
    }
    SourcingWindow window = requireBiddingWindow(tenantId, rfxNo, now);
    Optional<Bid> existing = repository.findBidById(tenantId, bidId);
    if (existing.isPresent()) {
      Bid stored = existing.get();
      if (stored.status() != com.bone.procurement.business.domain.model.business.BidStatus.DRAFT) {
        throw new IllegalStateException("投标终态不可回写或从撤回态复活");
      }
      if (!stored.rfxNo().equals(rfxNo)
          || !stored.supplierId().equals(supplierId)
          || !stored.dueAt().equals(window.dueAt())
          || !java.util.Objects.equals(stored.sourceRef(), sourceRef)) {
        throw new IllegalArgumentException("投标业务键不可变");
      }
      return repository.saveBid(stored.submit(now));
    }
    Bid bid = Bid.draft(tenantId, bidId, rfxNo, supplierId, sourceRef, window.dueAt()).submit(now);
    return repository.saveBid(bid);
  }

  /** 报价录入：只在投标期内接收；有效期必须晚于当前时间，过期报价不进入比价。 */
  public Quotation recordQuotation(
      Long requestedTenantId,
      String quoteId,
      String rfxNo,
      String supplierId,
      BigDecimal amount,
      String currency,
      Date validUntil,
      BigDecimal aiScore,
      String aiRecommendation,
      Date now) {
    Long tenantId = tenant(requestedTenantId);
    requireBiddingWindow(tenantId, rfxNo, now);
    if (validUntil == null || !validUntil.after(now)) {
      throw new IllegalArgumentException("报价有效期必须晚于当前时间");
    }
    return repository.saveQuotation(
        new Quotation(
            tenantId,
            quoteId,
            rfxNo,
            supplierId,
            amount,
            currency,
            validUntil,
            aiScore,
            aiRecommendation,
            Quotation.TECHNICAL_PENDING,
            null));
  }

  /**
   * 批量报价导入：先全量校验再落库，避免「前几行成功、后几行失败」的脏导入。
   *
   * <p>校验项：行字段完整、同一 RFx 供应商不重复、RFx 仍在投标窗口、有效期晚于当前、金额大于 0。 任一行不通过则整批拒绝，且不写入任何一行。
   */
  public int recordQuotationsBatch(Long requestedTenantId, List<QuotationInput> inputs, Date now) {
    Long tenantId = tenant(requestedTenantId);
    if (inputs == null || inputs.isEmpty()) {
      throw new IllegalArgumentException("批量报价不能为空");
    }
    Map<String, SourcingWindow> windows = new HashMap<>();
    Set<String> supplierKeys = new HashSet<>();
    List<Quotation> quotes = new ArrayList<>();
    for (int i = 0; i < inputs.size(); i++) {
      QuotationInput in = inputs.get(i);
      int row = i + 1;
      if (isBlank(in.quoteId())
          || isBlank(in.rfxNo())
          || isBlank(in.supplierId())
          || isBlank(in.currency())) {
        throw new IllegalArgumentException("第 " + row + " 行缺少必填字段");
      }
      if (!supplierKeys.add(in.rfxNo() + ":" + in.supplierId())) {
        throw new IllegalArgumentException("第 " + row + " 行同一 RFx 供应商重复：" + in.supplierId());
      }
      SourcingWindow window = windows.computeIfAbsent(in.rfxNo(), k -> requireWindow(tenantId, k));
      if (!window.biddingOpen(now)) {
        throw new IllegalStateException("第 " + row + " 行 RFx 未发布或已截止：" + in.rfxNo());
      }
      if (in.validUntil() == null || !in.validUntil().after(now)) {
        throw new IllegalArgumentException("第 " + row + " 行报价有效期必须晚于当前时间");
      }
      if (in.amount() == null || in.amount().signum() <= 0) {
        throw new IllegalArgumentException("第 " + row + " 行报价金额必须大于 0");
      }
      quotes.add(
          new Quotation(
              tenantId,
              in.quoteId(),
              in.rfxNo(),
              in.supplierId(),
              in.amount(),
              in.currency(),
              in.validUntil(),
              in.aiScore(),
              in.aiRecommendation(),
              Quotation.TECHNICAL_PENDING,
              null));
    }
    quotes.forEach(repository::saveQuotation);
    return quotes.size();
  }

  private static boolean isBlank(String value) {
    return value == null || value.isBlank();
  }

  /** 批量报价输入行：租户由登录态决定，行内不得自带租户。 */
  public record QuotationInput(
      String quoteId,
      String rfxNo,
      String supplierId,
      BigDecimal amount,
      String currency,
      Date validUntil,
      BigDecimal aiScore,
      String aiRecommendation) {}

  /** 比价：开标前密封，任何主体都不得读取报价；开标后仅返回可比排序与不可比原因。 */
  public List<QuotationComparison> compareQuotations(
      Long requestedTenantId, String rfxNo, String budgetCurrency, Date now) {
    Long tenantId = tenant(requestedTenantId);
    SourcingWindow window = requireWindow(tenantId, rfxNo);
    if (!window.opened(now)) {
      throw new IllegalStateException("RFx 未到截止时间，密封报价不可见（未开标）");
    }
    return QuotationComparison.compare(
        repository.findQuotations(tenantId, rfxNo), budgetCurrency, now);
  }

  /**
   * 阶段一：技术评审。
   *
   * <p>只在开标后可用；只改评审结论/评分，不改报价金额、币种与有效期。评审人身份与时间由调用方上下文记录， 不接受请求体传入的「已通过」预置结论（新报价一律 PENDING）。
   */
  public Quotation recordTechnicalEvaluation(
      Long requestedTenantId, String quoteId, String status, BigDecimal score, Date now) {
    Long tenantId = tenant(requestedTenantId);
    Quotation quotation =
        repository
            .findQuotationById(tenantId, quoteId)
            .orElseThrow(() -> new IllegalArgumentException("报价不存在：" + quoteId));
    SourcingWindow window = requireWindow(tenantId, quotation.rfxNo());
    if (!window.opened(now)) {
      throw new IllegalStateException("RFx 未到截止时间，禁止技术评审：" + quotation.rfxNo());
    }
    return repository.saveQuotation(quotation.withTechnicalResult(status, score));
  }

  /** 授标：必须已开标，且由具名人工操作；AI 建议与匿名请求均不得终决。 */
  public Award award(
      Long requestedTenantId, String rfxNo, String supplierId, String reason, Date now) {
    Long tenantId = tenant(requestedTenantId);
    String operator = require().operator();
    if (operator == null || operator.isBlank()) {
      throw new IllegalArgumentException("人工授标需要登录态操作人，禁止匿名终决");
    }
    SourcingWindow window = requireWindow(tenantId, rfxNo);
    if (!window.opened(now)) {
      throw new IllegalStateException("RFx 未到截止时间，未开标不得授标");
    }
    // 两阶段评标：技术阶段一旦启动，只有技术通过的报价可授标，未评审不得授标。
    List<Quotation> quotations = repository.findQuotations(tenantId, rfxNo);
    boolean technicalStageActive =
        quotations.stream().anyMatch(q -> !Quotation.TECHNICAL_PENDING.equals(q.technicalStatus()));
    if (technicalStageActive) {
      boolean passed =
          quotations.stream()
              .anyMatch(
                  q ->
                      supplierId.equals(q.supplierId())
                          && Quotation.TECHNICAL_PASSED.equals(q.technicalStatus()));
      if (!passed) {
        throw new IllegalStateException("两阶段评标：仅技术评审通过的报价可授标：" + supplierId);
      }
    }
    return repository.saveAward(Award.decide(tenantId, rfxNo, supplierId, operator, reason, now));
  }

  /**
   * 催评：开标后对仍未完成技术评审的报价发起催办，并留痕催评人与待评数量。
   *
   * <p>催评只记录操作事实，不代替评审结论；未开标不得催评（避免泄露密封报价）。
   */
  public EvaluationReminder remindEvaluation(Long requestedTenantId, String rfxNo, Date now) {
    Long tenantId = tenant(requestedTenantId);
    String operator = require().operator();
    if (operator == null || operator.isBlank()) {
      throw new IllegalArgumentException("催评需要登录态操作人，禁止匿名催评");
    }
    SourcingWindow window = requireWindow(tenantId, rfxNo);
    if (!window.opened(now)) {
      throw new IllegalStateException("RFx 未到截止时间，未开标不得催评");
    }
    int pending =
        (int)
            repository.findQuotations(tenantId, rfxNo).stream()
                .filter(q -> Quotation.TECHNICAL_PENDING.equals(q.technicalStatus()))
                .count();
    return repository.saveEvaluationReminder(
        EvaluationReminder.record(
            tenantId, "REM-" + rfxNo + "-" + now.getTime(), rfxNo, pending, operator, now));
  }

  /** 催评历史：按 RFx 返回全部催评留痕，供审计与过程复盘。 */
  public List<EvaluationReminder> listEvaluationReminders(Long requestedTenantId, String rfxNo) {
    return repository.findEvaluationReminders(tenant(requestedTenantId), rfxNo);
  }

  private SourcingWindow requireBiddingWindow(Long tenantId, String rfxNo, Date now) {
    SourcingWindow window = requireWindow(tenantId, rfxNo);
    if (!window.biddingOpen(now)) {
      throw new IllegalStateException("RFx 未发布或已截止，禁止接收投标/报价：" + rfxNo);
    }
    return window;
  }

  private SourcingWindow requireWindow(Long tenantId, String rfxNo) {
    return sourcingWindow
        .find(tenantId, rfxNo)
        .orElseThrow(() -> new IllegalArgumentException("RFx 不存在或不属于当前租户：" + rfxNo));
  }

  public Optional<Award> findAward(Long requestedTenantId, String rfxNo) {
    return repository.findAward(tenant(requestedTenantId), rfxNo);
  }

  public Capa createCapa(
      Long requestedTenantId,
      String capaNo,
      String supplierId,
      String issue,
      String owner,
      Date dueAt) {
    return repository.saveCapa(
        Capa.open(tenant(requestedTenantId), capaNo, supplierId, issue, owner, dueAt));
  }

  public Capa markCapaOverdue(Long requestedTenantId, String capaNo, Date now) {
    Long tenantId = tenant(requestedTenantId);
    Capa capa =
        repository
            .findCapa(tenantId, capaNo)
            .orElseThrow(() -> new IllegalArgumentException("CAPA 不存在"));
    return repository.updateCapa(capa.markOverdue(now));
  }

  public Capa closeCapa(Long requestedTenantId, String capaNo, String evidence, Date now) {
    Long tenantId = tenant(requestedTenantId);
    Capa capa =
        repository
            .findCapa(tenantId, capaNo)
            .orElseThrow(() -> new IllegalArgumentException("CAPA 不存在"));
    String operator = require().operator();
    return repository.updateCapa(capa.close(operator, evidence, now));
  }

  private BusinessIdentityPort.Actor require() {
    BusinessIdentityPort.Actor actor = identity.current();
    if (actor == null || actor.tenantId() == null || actor.tenantId() <= 0) {
      throw new IllegalArgumentException("缺失登录态租户与操作人，fail-closed");
    }
    return actor;
  }

  private Long tenant(Long requestedTenantId) {
    Long tenantId = require().tenantId();
    if (requestedTenantId != null && !requestedTenantId.equals(tenantId)) {
      throw new IllegalArgumentException("请求租户与登录态不一致，禁止跨租户访问");
    }
    return tenantId;
  }
}
