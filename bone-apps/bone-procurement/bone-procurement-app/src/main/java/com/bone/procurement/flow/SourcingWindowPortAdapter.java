package com.bone.procurement.flow;

import com.bone.procurement.business.domain.gateway.SourcingWindowPort;
import com.bone.procurement.sourcing.domain.gateway.SourcingProjectRepository;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * 寻源 → 招投标的只读时间窗适配器。
 *
 * <p>RFx 的发布状态与截止时间只从寻源上下文读取；招投标上下文不保存副本，避免两处时间漂移导致「截止后仍收标」。 组合根承担跨上下文装配，两个上下文彼此不依赖。
 */
@Component
public class SourcingWindowPortAdapter implements SourcingWindowPort {

  private final SourcingProjectRepository repository;

  public SourcingWindowPortAdapter(SourcingProjectRepository repository) {
    this.repository = repository;
  }

  @Override
  public Optional<SourcingWindow> find(Long tenantId, String rfxNo) {
    if (tenantId == null || rfxNo == null || rfxNo.isBlank()) {
      return Optional.empty();
    }
    return repository
        .findRfxByNo(tenantId, rfxNo)
        .map(rfx -> new SourcingWindow(rfx.getRfxNo(), rfx.getStatus(), rfx.getDueAt()));
  }
}
