package com.bone.procurement.business.domain.model.business;

import java.util.Date;
import java.util.Objects;

/** 催评留痕：开标后对仍未完成技术评审的报价发起催办，记录催评人与待评数量。 */
public final class EvaluationReminder {

  private final Long tenantId;
  private final String reminderNo;
  private final String rfxNo;
  private final int pendingCount;
  private final String remindedBy;
  private final Date remindedAt;

  private EvaluationReminder(
      Long tenantId,
      String reminderNo,
      String rfxNo,
      int pendingCount,
      String remindedBy,
      Date remindedAt) {
    if (tenantId == null || tenantId <= 0) {
      throw new IllegalArgumentException("缺失登录态租户，fail-closed");
    }
    if (reminderNo == null || reminderNo.isBlank()) {
      throw new IllegalArgumentException("催评流水号不得为空");
    }
    if (rfxNo == null || rfxNo.isBlank()) {
      throw new IllegalArgumentException("RFx 编号不得为空");
    }
    if (remindedBy == null || remindedBy.isBlank()) {
      throw new IllegalArgumentException("催评人不得为空（禁止匿名催评）");
    }
    this.tenantId = tenantId;
    this.reminderNo = reminderNo.trim();
    this.rfxNo = rfxNo.trim();
    this.pendingCount = Math.max(pendingCount, 0);
    this.remindedBy = remindedBy.trim();
    this.remindedAt = Objects.requireNonNull(remindedAt, "催评时间");
  }

  public static EvaluationReminder record(
      Long tenantId,
      String reminderNo,
      String rfxNo,
      int pendingCount,
      String remindedBy,
      Date remindedAt) {
    return new EvaluationReminder(
        tenantId, reminderNo, rfxNo, pendingCount, remindedBy, remindedAt);
  }

  public Long tenantId() {
    return tenantId;
  }

  public String reminderNo() {
    return reminderNo;
  }

  public String rfxNo() {
    return rfxNo;
  }

  public int pendingCount() {
    return pendingCount;
  }

  public String remindedBy() {
    return remindedBy;
  }

  public Date remindedAt() {
    return new Date(remindedAt.getTime());
  }
}
