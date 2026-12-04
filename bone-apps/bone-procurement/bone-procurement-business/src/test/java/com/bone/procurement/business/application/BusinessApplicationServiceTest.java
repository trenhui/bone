package com.bone.procurement.business.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bone.procurement.business.InMemoryBusinessRepository;
import com.bone.procurement.business.domain.gateway.BusinessIdentityPort;
import com.bone.procurement.business.domain.gateway.SourcingWindowPort;
import com.bone.procurement.business.domain.gateway.SourcingWindowPort.SourcingWindow;
import com.bone.procurement.business.domain.model.business.Award;
import com.bone.procurement.business.domain.model.business.Bid;
import com.bone.procurement.business.domain.model.business.Quotation;
import com.bone.procurement.business.domain.model.business.QuotationComparison;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class BusinessApplicationServiceTest {

  private static final Date NOW = Date.from(Instant.parse("2026-11-26T00:00:00Z"));

  @Test
  @DisplayName("匿名操作人不得授标")
  void anonymousAwardRejected() {
    BusinessApplicationService service =
        new BusinessApplicationService(
            new InMemoryBusinessRepository(), () -> null, windows(minusDay()));

    assertThatThrownBy(() -> service.award(1L, "RFX-1", "SUP-1", "理由", NOW))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("登录态");
  }

  @Test
  @DisplayName("AI 建议身份与请求体冒名均不得授标")
  void aiAndImpersonationRejected() {
    BusinessApplicationService aiService =
        new BusinessApplicationService(
            new InMemoryBusinessRepository(),
            () -> new BusinessIdentityPort.Actor(1L, "AI_SUGGESTION"),
            windows(minusDay()));

    assertThatThrownBy(() -> aiService.award(1L, "RFX-1", "SUP-1", "理由", NOW))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("AI");

    BusinessApplicationService service =
        new BusinessApplicationService(
            new InMemoryBusinessRepository(),
            () -> new BusinessIdentityPort.Actor(1L, "alice"),
            windows(minusDay()));
    assertThatThrownBy(() -> service.award(2L, "RFX-1", "SUP-1", "理由", NOW))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("跨租户");
  }

  @Test
  @DisplayName("具名人工授标成功并只按登录态租户读回")
  void namedAwardSucceedsAndIsTenantScoped() {
    InMemoryBusinessRepository repo = new InMemoryBusinessRepository();
    BusinessApplicationService service =
        new BusinessApplicationService(
            repo, () -> new BusinessIdentityPort.Actor(1L, "alice"), windows(minusDay()));

    Award award = service.award(1L, "RFX-1", "SUP-1", "综合最优", NOW);

    assertThat(award.confirmedBy()).isEqualTo("alice");
    assertThat(service.findAward(1L, "RFX-1")).contains(award);
    assertThat(service.findAward(1L, "RFX-OTHER")).isEmpty();
  }

  @Test
  @DisplayName("两阶段评标：技术未通过/未评审不进入商务排序，仅通过者可授标")
  void twoStageEvaluationGatesComparisonAndAward() {
    InMemoryBusinessRepository repo = new InMemoryBusinessRepository();
    BusinessApplicationService service =
        new BusinessApplicationService(
            repo, () -> new BusinessIdentityPort.Actor(1L, "alice"), windows(plusDay()));
    Date later = Date.from(Instant.parse("2026-11-28T00:00:00Z"));

    recordQuotation(service, "Q-1", "SUP-1", "100");
    recordQuotation(service, "Q-2", "SUP-2", "90");
    recordQuotation(service, "Q-3", "SUP-3", "50");

    // 技术阶段未启动：纯价格比价，三者均可比。
    assertThat(service.compareQuotations(1L, "RFX-1", "CNY", later))
        .allMatch(QuotationComparison::comparable);

    service.recordTechnicalEvaluation(1L, "Q-1", "PASSED", new BigDecimal("85"), later);
    service.recordTechnicalEvaluation(1L, "Q-2", "FAILED", new BigDecimal("40"), later);

    List<QuotationComparison> compared = service.compareQuotations(1L, "RFX-1", "CNY", later);
    assertThat(compared)
        .extracting(QuotationComparison::quoteId)
        .containsExactly("Q-1", "Q-2", "Q-3");
    assertThat(compared.get(0).comparable()).isTrue();
    assertThat(compared.get(1).reasonCode()).isEqualTo("TECHNICAL_FAILED");
    assertThat(compared.get(2).reasonCode()).isEqualTo("TECHNICAL_PENDING");

    assertThatThrownBy(() -> service.award(1L, "RFX-1", "SUP-2", "低价", later))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("技术评审通过");
    assertThatThrownBy(() -> service.award(1L, "RFX-1", "SUP-3", "低价", later))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("技术评审通过");
    assertThat(service.award(1L, "RFX-1", "SUP-1", "技术与商务综合最优", later).supplierId())
        .isEqualTo("SUP-1");
  }

  @Test
  @DisplayName("开标前禁止技术评审，防止密封期泄露倾向性结论")
  void technicalEvaluationBeforeOpeningRejected() {
    BusinessApplicationService service =
        new BusinessApplicationService(
            new InMemoryBusinessRepository(),
            () -> new BusinessIdentityPort.Actor(1L, "alice"),
            windows(plusDay()));
    recordQuotation(service, "Q-1", "SUP-1", "100");

    assertThatThrownBy(
            () -> service.recordTechnicalEvaluation(1L, "Q-1", "PASSED", BigDecimal.TEN, NOW))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("未到截止时间");
  }

  @Test
  @DisplayName("批量报价先全量校验：任一行失败整批不落库")
  void batchQuotationIsAllOrNothing() {
    InMemoryBusinessRepository repo = new InMemoryBusinessRepository();
    BusinessApplicationService service =
        new BusinessApplicationService(
            repo, () -> new BusinessIdentityPort.Actor(1L, "alice"), windows(plusDay()));
    Date validUntil = Date.from(Instant.parse("2026-12-31T00:00:00Z"));

    int accepted =
        service.recordQuotationsBatch(
            1L,
            List.of(
                input("Q-1", "SUP-1", "100", validUntil), input("Q-2", "SUP-2", "90", validUntil)),
            NOW);
    assertThat(accepted).isEqualTo(2);
    assertThat(repo.findQuotations(1L, "RFX-1")).hasSize(2);

    assertThatThrownBy(
            () ->
                service.recordQuotationsBatch(
                    1L,
                    List.of(
                        input("Q-3", "SUP-3", "80", validUntil),
                        input("Q-4", "SUP-3", "70", validUntil)),
                    NOW))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("供应商重复");
    assertThat(repo.findQuotations(1L, "RFX-1")).hasSize(2);

    assertThatThrownBy(
            () ->
                service.recordQuotationsBatch(
                    1L,
                    List.of(
                        input("Q-5", "SUP-5", "60", validUntil),
                        input("Q-6", "SUP-6", "50", minusDay())),
                    NOW))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("有效期");
    assertThat(repo.findQuotations(1L, "RFX-1")).hasSize(2);
  }

  @Test
  @DisplayName("开标后催评留痕待评数量，未开标禁止催评")
  void remindEvaluationRecordsPendingCountAfterOpening() {
    InMemoryBusinessRepository repo = new InMemoryBusinessRepository();
    Date validUntil = Date.from(Instant.parse("2026-12-31T00:00:00Z"));
    repo.saveQuotation(
        new Quotation(
            1L,
            "Q-1",
            "RFX-1",
            "SUP-1",
            new BigDecimal("100"),
            "CNY",
            validUntil,
            null,
            null,
            Quotation.TECHNICAL_PASSED,
            new BigDecimal("90")));
    repo.saveQuotation(
        new Quotation(
            1L,
            "Q-2",
            "RFX-1",
            "SUP-2",
            new BigDecimal("120"),
            "CNY",
            validUntil,
            null,
            null,
            Quotation.TECHNICAL_PENDING,
            null));

    BusinessApplicationService service =
        new BusinessApplicationService(
            repo, () -> new BusinessIdentityPort.Actor(1L, "alice"), windows(minusDay()));
    var reminder = service.remindEvaluation(1L, "RFX-1", NOW);

    assertThat(reminder.pendingCount()).isEqualTo(1);
    assertThat(reminder.remindedBy()).isEqualTo("alice");
    assertThat(service.listEvaluationReminders(1L, "RFX-1")).hasSize(1);

    BusinessApplicationService sealed =
        new BusinessApplicationService(
            repo, () -> new BusinessIdentityPort.Actor(1L, "alice"), windows(plusDay()));
    assertThatThrownBy(() -> sealed.remindEvaluation(1L, "RFX-1", NOW))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("未开标不得催评");
  }

  private static BusinessApplicationService.QuotationInput input(
      String quoteId, String supplierId, String amount, Date validUntil) {
    return new BusinessApplicationService.QuotationInput(
        quoteId, "RFX-1", supplierId, new BigDecimal(amount), "CNY", validUntil, null, null);
  }

  private static void recordQuotation(
      BusinessApplicationService service, String quoteId, String supplierId, String amount) {
    service.recordQuotation(
        1L,
        quoteId,
        "RFX-1",
        supplierId,
        new BigDecimal(amount),
        "CNY",
        Date.from(Instant.parse("2026-12-31T00:00:00Z")),
        null,
        null,
        NOW);
  }

  @Test
  @DisplayName("相同来源引用重复提交复用既有投标，不新增事实")
  void sourceRefSubmissionIsIdempotent() {
    InMemoryBusinessRepository repo = new InMemoryBusinessRepository();
    BusinessApplicationService service =
        new BusinessApplicationService(
            repo, () -> new BusinessIdentityPort.Actor(1L, "alice"), windows(plusDay()));

    Bid first = service.submitBid(1L, "BID-1", "RFX-1", "SUP-1", "SRC-SAME", NOW);
    Bid second = service.submitBid(1L, "BID-2", "RFX-1", "SUP-1", "SRC-SAME", NOW);

    assertThat(second.bidId()).isEqualTo(first.bidId());
    assertThat(repo.findBids(1L, "RFX-1")).hasSize(1);
  }

  @Test
  @DisplayName("服务层拒绝已提交投标以新来源引用复活或改写")
  void submittedBidCannotBeResubmittedWithNewSource() {
    BusinessApplicationService service =
        new BusinessApplicationService(
            new InMemoryBusinessRepository(),
            () -> new BusinessIdentityPort.Actor(1L, "alice"),
            windows(plusDay()));
    service.submitBid(1L, "BID-LOCK", "RFX-1", "SUP-1", "SRC-OLD", NOW);

    assertThatThrownBy(() -> service.submitBid(1L, "BID-LOCK", "RFX-1", "SUP-1", "SRC-NEW", NOW))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("终态");
  }

  @Test
  @DisplayName("关闭 CAPA 使用登录态操作人，不消费请求体身份")
  void closeCapaUsesLoginIdentity() {
    InMemoryBusinessRepository repo = new InMemoryBusinessRepository();
    BusinessApplicationService service =
        new BusinessApplicationService(
            repo, () -> new BusinessIdentityPort.Actor(1L, "alice"), windows(minusDay()));
    service.createCapa(1L, "CAPA-1", "SUP-1", "交付延误", "owner", plusDay());

    assertThatThrownBy(() -> service.closeCapa(1L, "CAPA-1", "", NOW))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("证据");
    assertThat(service.closeCapa(1L, "CAPA-1", "整改附件引用", NOW).closedBy()).isEqualTo("alice");
  }

  @Test
  @DisplayName("RFx 已截止后新投标被拒，且不落投标事实")
  void lateSubmissionRejectedByAuthoritativeWindow() {
    InMemoryBusinessRepository repo = new InMemoryBusinessRepository();
    BusinessApplicationService service =
        new BusinessApplicationService(
            repo, () -> new BusinessIdentityPort.Actor(1L, "alice"), windows(minusDay()));

    assertThatThrownBy(() -> service.submitBid(1L, "BID-LATE", "RFX-1", "SUP-1", "SRC-LATE", NOW))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("截止");
    assertThat(repo.findBids(1L, "RFX-1")).isEmpty();
  }

  @Test
  @DisplayName("RFx 未发布或不存在时投标 fail-closed")
  void missingOrDraftRfxRejected() {
    BusinessApplicationService draft =
        new BusinessApplicationService(
            new InMemoryBusinessRepository(),
            () -> new BusinessIdentityPort.Actor(1L, "alice"),
            (tenantId, rfxNo) -> Optional.of(new SourcingWindow(rfxNo, "DRAFT", plusDay())));

    assertThatThrownBy(() -> draft.submitBid(1L, "BID-1", "RFX-1", "SUP-1", "SRC-1", NOW))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("未发布");

    BusinessApplicationService missing =
        new BusinessApplicationService(
            new InMemoryBusinessRepository(),
            () -> new BusinessIdentityPort.Actor(1L, "alice"),
            (tenantId, rfxNo) -> Optional.empty());
    assertThatThrownBy(() -> missing.submitBid(1L, "BID-1", "RFX-1", "SUP-1", "SRC-1", NOW))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("不存在");
  }

  @Test
  @DisplayName("开标前密封：比价被拒；开标后返回可比结果")
  void quotationsSealedUntilDeadline() {
    InMemoryBusinessRepository repo = new InMemoryBusinessRepository();
    Date due = plusDay();
    BusinessApplicationService bidding =
        new BusinessApplicationService(
            repo, () -> new BusinessIdentityPort.Actor(1L, "alice"), windows(due));
    bidding.recordQuotation(
        1L, "Q-1", "RFX-1", "SUP-1", new BigDecimal("100"), "CNY", plusDays(2), null, null, NOW);

    assertThatThrownBy(() -> bidding.compareQuotations(1L, "RFX-1", "CNY", NOW))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("密封");

    BusinessApplicationService opened =
        new BusinessApplicationService(
            repo,
            () -> new BusinessIdentityPort.Actor(1L, "alice"),
            (tenantId, rfxNo) -> Optional.of(new SourcingWindow(rfxNo, "PUBLISHED", minusDay())));
    assertThat(opened.compareQuotations(1L, "RFX-1", "CNY", NOW))
        .singleElement()
        .satisfies(c -> assertThat(c.comparable()).isTrue());
  }

  @Test
  @DisplayName("有效期不晚于当前时间的报价被拒")
  void expiredQuotationRejected() {
    BusinessApplicationService service =
        new BusinessApplicationService(
            new InMemoryBusinessRepository(),
            () -> new BusinessIdentityPort.Actor(1L, "alice"),
            windows(plusDay()));

    assertThatThrownBy(
            () ->
                service.recordQuotation(
                    1L,
                    "Q-1",
                    "RFX-1",
                    "SUP-1",
                    new BigDecimal("100"),
                    "CNY",
                    NOW,
                    null,
                    null,
                    NOW))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("有效期");
  }

  private static SourcingWindowPort windows(Date dueAt) {
    return (tenantId, rfxNo) -> Optional.of(new SourcingWindow(rfxNo, "PUBLISHED", dueAt));
  }

  private static Date plusDay() {
    return Date.from(NOW.toInstant().plusSeconds(86_400));
  }

  private static Date plusDays(int days) {
    return Date.from(NOW.toInstant().plusSeconds(86_400L * days));
  }

  private static Date minusDay() {
    return Date.from(NOW.toInstant().minusSeconds(86_400));
  }
}
