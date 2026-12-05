package com.bone.aiintegration.domain.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;

class SsrfGuardTest {

  private static final SsrfGuard.HostResolver PUBLIC = host -> List.of("93.184.216.34");

  private void blocked(String endpoint, SsrfGuard.HostResolver resolver) {
    assertThatThrownBy(() -> SsrfGuard.validate(endpoint, resolver))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void allows_public_https_endpoint() {
    assertThatCode(() -> SsrfGuard.validate("https://example.com/api", PUBLIC))
        .doesNotThrowAnyException();
  }

  @Test
  void rejects_non_http_scheme_and_missing_host() {
    blocked("file:///etc/passwd", PUBLIC);
    blocked("http:///api", PUBLIC);
  }

  @Test
  void rejects_userinfo_confusion() {
    blocked("https://example.com@127.0.0.1/api", PUBLIC);
  }

  @Test
  void rejects_reserved_hostnames() {
    blocked("http://localhost/api", PUBLIC);
    blocked("http://api.internal/api", PUBLIC);
    blocked("http://svc.cluster.local/api", PUBLIC);
  }

  @Test
  void rejects_private_and_metadata_ip_literals() {
    for (String host :
        List.of(
            "127.0.0.1",
            "10.0.0.1",
            "172.16.0.1",
            "192.168.1.1",
            "100.64.0.1",
            "169.254.169.254",
            "0.0.0.0",
            "[::1]",
            "::ffff:127.0.0.1")) {
      blocked("http://" + host + "/api", PUBLIC);
    }
  }

  @Test
  void rejects_domain_resolving_to_private_ip() {
    blocked("https://example.com/api", host -> List.of("10.1.2.3"));
  }

  @Test
  void rejects_if_any_resolved_ip_is_private() {
    blocked("https://example.com/api", host -> List.of("93.184.216.34", "192.168.0.10"));
  }

  @Test
  void fails_closed_on_resolution_error_or_empty_answer() {
    blocked(
        "https://example.com/api",
        host -> {
          throw new IllegalStateException("dns down");
        });
    blocked("https://example.com/api", host -> List.of());
  }
}
