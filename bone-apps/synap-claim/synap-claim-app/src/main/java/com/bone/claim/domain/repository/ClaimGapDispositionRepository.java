package com.bone.claim.domain.repository;

import com.bone.claim.domain.model.gap.ClaimGapDisposition;
import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

/**
 * 审核缺口处置留痕仓储（{@code t_claim_gap_disposition}）。
 *
 * <p><b>只提供追加与读取，不提供更新/删除</b>：处置是审计事实，覆盖会让「先稍后、后处理」的轨迹消失。 当前状态由同一 {@code gap_key} 的最新一行表达，历史行保留可回放。
 *
 * <p><b>为什么按案件整体取回再在内存归并</b>：单案缺口的处置行数量是「缺口数 × 处置次数」， 实测量级在百行以内；一次取回避免「每个缺口一次查询」的
 * N+1，也避免为最新一条引入数据库方言分页。
 */
public interface ClaimGapDispositionRepository extends Repository<ClaimGapDisposition, Long> {

  /** 按租户 + 案件取全部处置留痕（时间升序，便于回放轨迹）。 */
  default List<ClaimGapDisposition> listByClaim(Long tenantId, long claimId) {
    Criteria<ClaimGapDisposition> criteria =
        Criteria.<ClaimGapDisposition>create()
            .eq(ClaimGapDisposition::getTenantId, tenantId)
            .eq(ClaimGapDisposition::getClaimId, claimId)
            .orderByAsc(ClaimGapDisposition::getCreatedAt);
    return findByCriteria(criteria);
  }

  /** 同一缺口的最新一条处置；没有则空。 */
  default Optional<ClaimGapDisposition> findLatest(Long tenantId, long claimId, String gapKey) {
    Criteria<ClaimGapDisposition> criteria =
        Criteria.<ClaimGapDisposition>create()
            .eq(ClaimGapDisposition::getTenantId, tenantId)
            .eq(ClaimGapDisposition::getClaimId, claimId)
            .eq(ClaimGapDisposition::getGapKey, gapKey);
    return findByCriteria(criteria).stream()
        .max(
            Comparator.comparing(ClaimGapDisposition::getCreatedAt)
                .thenComparing(ClaimGapDisposition::getId));
  }
}
