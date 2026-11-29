package com.bone.claim.domain.repository;

import com.bone.claim.domain.model.event.DomainEventOutbox;
import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.domain.annotation.Param;
import com.bone.metadata.sdk.domain.annotation.TenantScope;
import com.bone.metadata.sdk.domain.annotation.TenantScopeMode;
import com.bone.metadata.sdk.query.criteria.Criteria;
import java.sql.Timestamp;
import java.util.List;

/**
 * 领域事件发件箱仓储（ADR-008）。
 *
 * <p>扫描入口 {@link #findPendingOutboxAllTenants} 是全租户方法（{@code @TenantScope(ALL)}），仅授权给 {@code
 * adapter.schedule} 的 {@code OutboxRelayJob} 调用（ADR-0030 守卫：调度包只许调 {@code *AllTenants}
 * 仓储方法）。其余读/写（{@code load} / {@code save}）均在应用层 {@code OutboxApplicationService} 内、租户上下文下发生。
 */
public interface DomainEventOutboxRepository extends Repository<DomainEventOutbox, Long> {

  /** 跨租户扫描待投发件箱记录（调度专用）。无租户过滤锚点——全租户扫描须显式携带租户进派发动作。 */
  @TenantScope(TenantScopeMode.ALL)
  List<DomainEventOutbox> findPendingOutboxAllTenants(
      @Param("before") Timestamp before, @Param("limit") int limit);

  /** 跨租户扫描已耗尽重试的 FAILED 记录（死信），需人工介入 / 告警，绝不静默丢弃（B2）。 */
  @TenantScope(TenantScopeMode.ALL)
  List<DomainEventOutbox> findFailedOutboxAllTenants(@Param("limit") int limit);

  /** 跨租户扫描卡死在 DISPATCHING 的占用记录（更新时间早于 before，疑似派发中崩溃），回收重投（B3）。 */
  @TenantScope(TenantScopeMode.ALL)
  List<DomainEventOutbox> findStuckDispatchingOutboxAllTenants(
      @Param("before") Timestamp before, @Param("limit") int limit);

  /**
   * 时间窗内按状态统计发件箱条数（推送成功率分子/分母）。
   *
   * <p><b>为什么不能复用 {@code *AllTenants} 扫描方法</b>：那是调度线程的全租户运维入口，本方法在租户上下文里给运营大盘取数， 必须是
   * {@code @TenantScope(AUTO)}——否则运营看到的会是「全平台推送量」而不是本租户的量，跨租户数据直接串味。
   */
  @TenantScope(TenantScopeMode.AUTO)
  long countByStatusInWindow(
      @Param("from") Timestamp from, @Param("to") Timestamp to, @Param("status") String status);

  /**
   * 按聚合 + 事件类型取最新一条（租户上下文内）。
   *
   * <p>用途：保司推送等「一聚合只发一次」的事件写入前幂等判定——同 claimId 已有 {@code INSURER_PUSH}
   * 记录就不再追加，避免重复结案/重复支付回调产生二次报送。必须 {@code @TenantScope(AUTO)}：查询在业务租户事务内发生， 不能跨租户串味。
   */
  @TenantScope(TenantScopeMode.AUTO)
  DomainEventOutbox findLatestByAggregateAndEventType(
      @Param("aggregate") String aggregate,
      @Param("aggregateId") Long aggregateId,
      @Param("eventType") String eventType);

  /**
   * 当前租户内某类事件的失败清单（异常件工作台）。
   *
   * <p>显式带 tenantId 是双保险：Criteria 留在仓储层（DDD E-4.2），应用层只拿结果；租户列仍由 AUTO 作用域与调用上下文共同约束。 排序用 updated_at
   * 倒序——最近失败的排最前，处理完一批不会把旧失败反复顶到眼前。
   */
  default List<DomainEventOutbox> findFailedByEventType(
      Long tenantId, String eventType, int limit) {
    if (tenantId == null || eventType == null || eventType.isBlank() || limit <= 0) {
      return List.of();
    }
    return findByCriteria(
        Criteria.<DomainEventOutbox>create()
            .eq(DomainEventOutbox::getTenantId, tenantId)
            .eq(DomainEventOutbox::getStatus, DomainEventOutbox.STATUS_FAILED)
            .eq(DomainEventOutbox::getEventType, eventType)
            .orderByDesc(DomainEventOutbox::getUpdatedAt)
            // Criteria.page 第一参是 1-based 页码（offset=(page-1)*size）；传 0 会得到负 offset → LIMIT -N 报错。
            .page(1, limit));
  }

  /** 按主键加载（应用层在 {@code runAs} 上下文内调用，租户隔离由上下文 + AUTO 作用域落实）。 */
  default DomainEventOutbox load(Long tenantId, Long id) {
    return findById(id);
  }
}
