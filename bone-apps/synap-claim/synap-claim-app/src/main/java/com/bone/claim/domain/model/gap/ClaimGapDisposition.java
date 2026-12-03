package com.bone.claim.domain.model.gap;

import com.bone.core.exception.DomainException;
import com.bone.core.tenant.TenantAbstractEntity;
import com.bone.metadata.sdk.domain.annotation.Column;
import com.bone.metadata.sdk.domain.annotation.Table;
import java.util.Date;
import java.util.Set;
import lombok.Getter;

/**
 * 审核缺口处置留痕（{@code t_claim_gap_disposition}，append-only）。
 *
 * <p><b>为什么是独立实体而不是任务</b>：任务受 {@code active_key = claim_id:task_type} 唯一约束，同案多个缺口
 * 会互相阻塞；且任务类型只有初审/补件/复审/抽检四类，无法表达「PIPL 同意记录缺失」这类细粒度缺口。本实体只记录 作业状态事实，不参与派工、理算与资金。
 *
 * <p><b>为什么只追加不更新</b>：处置结论是审计事实。覆盖上一行会让「先稍后、后处理」的轨迹消失，交接时无法回答 「是谁在什么时候改变了判断」。当前状态由同一 {@code
 * gap_key} 最新一行表达。
 *
 * <p><b>缺口标识为什么由外部传入</b>：缺口由前端信号实时计算，服务端不重算业务规则；{@code gap_key} 必须以 {@code claimId:}
 * 开头，应用层按路径中的案件校验前缀，避免跨案写入。
 */
@Getter
@Table("t_claim_gap_disposition")
public class ClaimGapDisposition extends TenantAbstractEntity<Long> {

  /** 允许的处置结论：稍后 / 已处理。 */
  public static final Set<String> DISPOSITIONS = Set.of("DEFERRED", "DONE");

  /** 缺口标识长度上限（与 DDL varchar(128) 对齐）。 */
  public static final int MAX_GAP_KEY_LENGTH = 128;

  /** 说明长度上限（与 DDL varchar(512) 对齐）。 */
  public static final int MAX_NOTE_LENGTH = 512;

  @Column(name = "claim_id", nullable = false)
  private Long claimId;

  @Column(name = "gap_key", nullable = false)
  private String gapKey;

  @Column(name = "gap_source", nullable = false)
  private String gapSource;

  @Column(name = "disposition", nullable = false)
  private String disposition;

  @Column(name = "handler_id", nullable = false)
  private String handlerId;

  @Column(name = "handler_role")
  private String handlerRole;

  @Column(name = "note")
  private String note;

  ClaimGapDisposition() {}

  private ClaimGapDisposition(
      Long id,
      Long tenantId,
      Long claimId,
      String gapKey,
      String gapSource,
      String disposition,
      String handlerId,
      String handlerRole,
      String note,
      Date now) {
    setId(id);
    setTenantId(tenantId);
    setCreatedAt(now);
    setUpdatedAt(now);
    this.claimId = claimId;
    this.gapKey = gapKey;
    this.gapSource = gapSource;
    this.disposition = disposition;
    this.handlerId = handlerId;
    this.handlerRole = handlerRole;
    this.note = note;
  }

  /**
   * 记录一次处置。
   *
   * <p>领域层只守不变量（值域、前缀、长度）；「缺口是否属于该案件」由应用层结合路径校验， 因为领域对象拿不到请求路径。
   *
   * <p>主键与时间由调用方显式给定（与抽检处置留痕同惯例）：append-only 事实表的「第几条、什么时候」 必须是写入期事实，不能靠库默认值回读，否则返回体拿不到版本号做乐观锁。
   */
  public static ClaimGapDisposition record(
      Long id,
      Long tenantId,
      Long claimId,
      String gapKey,
      String gapSource,
      String disposition,
      String handlerId,
      String handlerRole,
      String note,
      Date now) {
    if (id == null || tenantId == null || claimId == null) {
      throw new DomainException("缺口处置缺少主键、租户或案件");
    }
    if (gapKey == null
        || gapKey.isBlank()
        || gapKey.length() > MAX_GAP_KEY_LENGTH
        || !gapKey.startsWith(claimId + ":")) {
      throw new DomainException("缺口标识非法或不属于案件 " + claimId);
    }
    if (gapSource == null || gapSource.isBlank()) {
      throw new DomainException("缺口处置缺少来源");
    }
    if (!DISPOSITIONS.contains(disposition)) {
      throw new DomainException("非法处置结论: " + disposition + "，允许 " + DISPOSITIONS);
    }
    if (handlerId == null || handlerId.isBlank()) {
      throw new DomainException("缺口处置缺少处置人");
    }
    if (note != null && note.length() > MAX_NOTE_LENGTH) {
      throw new DomainException("处置说明超过 " + MAX_NOTE_LENGTH + " 字符");
    }
    return new ClaimGapDisposition(
        id, tenantId, claimId, gapKey, gapSource, disposition, handlerId, handlerRole, note, now);
  }

  /** 同一缺口、同一结论、同一处置人：用于幂等判断，不新增留痕。 */
  public boolean sameAs(String targetDisposition, String targetHandlerId) {
    return disposition.equals(targetDisposition) && handlerId.equals(targetHandlerId);
  }
}
