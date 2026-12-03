package com.bone.claim.application;

import com.bone.claim.adapter.web.dto.request.GapDispositionReq;
import com.bone.claim.adapter.web.dto.response.GapDispositionResp;
import com.bone.claim.application.port.out.TenantPort;
import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.domain.model.claim.ClaimCase;
import com.bone.claim.domain.model.gap.ClaimGapDisposition;
import com.bone.claim.domain.repository.ClaimCaseRepository;
import com.bone.claim.domain.repository.ClaimGapDispositionRepository;
import com.bone.core.exception.DomainException;
import com.bone.core.util.DistributedIdGenerator;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 审核缺口处置（已处理 / 稍后）的读写服务。
 *
 * <p><b>为什么处置要落服务端</b>：本机 sessionStorage 换设备即丢，交接与质检无法回答「谁在何时把它标记为已处理」。
 * 落库后同一案件由不同审核员打开看到同一状态，且历史处置可回放。
 *
 * <p><b>为什么只读写作业状态</b>：处置结论不触发理算、核赔、支付、冻结或额度变化；它是作业事实，不是资金指令。
 *
 * <p><b>缺口标识的双重校验</b>：请求里的 {@code gapKey} 必须以路径 {@code claimId} 开头，服务端再按租户查案件， 两道一起挡住「把 A 案的缺口写到 B
 * 案」。
 */
@Service
@RequiredArgsConstructor
@com.bone.core.annotation.NoDomainEvent
public class ClaimGapDispositionService {

  private final ClaimGapDispositionRepository dispositionRepository;
  private final ClaimCaseRepository claimCaseRepository;
  private final TenantPort tenantPort;

  /** 按案件返回每个缺口的最新处置状态（无处置的缺口不出现，前端按 OPEN 处理）。 */
  @Transactional(readOnly = true)
  public List<GapDispositionResp> list(long claimId) {
    long tenantId = tenantPort.currentTenantId();
    requireClaim(claimId, tenantId);
    // 仓储按时间升序返回，后者覆盖前者即「最新一条」；同一毫秒并发时按 ID 兜底
    Map<String, ClaimGapDisposition> latest = new LinkedHashMap<>();
    for (ClaimGapDisposition row : dispositionRepository.listByClaim(tenantId, claimId)) {
      ClaimGapDisposition existing = latest.get(row.getGapKey());
      if (existing == null || isNewer(row, existing)) {
        latest.put(row.getGapKey(), row);
      }
    }
    return latest.values().stream().map(ClaimGapDispositionService::toResp).toList();
  }

  /**
   * 记录一次处置。
   *
   * @param handlerId 鉴权身份（Controller 从 token 取，不接受请求体自报）
   * @param handlerRole 当前责任岗位快照，可为空
   */
  @Transactional
  public GapDispositionResp record(
      long claimId, GapDispositionReq req, String handlerId, String handlerRole) {
    long tenantId = tenantPort.currentTenantId();
    requireClaim(claimId, tenantId);
    if (!req.gapKey().startsWith(claimId + ":")) {
      // 跨案写入按「不存在」处理，避免用 400/403 暴露另一案件是否存在
      throw ClaimErrors.of(
          ClaimErrorCodes.SC_CLAIM_GAP_NOT_FOUND, "缺口 " + req.gapKey() + " 不属于案件 " + claimId);
    }
    Optional<ClaimGapDisposition> latest =
        dispositionRepository.findLatest(tenantId, claimId, req.gapKey());
    if (req.expectedVersion() != null
        && latest.isPresent()
        && !latest.get().getId().equals(req.expectedVersion())) {
      throw ClaimErrors.of(ClaimErrorCodes.SC_CLAIM_GAP_VERSION_CONFLICT, "缺口处置已被他人更新，请刷新后重试");
    }
    // 幂等：同一人重复提交同一结论，不追加第二条留痕
    if (latest.isPresent() && latest.get().sameAs(req.disposition(), handlerId)) {
      return toResp(latest.get());
    }
    ClaimGapDisposition entity;
    try {
      entity =
          ClaimGapDisposition.record(
              DistributedIdGenerator.generateLongId(),
              tenantId,
              claimId,
              req.gapKey(),
              req.gapSource(),
              req.disposition(),
              handlerId,
              handlerRole,
              req.note(),
              new Date());
    } catch (DomainException ex) {
      throw ClaimErrors.of(ClaimErrorCodes.SC_CLAIM_GAP_DISPOSITION_INVALID, ex.getMessage());
    }
    dispositionRepository.insert(entity);
    return toResp(entity);
  }

  private void requireClaim(long claimId, long tenantId) {
    ClaimCase claim = claimCaseRepository.findById(claimId);
    if (claim == null || !Long.valueOf(tenantId).equals(claim.getTenantId())) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_NOT_FOUND, claimId);
    }
  }

  private static boolean isNewer(ClaimGapDisposition candidate, ClaimGapDisposition current) {
    int byTime = candidate.getCreatedAt().compareTo(current.getCreatedAt());
    return byTime > 0 || (byTime == 0 && candidate.getId() > current.getId());
  }

  private static GapDispositionResp toResp(ClaimGapDisposition row) {
    return new GapDispositionResp(
        row.getGapKey(),
        row.getGapSource(),
        row.getDisposition(),
        row.getHandlerId(),
        row.getHandlerRole(),
        row.getNote(),
        // 审计基类用 java.util.Date 记录创建时间，对外统一暴露 Instant（与其余响应 DTO 一致）
        row.getCreatedAt() == null ? null : row.getCreatedAt().toInstant(),
        String.valueOf(row.getId()));
  }
}
