package com.bone.claim.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.claim.adapter.web.dto.request.GapDispositionReq;
import com.bone.claim.adapter.web.dto.response.GapDispositionResp;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.gap.ClaimGapDisposition;
import com.bone.claim.domain.repository.ClaimCaseRepository;
import com.bone.claim.domain.repository.ClaimGapDispositionRepository;
import com.bone.core.exception.BizException;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

/**
 * 审核缺口处置服务测试。
 *
 * <p>钉五件事：
 *
 * <ol>
 *   <li><b>跨案写入按不存在处理</b>：gapKey 前缀与路径 claimId 不一致 → 404，不用 400/403 暴露他案存在性；
 *   <li><b>跨租户按不存在处理</b>：读与写都先按租户校验案件；
 *   <li><b>append-only</b>：每次处置走 insert，绝不 update 历史行；同一结论重复提交幂等不追加；
 *   <li><b>乐观锁</b>：客户端带来的 expectedVersion 与库中最新不一致 → 409，不静默覆盖；
 *   <li><b>只记作业状态</b>：写进去的是处置事实，返回值必须带 id（前端下次回传做版本）与时间。
 * </ol>
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ClaimGapDispositionServiceTest {

  private static final long TENANT = 10L;
  private static final long CLAIM_ID = 266400019001L;
  private static final long OTHER_CLAIM_ID = 266400019002L;
  private static final String GAP_KEY = CLAIM_ID + ":signal:missing-pipl";
  private static final Date T0 = new Date(1_764_000_000_000L);

  @Mock private ClaimGapDispositionRepository dispositionRepository;
  @Mock private ClaimCaseRepository claimCaseRepository;
  @Mock private TenantPort tenantPort;
  @Mock private ClaimCase claimCase;

  private ClaimGapDispositionService service;

  @BeforeEach
  void setUp() {
    service =
        new ClaimGapDispositionService(dispositionRepository, claimCaseRepository, tenantPort);
    lenient().when(tenantPort.currentTenantId()).thenReturn(TENANT);
    lenient().when(claimCaseRepository.findById(CLAIM_ID)).thenReturn(claimCase);
    lenient().when(claimCase.getTenantId()).thenReturn(TENANT);
  }

  @Test
  @DisplayName("列表：同一缺口多次处置只返回最新一条（先稍后、后处理 → 结论为 DONE）")
  void list_mergesLatestPerGap() {
    ClaimGapDisposition deferred = row(1L, GAP_KEY, "DEFERRED", "u-1", T0);
    ClaimGapDisposition done = row(2L, GAP_KEY, "DONE", "u-2", new Date(T0.getTime() + 60_000));
    when(dispositionRepository.listByClaim(TENANT, CLAIM_ID)).thenReturn(List.of(deferred, done));

    List<GapDispositionResp> rows = service.list(CLAIM_ID);

    assertThat(rows).hasSize(1);
    assertThat(rows.get(0).disposition()).isEqualTo("DONE");
    assertThat(rows.get(0).handlerId()).isEqualTo("u-2");
    assertThat(rows.get(0).version()).isEqualTo("2");
  }

  @Test
  @DisplayName("列表：同毫秒并发按记录 ID 兜底取更大者（时间列在毫秒精度会撞车）")
  void list_sameMillisecond_fallsBackToId() {
    ClaimGapDisposition first = row(7L, GAP_KEY, "DEFERRED", "u-1", T0);
    ClaimGapDisposition second = row(9L, GAP_KEY, "DONE", "u-1", T0);
    when(dispositionRepository.listByClaim(TENANT, CLAIM_ID)).thenReturn(List.of(first, second));

    assertThat(service.list(CLAIM_ID))
        .singleElement()
        .satisfies(
            r -> {
              assertThat(r.disposition()).isEqualTo("DONE");
              assertThat(r.version()).isEqualTo("9");
            });
  }

  @Test
  @DisplayName("列表：他租户案件按不存在处理（404 CLAIM_NOT_FOUND）")
  void list_otherTenant_isNotFound() {
    when(claimCase.getTenantId()).thenReturn(99L);

    assertThatThrownBy(() -> service.list(CLAIM_ID))
        .isInstanceOf(BizException.class)
        .satisfies(
            e ->
                assertThat(((BizException) e).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.CLAIM_NOT_FOUND));
    verify(dispositionRepository, never()).listByClaim(anyLong(), anyLong());
  }

  @Test
  @DisplayName("记录：缺口标识不属于路径案件 → 404，且不落库")
  void record_crossClaim_isNotFound() {
    GapDispositionReq req =
        new GapDispositionReq(OTHER_CLAIM_ID + ":signal:x", "x", "DONE", null, null);

    assertThatThrownBy(() -> service.record(CLAIM_ID, req, "u-1", null))
        .isInstanceOf(BizException.class)
        .satisfies(
            e ->
                assertThat(((BizException) e).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.SC_CLAIM_GAP_NOT_FOUND));
    verify(dispositionRepository, never()).insert(any(ClaimGapDisposition.class));
  }

  @Test
  @DisplayName("记录：首次处置走 insert，返回值带主键做版本、带时间做展示")
  void record_firstTime_insertsAndReturnsVersion() {
    GapDispositionReq req = new GapDispositionReq(GAP_KEY, "missing-pipl", "DONE", "已补授权", null);

    GapDispositionResp resp = service.record(CLAIM_ID, req, "u-8", "REVIEWER");

    ArgumentCaptor<ClaimGapDisposition> captor = ArgumentCaptor.forClass(ClaimGapDisposition.class);
    verify(dispositionRepository, never()).update(any(ClaimGapDisposition.class));
    verify(dispositionRepository).insert(captor.capture());
    ClaimGapDisposition saved = captor.getValue();
    assertThat(saved.getGapKey()).isEqualTo(GAP_KEY);
    assertThat(saved.getDisposition()).isEqualTo("DONE");
    assertThat(saved.getHandlerId()).isEqualTo("u-8");
    assertThat(saved.getHandlerRole()).isEqualTo("REVIEWER");
    assertThat(saved.getNote()).isEqualTo("已补授权");
    assertThat(saved.getId()).isNotNull();
    assertThat(saved.getCreatedAt()).isNotNull();

    assertThat(resp.version()).isEqualTo(String.valueOf(saved.getId()));
    assertThat(resp.handledAt()).isEqualTo(saved.getCreatedAt().toInstant());
  }

  @Test
  @DisplayName("记录：同一人重复提交同一结论幂等，不追加第二条留痕")
  void record_sameConclusion_isIdempotent() {
    ClaimGapDisposition existing = row(31L, GAP_KEY, "DONE", "u-8", T0);
    when(dispositionRepository.findLatest(TENANT, CLAIM_ID, GAP_KEY))
        .thenReturn(Optional.of(existing));
    GapDispositionReq req = new GapDispositionReq(GAP_KEY, "missing-pipl", "DONE", null, 31L);

    GapDispositionResp resp = service.record(CLAIM_ID, req, "u-8", null);

    assertThat(resp.version()).isEqualTo("31");
    verify(dispositionRepository, never()).insert(any(ClaimGapDisposition.class));
  }

  @Test
  @DisplayName("记录：客户端版本落后（他人已改）→ 409，不覆盖不重试")
  void record_staleVersion_mapsToConflict() {
    ClaimGapDisposition existing = row(41L, GAP_KEY, "DEFERRED", "u-9", T0);
    when(dispositionRepository.findLatest(TENANT, CLAIM_ID, GAP_KEY))
        .thenReturn(Optional.of(existing));
    GapDispositionReq req = new GapDispositionReq(GAP_KEY, "missing-pipl", "DONE", null, 40L);

    assertThatThrownBy(() -> service.record(CLAIM_ID, req, "u-8", null))
        .isInstanceOf(BizException.class)
        .satisfies(
            e ->
                assertThat(((BizException) e).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.SC_CLAIM_GAP_VERSION_CONFLICT));
    verify(dispositionRepository, never()).insert(any(ClaimGapDisposition.class));
  }

  @Test
  @DisplayName("记录：非法处置结论 → 400（值域由领域对象守，不接受任意字符串）")
  void record_invalidDisposition_mapsToInvalid() {
    GapDispositionReq req = new GapDispositionReq(GAP_KEY, "missing-pipl", "IGNORED", null, null);

    assertThatThrownBy(() -> service.record(CLAIM_ID, req, "u-8", null))
        .isInstanceOf(BizException.class)
        .satisfies(
            e ->
                assertThat(((BizException) e).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.SC_CLAIM_GAP_DISPOSITION_INVALID));
    verify(dispositionRepository, never()).insert(any(ClaimGapDisposition.class));
  }

  @Test
  @DisplayName("记录：处置人为空 → 400（不接受无处置人的留痕）")
  void record_blankHandler_mapsToInvalid() {
    GapDispositionReq req = new GapDispositionReq(GAP_KEY, "missing-pipl", "DONE", null, null);

    assertThatThrownBy(() -> service.record(CLAIM_ID, req, "  ", null))
        .isInstanceOf(BizException.class)
        .satisfies(
            e ->
                assertThat(((BizException) e).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.SC_CLAIM_GAP_DISPOSITION_INVALID));
  }

  @Test
  @DisplayName("记录：他租户案件按不存在处理，不落库")
  void record_otherTenant_isNotFound() {
    when(claimCase.getTenantId()).thenReturn(99L);
    GapDispositionReq req = new GapDispositionReq(GAP_KEY, "missing-pipl", "DONE", null, null);

    assertThatThrownBy(() -> service.record(CLAIM_ID, req, "u-8", null))
        .isInstanceOf(BizException.class)
        .satisfies(
            e ->
                assertThat(((BizException) e).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.CLAIM_NOT_FOUND));
    verify(dispositionRepository, never()).insert(any(ClaimGapDisposition.class));
  }

  private static ClaimGapDisposition row(
      Long id, String gapKey, String disposition, String handlerId, Date createdAt) {
    return ClaimGapDisposition.record(
        id,
        TENANT,
        CLAIM_ID,
        gapKey,
        "missing-pipl",
        disposition,
        handlerId,
        "REVIEWER",
        null,
        createdAt);
  }
}
