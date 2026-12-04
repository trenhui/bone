package com.bone.procurement.fulfillment.infrastructure;

import com.bone.procurement.fulfillment.domain.port.FinanceAclPort;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Optional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Finance INBOUND 验签适配器：HMAC-SHA256 + 租户一致 + 字段白名单 + 状态枚举校验。
 *
 * <p>任一环节失败一律返回 empty（fail-closed），不推断匹配通过。密钥为空时端口不可用。 验签基于原始 body，解析仅用于取白名单字段，请求体自报的额外字段（如
 * role）不生效。
 */
@Component
@ConditionalOnProperty(
    prefix = "bone.procurement.finance-acl",
    name = "enabled",
    havingValue = "true")
public class FinanceAclAdapter implements FinanceAclPort {

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final String HMAC = "HmacSHA256";
  private static final String[] ALLOWED_STATUS = {"MATCHED", "EXCEPTION", "REVIEW"};

  private final String secret;

  /** 构造器注入密钥：测试可直接 new；Spring 用 @Value 从配置注入，空密钥即不可用。 */
  public FinanceAclAdapter(@Value("${bone.procurement.finance-acl.secret:}") String secret) {
    this.secret = secret == null || secret.isBlank() ? null : secret;
  }

  @Override
  public boolean isAvailable() {
    return secret != null;
  }

  @Override
  public Optional<FinanceMatchEvent> verifyAndDecode(
      String rawBody, String signature, String expectedTenant) {
    if (!isAvailable()
        || rawBody == null
        || rawBody.isBlank()
        || signature == null
        || signature.isBlank()
        || expectedTenant == null
        || expectedTenant.isBlank()) {
      return Optional.empty();
    }
    if (!constantTimeEquals(signature, hmac(rawBody))) {
      return Optional.empty();
    }
    try {
      JsonNode node = MAPPER.readTree(rawBody);
      long tenantId = node.path("tenantId").asLong(Long.MIN_VALUE);
      if (tenantId == Long.MIN_VALUE || !String.valueOf(tenantId).equals(expectedTenant)) {
        return Optional.empty();
      }
      String invoiceNo = text(node, "invoiceNo");
      String vendorPartyId = text(node, "vendorPartyId");
      String matchStatus = text(node, "matchStatus");
      String eventId = text(node, "eventId");
      if (invoiceNo == null || vendorPartyId == null || eventId == null || !allowed(matchStatus)) {
        return Optional.empty();
      }
      return Optional.of(
          new FinanceMatchEvent(tenantId, invoiceNo, vendorPartyId, matchStatus, eventId));
    } catch (Exception e) {
      return Optional.empty();
    }
  }

  @Override
  public Optional<PaymentRecordedEvent> verifyAndDecodePayment(
      String rawBody, String signature, String expectedTenant) {
    if (!isAvailable()
        || rawBody == null
        || rawBody.isBlank()
        || signature == null
        || signature.isBlank()
        || expectedTenant == null
        || expectedTenant.isBlank()) {
      return Optional.empty();
    }
    if (!constantTimeEquals(signature, hmac(rawBody))) {
      return Optional.empty();
    }
    try {
      JsonNode node = MAPPER.readTree(rawBody);
      long tenantId = node.path("tenantId").asLong(Long.MIN_VALUE);
      if (tenantId == Long.MIN_VALUE || !String.valueOf(tenantId).equals(expectedTenant)) {
        return Optional.empty();
      }
      String requestNo = text(node, "requestNo");
      String eventId = text(node, "eventId");
      if (requestNo == null || eventId == null) {
        return Optional.empty();
      }
      BigDecimal amount = null;
      JsonNode amountNode = node.get("amount");
      if (amountNode != null && !amountNode.isNull()) {
        if (!amountNode.isNumber()) {
          return Optional.empty();
        }
        amount = amountNode.decimalValue();
      }
      return Optional.of(
          new PaymentRecordedEvent(tenantId, requestNo, eventId, amount, text(node, "currency")));
    } catch (Exception e) {
      return Optional.empty();
    }
  }

  private static boolean allowed(String status) {
    for (String s : ALLOWED_STATUS) {
      if (s.equals(status)) return true;
    }
    return false;
  }

  private static String text(JsonNode node, String field) {
    JsonNode v = node.get(field);
    return v == null || !v.isTextual() || v.asText().isBlank() ? null : v.asText();
  }

  private String hmac(String raw) {
    try {
      Mac mac = Mac.getInstance(HMAC);
      mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), HMAC));
      byte[] bytes = mac.doFinal(raw.getBytes(StandardCharsets.UTF_8));
      StringBuilder sb = new StringBuilder(bytes.length * 2);
      for (byte b : bytes) sb.append(String.format("%02x", b));
      return sb.toString();
    } catch (Exception e) {
      throw new IllegalStateException("HMAC-SHA256 unavailable", e);
    }
  }

  private static boolean constantTimeEquals(String a, String b) {
    byte[] aa = a.getBytes(StandardCharsets.UTF_8);
    byte[] bb = b.getBytes(StandardCharsets.UTF_8);
    return MessageDigest.isEqual(aa, bb);
  }
}
