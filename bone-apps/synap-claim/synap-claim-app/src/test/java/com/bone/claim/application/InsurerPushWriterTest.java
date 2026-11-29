package com.bone.claim.application;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.domain.model.event.DomainEventOutbox;
import com.bone.claim.domain.model.task.TaskType;
import com.bone.claim.domain.repository.DomainEventOutboxRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** 保司推送写入器单测：写入幂等 + payload 完整 + 状态查询。 */
@ExtendWith(MockitoExtension.class)
class InsurerPushWriterTest {

  @Mock DomainEventOutboxRepository repo;
  @Mock OutboxApplicationService outboxApplicationService;
  @Mock ClaimTaskApplicationService claimTaskApplicationService;
  @Mock TenantPort tenantPort;
  @InjectMocks InsurerPushWriter writer;

  @Test
  void appendOnFinish_writesOutboxWithFullPayload() {
    ObjectMapper om = new ObjectMapper();
    // 用真实 mapper 替换 @InjectMocks 注入的默认 mock（若有）
    InsurerPushWriter w = new InsurerPushWriter(repo, om);
    when(repo.findLatestByAggregateAndEventType(anyString(), anyLong(), anyString()))
        .thenReturn(null);
    when(repo.save(any())).thenReturn(1L);

    boolean created =
        w.appendOnFinish(
            0L,
            42L,
            "CL2026",
            "RP2026",
            "POL-1",
            "IP-1",
            "INS-CODE",
            "某保司",
            new BigDecimal("710.15"),
            "99");

    assertTrue(created);
    ArgumentCaptor<DomainEventOutbox> cap = ArgumentCaptor.forClass(DomainEventOutbox.class);
    verify(repo).save(cap.capture());
    DomainEventOutbox o = cap.getValue();
    assertEquals("ClaimCase", o.getAggregate());
    assertEquals(42L, o.getAggregateId());
    assertEquals("INSURER_PUSH", o.getEventType());
    assertEquals(DomainEventOutbox.STATUS_PENDING, o.getStatus());
    assertNotNull(o.getId());
    assertTrue(o.getPayload().contains("\"claimNo\":\"CL2026\""));
    assertTrue(o.getPayload().contains("\"insurerCode\":\"INS-CODE\""));
    assertTrue(o.getPayload().contains("710.15"));
  }

  @Test
  void appendOnFinish_isIdempotent_whenAlreadyRegistered() {
    InsurerPushWriter w = new InsurerPushWriter(repo, new ObjectMapper());
    DomainEventOutbox existing = DomainEventOutbox.of(0L, "ClaimCase", 42L, "INSURER_PUSH", "{}");
    when(repo.findLatestByAggregateAndEventType("ClaimCase", 42L, "INSURER_PUSH"))
        .thenReturn(existing);

    boolean created = w.appendOnFinish(0L, 42L, "CL", "RP", "P", "", "", "", BigDecimal.ONE, "1");

    assertFalse(created);
    verify(repo, never()).save(any());
  }

  @Test
  void findByClaim_returnsStatusView() {
    InsurerPushWriter w = new InsurerPushWriter(repo, new ObjectMapper());
    DomainEventOutbox o =
        DomainEventOutbox.of(0L, "ClaimCase", 42L, "INSURER_PUSH", "{\"claimNo\":\"CL9\"}");
    o.setId(7L);
    o.markSent();
    when(repo.findLatestByAggregateAndEventType("ClaimCase", 42L, "INSURER_PUSH")).thenReturn(o);

    InsurerPushWriter.PushStatus st = w.findByClaim(42L);

    assertNotNull(st);
    assertEquals(7L, st.outboxId());
    assertEquals("CL9", st.claimNo());
    assertEquals("SENT", st.status());
  }

  private DomainEventOutbox failedOutbox() {
    String payload = "{\"claimNo\":\"CL-FAIL\",\"insurerName\":\"某保司\",\"claimId\":42}";
    DomainEventOutbox o = DomainEventOutbox.of(0L, "ClaimCase", 42L, "INSURER_PUSH", payload);
    o.setId(7L);
    o.markFailed(1, null);
    return o;
  }

  @Test
  void listFailures_rendersTenantFailedRowsWithoutFabricatingReason() {
    when(tenantPort.currentTenantId()).thenReturn(0L);
    when(repo.findFailedByEventType(0L, "INSURER_PUSH", 100)).thenReturn(List.of(failedOutbox()));
    InsurerPushWriter w = new InsurerPushWriter(repo, new ObjectMapper(), null, null, tenantPort);

    List<InsurerPushWriter.PushFailure> failures = w.listFailures(100);

    assertEquals(1, failures.size());
    assertEquals("7", failures.get(0).outboxId());
    assertEquals("CL-FAIL", failures.get(0).claimNo());
    assertEquals("某保司", failures.get(0).insurerName());
    assertEquals("FAILED", failures.get(0).status());
    assertTrue(failures.get(0).lastError().contains("未落库"));
    assertEquals("", failures.get(0).returnedAt());
  }

  @Test
  void retry_resetsFailedOutboxAndDelegatesToExistingDispatcher() {
    DomainEventOutbox o = failedOutbox();
    when(repo.findById(7L)).thenReturn(o);
    when(outboxApplicationService.dispatchAndAck(0L, 7L)).thenReturn(true);
    InsurerPushWriter w =
        new InsurerPushWriter(
            repo,
            new ObjectMapper(),
            outboxApplicationService,
            claimTaskApplicationService,
            tenantPort);

    assertTrue(w.retry(7L, "operator-1"));

    assertEquals(DomainEventOutbox.STATUS_PENDING, o.getStatus());
    assertEquals(1, o.getRetryCount()); // 历史不清零
    assertTrue(o.getPayload().contains("lastManualRetryAt"));
    assertTrue(o.getPayload().contains("operator-1"));
    verify(outboxApplicationService).dispatchAndAck(0L, 7L);
  }

  @Test
  void returnToReview_opensInitialReviewTaskAndKeepsOutboxFailed() {
    DomainEventOutbox o = failedOutbox();
    when(repo.findById(7L)).thenReturn(o);
    InsurerPushWriter w =
        new InsurerPushWriter(
            repo,
            new ObjectMapper(),
            outboxApplicationService,
            claimTaskApplicationService,
            tenantPort);

    assertTrue(w.returnToReview(7L, "operator-2"));

    assertEquals(DomainEventOutbox.STATUS_FAILED, o.getStatus());
    assertTrue(o.getPayload().contains("returnedAt"));
    assertTrue(o.getPayload().contains("operator-2"));
    verify(claimTaskApplicationService).openForClaim(42L, TaskType.INITIAL_REVIEW);
    verify(outboxApplicationService, never()).dispatchAndAck(anyLong(), anyLong());
  }

  @Test
  void retry_ignoresSentOutbox() {
    DomainEventOutbox o = failedOutbox();
    o.markSent();
    when(repo.findById(7L)).thenReturn(o);
    InsurerPushWriter w =
        new InsurerPushWriter(
            repo,
            new ObjectMapper(),
            outboxApplicationService,
            claimTaskApplicationService,
            tenantPort);

    assertFalse(w.retry(7L, "operator-3"));
    verify(outboxApplicationService, never()).dispatchAndAck(anyLong(), anyLong());
  }
}
