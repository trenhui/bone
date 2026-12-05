package com.bone.aiintegration.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.bone.aiintegration.domain.gateway.ExternalSystemPort;
import com.bone.aiintegration.domain.gateway.IntegrationAuditPort;
import com.bone.aiintegration.domain.model.ExternalCall;
import com.bone.aiintegration.domain.model.ExternalCallOutcome;
import com.bone.aiintegration.domain.model.ExternalCallResult;
import com.bone.aiintegration.domain.model.IntegrationMode;
import java.util.List;
import org.junit.jupiter.api.Test;

class IntegrationServiceTest {

  private final ExternalSystemPort port = mock(ExternalSystemPort.class);
  private final IntegrationAuditPort audit = mock(IntegrationAuditPort.class);
  private final IntegrationApplicationService service =
      new IntegrationApplicationService(port, audit, host -> List.of("93.184.216.34"));

  private ExternalCall call(IntegrationMode mode) {
    return new ExternalCall("c1", 42L, "SYS", "https://ext/api", "{}", mode, "corr-1");
  }

  private void stubOk() {
    when(port.call(any()))
        .thenReturn(new ExternalCallOutcome("c1", "SYS", 200, "{\"ok\":true}", 12L, null));
  }

  @Test
  void automated_marks_result_used() {
    stubOk();
    ExternalCallResult r = service.invoke(call(IntegrationMode.AUTOMATED));
    assertThat(r.used()).isTrue();
    assertThat(r.shadow()).isFalse();
    assertThat(r.httpStatus()).isEqualTo(200);
  }

  @Test
  void shadow_observes_only_not_used() {
    stubOk();
    ExternalCallResult r = service.invoke(call(IntegrationMode.SHADOW));
    assertThat(r.used()).isFalse();
    assertThat(r.shadow()).isTrue();
  }

  @Test
  void assisted_awaits_human_confirmation() {
    stubOk();
    ExternalCallResult r = service.invoke(call(IntegrationMode.ASSISTED));
    assertThat(r.used()).isFalse();
    assertThat(r.shadow()).isFalse();
  }

  @Test
  void delegates_to_port_exactly_once() {
    stubOk();
    service.invoke(call(IntegrationMode.AUTOMATED));
    verify(port).call(any());
  }

  @Test
  void rejects_ssrf_endpoint_before_port_and_audit() {
    ExternalCall privateCall =
        new ExternalCall(
            "c9", 42L, "SYS", "http://127.0.0.1/api", "{}", IntegrationMode.AUTOMATED, "corr-9");
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> service.invoke(privateCall))
        .isInstanceOf(IllegalArgumentException.class);
    verifyNoInteractions(port, audit);
  }
}
