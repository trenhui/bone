package com.bone.procurement.business.domain.gateway;

import java.util.Date;
import java.util.Optional;

/**
 * RFx 时间窗只读端口：投标截止、开标与密封以寻源上下文的 RFx 为唯一真源。
 *
 * <p>招投标上下文不复制截止时间；客户端自报的时间一律不可信。寻源上下文不可用时返回 empty，调用方必须 fail-closed
 * （拒绝投标/报价/比价），不得把「查不到」当成「无截止约束」。
 */
public interface SourcingWindowPort {

  Optional<SourcingWindow> find(Long tenantId, String rfxNo);

  /** RFx 时间窗快照：status 取寻源 RFx 状态，dueAt 为权威截止时间。 */
  record SourcingWindow(String rfxNo, String status, Date dueAt) {

    /** 投标期：已发布且未到截止时间才可接收投标与报价。 */
    public boolean biddingOpen(Date now) {
      return "PUBLISHED".equals(status) && now != null && dueAt != null && now.before(dueAt);
    }

    /** 开标：RFx 已发布且截止时间已到，密封报价才可被比价与授标。 */
    public boolean opened(Date now) {
      return status != null
          && !"DRAFT".equals(status)
          && now != null
          && dueAt != null
          && !now.before(dueAt);
    }
  }
}
