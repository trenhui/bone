package com.bone.aiintegration.infrastructure.integration;

import com.bone.aiintegration.domain.gateway.ExternalSystemPort;
import com.bone.aiintegration.domain.model.ExternalCall;
import com.bone.aiintegration.domain.model.ExternalCallOutcome;
import com.bone.aiintegration.domain.model.IntegrationMode;
import com.bone.aiintegration.domain.service.SsrfGuard;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 外部系统 HTTP 适配器（零新依赖，出站用 JDK {@link HttpClient}，对齐 bone-integration RestClientImpl）。
 *
 * <p>Shadow 模式在 URI 追加 {@code dryRun=true}，由外部系统按 dry-run 口径执行（不落地副作用）。
 */
public class HttpExternalSystemAdapter implements ExternalSystemPort {

  private static final Logger log = LoggerFactory.getLogger(HttpExternalSystemAdapter.class);
  private final HttpClient httpClient;
  private final SsrfGuard.HostResolver resolver;

  public HttpExternalSystemAdapter(HttpClient httpClient) {
    this(httpClient, null);
  }

  /** 可注入解析器的构造器：生产用 JDK DNS，单测用确定性解析结果。 */
  public HttpExternalSystemAdapter(HttpClient httpClient, SsrfGuard.HostResolver resolver) {
    this.httpClient = httpClient;
    this.resolver = resolver;
  }

  @Override
  public ExternalCallOutcome call(ExternalCall call) {
    String uri = resolveUri(call);
    // SSRF 防护：与应用层共用唯一真源，在发请求前拒绝内网/元数据地址
    if (resolver == null) {
      SsrfGuard.validate(uri);
    } else {
      SsrfGuard.validate(uri, resolver);
    }
    Instant start = Instant.now();
    try {
      HttpRequest request = buildRequest(call, uri);
      HttpResponse<String> response =
          httpClient.send(request, HttpResponse.BodyHandlers.ofString());
      long latencyMs = Duration.between(start, Instant.now()).toMillis();
      return new ExternalCallOutcome(
          call.callId(), call.systemId(), response.statusCode(), response.body(), latencyMs, null);
    } catch (Exception e) {
      long latencyMs = Duration.between(start, Instant.now()).toMillis();
      log.warn("外部系统调用失败 systemId={} endpoint={}", call.systemId(), call.endpoint(), e);
      return new ExternalCallOutcome(
          call.callId(), call.systemId(), 0, null, latencyMs, e.getMessage());
    }
  }

  String resolveUri(ExternalCall call) {
    String endpoint = call.endpoint();
    if (call.mode() == IntegrationMode.SHADOW) {
      return endpoint.contains("?") ? endpoint + "&dryRun=true" : endpoint + "?dryRun=true";
    }
    return endpoint;
  }

  HttpRequest buildRequest(ExternalCall call, String uri) {
    HttpRequest.Builder builder =
        HttpRequest.newBuilder()
            .uri(URI.create(uri))
            .timeout(Duration.ofSeconds(30))
            .header("Content-Type", "application/json")
            // 幂等三件套：callId 即幂等键，外部系统可据以去重重放
            .header("Idempotency-Key", call.callId())
            .POST(
                HttpRequest.BodyPublishers.ofString(
                    call.payload() == null ? "" : call.payload(), StandardCharsets.UTF_8));
    return builder.build();
  }
}
