package com.bone.claim.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.domain.repository.ClaimCoverageRepository;
import com.bone.claim.domain.repository.ClaimInsurerRepository;
import com.bone.claim.domain.repository.ClaimPlanRepository;
import com.bone.claim.domain.repository.ClaimPolicyRepository;
import com.bone.core.domain.event.DomainEventPublisher;
import com.bone.core.exception.DomainException;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * 保单结构化筛选的应用层钉子。
 *
 * <p>列表 / count / 导出必须拿到同一个 filter 值对象；只要有一处漏传， 就会出现"页面筛了 3 条、总数还是 300、导出 300 条"的口径漂移。 同时钉住时区边界：前端传
 * Instant，后端不再用本地时间二次解释。
 */
class PolicyListFilterTest {

  private final ClaimPolicyRepository policies = mock(ClaimPolicyRepository.class);
  private final TenantPort tenantPort = mock(TenantPort.class);
  private final ClaimConfigApplicationService service =
      new ClaimConfigApplicationService(
          policies,
          mock(ClaimPlanRepository.class),
          mock(ClaimCoverageRepository.class),
          mock(ClaimInsurerRepository.class),
          tenantPort,
          mock(DomainEventPublisher.class));

  @Test
  @DisplayName("结构化筛选解析成 Instant 并原样传到仓储，列表与 count 共用同一 filter")
  void structuredFiltersReachRepository() {
    when(tenantPort.currentTenantId()).thenReturn(1L);
    when(policies.findPolicyPage(anyLong(), any(), anyInt(), anyInt())).thenReturn(List.of());
    when(policies.countPolicyPage(anyLong(), any())).thenReturn(0L);

    service.listPolicies(
        new ClaimConfigApplicationService.PolicyListQuery(
            "关键字",
            "ACTIVE",
            "P-2026-0001",
            "INS-0001",
            "保险公司",
            "投保公司",
            "2026-01-01T00:00:00Z",
            "2026-01-31T15:59:59.999Z",
            "2026-12-01T00:00:00Z",
            "2026-12-31T15:59:59.999Z"),
        1,
        10);

    ArgumentCaptor<ClaimPolicyRepository.PolicyListFilter> captor =
        ArgumentCaptor.forClass(ClaimPolicyRepository.PolicyListFilter.class);
    verify(policies).findPolicyPage(eq(1L), captor.capture(), eq(1), eq(10));
    verify(policies).countPolicyPage(eq(1L), eq(captor.getValue()));

    ClaimPolicyRepository.PolicyListFilter filter = captor.getValue();
    assertThat(filter.keyword()).isEqualTo("关键字");
    assertThat(filter.configStatus()).isEqualTo("ACTIVE");
    assertThat(filter.policyNo()).isEqualTo("P-2026-0001");
    assertThat(filter.insurerPolicyNo()).isEqualTo("INS-0001");
    assertThat(filter.insuranceName()).isEqualTo("保险公司");
    assertThat(filter.insureName()).isEqualTo("投保公司");
    assertThat(filter.effectiveStartFrom()).isEqualTo(Instant.parse("2026-01-01T00:00:00Z"));
    assertThat(filter.effectiveStartTo()).isEqualTo(Instant.parse("2026-01-31T15:59:59.999Z"));
    assertThat(filter.effectiveEndFrom()).isEqualTo(Instant.parse("2026-12-01T00:00:00Z"));
    assertThat(filter.effectiveEndTo()).isEqualTo(Instant.parse("2026-12-31T15:59:59.999Z"));
  }

  @Test
  @DisplayName("非法时间与倒置区间在应用层拒绝，不让脏条件打到数据库")
  void invalidTimeInputsAreRejected() {
    assertThatThrownBy(
            () ->
                service.listPolicies(
                    new ClaimConfigApplicationService.PolicyListQuery(
                        null, null, null, null, null, null, "2026-01-01", null, null, null),
                    1,
                    10))
        .isInstanceOf(DomainException.class)
        .hasMessageContaining("生效起下界")
        .hasMessageContaining("ISO-8601");

    assertThatThrownBy(
            () ->
                service.listPolicies(
                    new ClaimConfigApplicationService.PolicyListQuery(
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        "2026-02-01T00:00:00Z",
                        "2026-01-01T00:00:00Z",
                        null,
                        null),
                    1,
                    10))
        .isInstanceOf(DomainException.class)
        .hasMessageContaining("生效起下界不能晚于上界");
  }

  @Test
  @DisplayName("空/空白筛选不得在拼 Criteria 时 NPE（默认列表必须可用）")
  void blankFiltersMustNotThrow() {
    assertThatCode(
            () ->
                ClaimPolicyRepository.policyListCriteria(
                    1L, ClaimPolicyRepository.PolicyListFilter.basic(null, null)))
        .doesNotThrowAnyException();
    assertThatCode(
            () ->
                ClaimPolicyRepository.policyListCriteria(
                    1L,
                    new ClaimPolicyRepository.PolicyListFilter(
                        "  ", "  ", "  ", "  ", "  ", "  ", null, null, null, null)))
        .doesNotThrowAnyException();
  }

  @Test
  @DisplayName("只有 keyword/configStatus 时仍走兼容入口，老调用方不受影响")
  void basicQueryKeepsLegacySemantics() {
    ClaimConfigApplicationService.PolicyListQuery basic =
        ClaimConfigApplicationService.PolicyListQuery.basic("  关键字  ", "PAUSE");
    assertThat(basic.hasStructuredFilters()).isFalse();
    assertThat(basic.keyword()).isEqualTo("  关键字  ");
    assertThat(basic.configStatus()).isEqualTo("PAUSE");
  }
}
