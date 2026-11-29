package com.bone.claim.adapter.web.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.claim.application.FeatureTenantToggleService;
import com.bone.claim.application.InspectionDispositionService;
import com.bone.claim.application.TaskTransferService;
import com.bone.claim.application.TaskTransferService.TransferView;
import com.bone.claim.application.UserAgentService;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.core.exception.IdempotentException;
import com.bone.core.idempotency.IdempotencyService;
import com.bone.core.idempotency.IdempotencyStore;
import com.bone.core.model.ApiResponse;
import com.bone.core.tenant.context.TenantContext;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;

/** 任务转交 HTTP 契约：转出人只认认证主体 + 同幂等键不重复追加转交留痕。 */
class TaskTransferIdempotencyTest {

  private static final long TASK_ID = 1001L;
  private static final String OPERATOR = "reviewer-1";

  private TaskTransferService taskTransferService;
  private IdempotencyService idempotency;
  private InspectionHandoffController controller;
  private MockHttpServletRequest http;

  @BeforeEach
  void setUp() {
    TenantContext.setTenantId("1");
    MDC.put("userId", OPERATOR);
    taskTransferService = mock(TaskTransferService.class);
    idempotency = new IdempotencyService(new InMemoryStore());
    controller =
        new InspectionHandoffController(
            mock(InspectionDispositionService.class),
            mock(UserAgentService.class),
            taskTransferService,
            mock(FeatureTenantToggleService.class),
            mock(TenantPort.class),
            idempotency,
            new ClaimIdempotencyProperties());
    http = post("/api/v1/review/inspection-handoff/tasks/1001/transfer");
    when(taskTransferService.transfer(eq(TASK_ID), eq("u-8"), eq("夜班交接"), eq(OPERATOR)))
        .thenReturn(new TransferView("9001", "1001", "u-8"));
    when(taskTransferService.transfer(eq(TASK_ID), eq("u-9"), eq("夜班交接"), eq(OPERATOR)))
        .thenReturn(new TransferView("9002", "1001", "u-9"));
  }

  @AfterEach
  void tearDown() {
    TenantContext.clear();
    MDC.clear();
  }

  @Test
  @DisplayName("同键重放首次转交结果：响应丢失后重试不会追加第二条转交留痕")
  void sameKeyReplaysFirstTransfer() {
    InspectionHandoffController.TransferReq req =
        new InspectionHandoffController.TransferReq("u-8", "夜班交接");

    ApiResponse<TransferView> first = controller.transferTask("1001", "transfer-key-1", req, http);
    ApiResponse<TransferView> second = controller.transferTask("1001", "transfer-key-1", req, http);

    verify(taskTransferService, times(1)).transfer(TASK_ID, "u-8", "夜班交接", OPERATOR);
    assertThat(first.getData().transferId()).isEqualTo("9001");
    // 幂等快照反序列化后 data 是 Map（HTTP 层会按前端契约序列化成 JSON 对象），
    // 这里按 Map 断言，避免把框架泛型擦除误判为业务失败。
    Object replayedData = second.getData();
    @SuppressWarnings("unchecked")
    Map<String, Object> replayed = (Map<String, Object>) replayedData;
    assertThat(replayed.get("transferId")).isEqualTo("9001");
    assertThat(replayed.get("toAssigneeId")).isEqualTo("u-8");
  }

  @Test
  @DisplayName("不同键各自执行；同键换请求体被拒绝，不会拿旧结果冒充新转交")
  void differentKeyExecutesAndSameKeyDifferentBodyRejected() {
    InspectionHandoffController.TransferReq toU8 =
        new InspectionHandoffController.TransferReq("u-8", "夜班交接");
    InspectionHandoffController.TransferReq toU9 =
        new InspectionHandoffController.TransferReq("u-9", "夜班交接");

    controller.transferTask("1001", "transfer-a", toU8, http);
    controller.transferTask("1001", "transfer-b", toU9, http);
    assertThatThrownBy(() -> controller.transferTask("1001", "transfer-a", toU9, http))
        .isInstanceOf(IdempotentException.class);

    verify(taskTransferService, times(1)).transfer(TASK_ID, "u-8", "夜班交接", OPERATOR);
    verify(taskTransferService, times(1)).transfer(TASK_ID, "u-9", "夜班交接", OPERATOR);
  }

  @Test
  @DisplayName("不传幂等键保持旧客户端兼容；转出人仍取认证主体而非请求声明")
  void noKeyKeepsLegacyBehavior() {
    InspectionHandoffController.TransferReq req =
        new InspectionHandoffController.TransferReq("u-8", "夜班交接");

    controller.transferTask("1001", null, req, http);
    controller.transferTask("1001", null, req, http);

    verify(taskTransferService, times(2)).transfer(TASK_ID, "u-8", "夜班交接", OPERATOR);
    verify(taskTransferService, never()).transfer(eq(TASK_ID), eq("u-8"), eq("夜班交接"), eq("u-9"));
  }

  private static MockHttpServletRequest post(String uri) {
    MockHttpServletRequest request = new MockHttpServletRequest("POST", uri);
    request.setRequestURI(uri);
    return request;
  }

  /** 内存版幂等存储：验证编排语义，不替代生产 infrastructure 实现。 */
  private static final class InMemoryStore implements IdempotencyStore {

    private final Map<String, Snapshot> snapshots = new HashMap<>();

    @Override
    public Optional<Snapshot> find(String scopeKey) {
      return Optional.ofNullable(snapshots.get(scopeKey));
    }

    @Override
    public void put(String scopeKey, Snapshot snapshot, Duration ttl) {
      snapshots.put(scopeKey, snapshot);
    }
  }
}
