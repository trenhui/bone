package com.bone.claim.adapter.web.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.claim.adapter.web.assembler.ClaimCaseAssembler;
import com.bone.claim.adapter.web.dto.request.SubmitClaimReq;
import com.bone.claim.adapter.web.security.ServerDerivedInsuredIdHash;
import com.bone.claim.application.AutoApprovalApplicationService;
import com.bone.claim.application.ClaimCaseApplicationService;
import com.bone.claim.application.ClaimCaseApplicationService.SubmitClaim;
import com.bone.claim.application.ClaimStakeholderQueryService;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.core.exception.BizException;
import com.bone.core.idempotency.IdempotencyService;
import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.slf4j.MDC;
import org.springframework.security.core.context.SecurityContextHolder;

class ClaimCaseInsuredHashControllerTest {

  private ClaimCaseApplicationService claimCaseApplicationService;
  private ClaimCaseAssembler claimCaseAssembler;
  private IdempotencyService idempotencyService;
  private ServerDerivedInsuredIdHash resolver;
  private ClaimCaseController controller;
  private HttpServletRequest httpRequest;

  @BeforeEach
  void setUp() {
    SecurityContextHolder.clearContext();
    MDC.clear();
    MDC.put("userId", "user-1");

    claimCaseApplicationService = mock(ClaimCaseApplicationService.class);
    claimCaseAssembler = mock(ClaimCaseAssembler.class);
    idempotencyService = mock(IdempotencyService.class);
    resolver = new ServerDerivedInsuredIdHash();
    resolver.setEnabled(true);
    resolver.setBindings(Map.of("user-1", "trusted-hash"));
    httpRequest = mock(HttpServletRequest.class);
    when(httpRequest.getMethod()).thenReturn("POST");
    when(httpRequest.getRequestURI()).thenReturn("/api/v1/claims");
    when(idempotencyService.replay(anyString(), any(), anyString(), anyString(), any()))
        .thenReturn(Optional.empty());
    when(claimCaseApplicationService.submit(any()))
        .thenReturn(new ClaimCaseApplicationService.SubmittedClaim(1L, "CL2026", "RP2026"));
    when(claimCaseAssembler.toSubmitClaim(any()))
        .thenAnswer(
            invocation -> {
              SubmitClaimReq req = invocation.getArgument(0);
              return commandWith(req.insuredIdHash());
            });

    controller =
        new ClaimCaseController(
            claimCaseApplicationService,
            mock(AutoApprovalApplicationService.class),
            claimCaseAssembler,
            idempotencyService,
            new ClaimIdempotencyProperties(),
            resolver,
            mock(ClaimStakeholderQueryService.class),
            mock(com.bone.claim.application.ClaimStakeholderProfileService.class));
  }

  @AfterEach
  void tearDown() {
    MDC.clear();
    SecurityContextHolder.clearContext();
  }

  @Test
  @DisplayName("服务端派生开启时，进入业务层和幂等快照的都被保人标识都是服务端权威值")
  void submitUsesServerDerivedHash() {
    controller.submit("idem-1", request(null), httpRequest);

    ArgumentCaptor<SubmitClaim> captor = ArgumentCaptor.forClass(SubmitClaim.class);
    verify(claimCaseApplicationService).submit(captor.capture());
    assertThat(captor.getValue().insuredIdHash()).isEqualTo("trusted-hash");
  }

  @Test
  @DisplayName("客户端传冲突被保人标识时，报案在入口被拒绝且不进入业务层")
  void submitRejectsClientOverride() {
    assertThatThrownBy(() -> controller.submit("idem-2", request("someone-else"), httpRequest))
        .isInstanceOf(BizException.class)
        .extracting(e -> ((BizException) e).getErrorCode())
        .isEqualTo(ClaimErrorCodes.SC_CLAIM_INSURED_HASH_CLIENT_CONFLICT);

    verify(claimCaseApplicationService, never()).submit(any());
  }

  @Test
  @DisplayName("启用派生后客户端可不传被保人标识，业务层收到的仍是服务端权威值")
  void submitWithoutClientHashUsesBinding() {
    clearInvocations(claimCaseApplicationService);
    controller.submit("idem-4", request(null), httpRequest);

    ArgumentCaptor<SubmitClaim> captor = ArgumentCaptor.forClass(SubmitClaim.class);
    verify(claimCaseApplicationService).submit(captor.capture());
    assertThat(captor.getValue().insuredIdHash()).isEqualTo("trusted-hash");
  }

  @Test
  @DisplayName("启用派生后未登记登录主体 fail-closed，报案不进入业务层")
  void submitRejectsUnboundSubject() {
    resolver.setBindings(Map.of());

    assertThatThrownBy(() -> controller.submit("idem-5", request(null), httpRequest))
        .isInstanceOf(BizException.class)
        .extracting(e -> ((BizException) e).getErrorCode())
        .isEqualTo(ClaimErrorCodes.SC_CLAIM_INSURED_BINDING_MISSING);

    verify(claimCaseApplicationService, never()).submit(any());
  }

  private static SubmitClaimReq request(String insuredIdHash) {
    return new SubmitClaimReq(
        "POLICY-1",
        null,
        7L,
        insuredIdHash,
        null,
        "OUTPATIENT",
        null,
        null,
        null,
        null,
        null,
        Instant.parse("2026-03-12T10:00:00Z"),
        null,
        null,
        List.of(
            new SubmitClaimReq.ClaimItemReq(
                "诊查费", null, null, null, null, BigDecimal.ONE, null, null)));
  }

  private static SubmitClaim commandWith(String insuredIdHash) {
    return new SubmitClaim(
        null,
        "POLICY-1",
        null,
        7L,
        insuredIdHash,
        "OUTPATIENT",
        null,
        null,
        null,
        null,
        null,
        Instant.parse("2026-03-12T10:00:00Z"),
        null,
        null,
        null,
        List.of());
  }
}
