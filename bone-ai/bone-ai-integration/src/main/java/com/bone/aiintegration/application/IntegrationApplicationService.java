package com.bone.aiintegration.application;

import com.bone.aiintegration.domain.gateway.ExternalSystemPort;
import com.bone.aiintegration.domain.gateway.IntegrationAuditPort;
import com.bone.aiintegration.domain.model.ExternalCall;
import com.bone.aiintegration.domain.model.ExternalCallOutcome;
import com.bone.aiintegration.domain.model.ExternalCallResult;
import com.bone.aiintegration.domain.service.IntegrationPolicy;
import com.bone.aiintegration.domain.service.SsrfGuard;

/** 集成节点服务（三态）：出站前强制 SSRF 基线，委派端口调用，再由 IntegrationPolicy 裁定 used/shadow 语义；落审计。 */
public class IntegrationApplicationService {

  private final ExternalSystemPort externalSystemPort;
  private final IntegrationAuditPort auditPort;
  private final SsrfGuard.HostResolver resolver;

  public IntegrationApplicationService(
      ExternalSystemPort externalSystemPort, IntegrationAuditPort auditPort) {
    this(externalSystemPort, auditPort, null);
  }

  /** 可注入解析器的构造器：生产用 JDK DNS，单测用确定性解析结果。 */
  public IntegrationApplicationService(
      ExternalSystemPort externalSystemPort,
      IntegrationAuditPort auditPort,
      SsrfGuard.HostResolver resolver) {
    this.externalSystemPort = externalSystemPort;
    this.auditPort = auditPort;
    this.resolver = resolver;
  }

  public ExternalCallResult invoke(ExternalCall call) {
    // 应用层强制拦截：即使消费方 @Bean 覆盖了 ExternalSystemPort，也无法绕过 SSRF 基线
    if (resolver == null) {
      SsrfGuard.validate(call.endpoint());
    } else {
      SsrfGuard.validate(call.endpoint(), resolver);
    }
    ExternalCallOutcome outcome = externalSystemPort.call(call);
    auditPort.record(call, outcome);
    return IntegrationPolicy.apply(call, outcome);
  }
}
