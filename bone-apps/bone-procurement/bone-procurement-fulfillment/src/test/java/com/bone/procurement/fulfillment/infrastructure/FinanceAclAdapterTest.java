package com.bone.procurement.fulfillment.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import com.bone.procurement.fulfillment.domain.port.FinanceAclPort.FinanceMatchEvent;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort.PaymentRecordedEvent;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;

/** FinanceAclAdapter TDD：HMAC 验签、租户一致、字段白名单、未知状态 fail-closed。 */
class FinanceAclAdapterTest {

  private static final String SECRET = "test-secret-key";
  private static final String TENANT = "1";

  private final FinanceAclAdapter adapter = new FinanceAclAdapter(SECRET);

  private String body(int tenantId, String status) {
    return "{\"tenantId\":"
        + tenantId
        + ",\"invoiceNo\":\"INV-1\",\"vendorPartyId\":\"V-A\",\"matchStatus\":\""
        + status
        + "\",\"eventId\":\"E-1\",\"role\":\"ADMIN\"}";
  }

  private String sign(String raw) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      byte[] bytes = mac.doFinal(raw.getBytes(StandardCharsets.UTF_8));
      StringBuilder sb = new StringBuilder();
      for (byte b : bytes) sb.append(String.format("%02x", b));
      return sb.toString();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  @Test
  void validSignedEventDecodedWithWhitelist() {
    String raw = body(1, "MATCHED");
    Optional<FinanceMatchEvent> event = adapter.verifyAndDecode(raw, sign(raw), TENANT);
    assertThat(event).isPresent();
    assertThat(event.get().tenantId()).isEqualTo(1L);
    assertThat(event.get().invoiceNo()).isEqualTo("INV-1");
    assertThat(event.get().vendorPartyId()).isEqualTo("V-A");
    assertThat(event.get().matchStatus()).isEqualTo("MATCHED");
    assertThat(event.get().eventId()).isEqualTo("E-1");
  }

  @Test
  void availableOnlyWhenSecretConfigured() {
    assertThat(adapter.isAvailable()).isTrue();
    assertThat(new FinanceAclAdapter("").isAvailable()).isFalse();
    assertThat(new FinanceAclAdapter(null).isAvailable()).isFalse();
  }

  @Test
  void badSignatureReturnsEmpty() {
    String raw = body(1, "MATCHED");
    assertThat(adapter.verifyAndDecode(raw, "deadbeef", TENANT)).isEmpty();
  }

  @Test
  void missingSignatureReturnsEmpty() {
    String raw = body(1, "MATCHED");
    assertThat(adapter.verifyAndDecode(raw, null, TENANT)).isEmpty();
  }

  @Test
  void emptySecretReturnsEmpty() {
    String raw = body(1, "MATCHED");
    FinanceAclAdapter empty = new FinanceAclAdapter("");
    assertThat(empty.verifyAndDecode(raw, sign(raw), TENANT)).isEmpty();
  }

  @Test
  void tenantMismatchReturnsEmpty() {
    String raw = body(2, "MATCHED");
    assertThat(adapter.verifyAndDecode(raw, sign(raw), TENANT)).isEmpty();
  }

  @Test
  void unknownMatchStatusReturnsEmpty() {
    String raw = body(1, "UNKNOWN");
    assertThat(adapter.verifyAndDecode(raw, sign(raw), TENANT)).isEmpty();
  }

  @Test
  void malformedBodyReturnsEmpty() {
    assertThat(adapter.verifyAndDecode("{bad json", sign("{bad json"), TENANT)).isEmpty();
  }

  @Test
  void blankTenantReturnsEmpty() {
    String raw = body(1, "MATCHED");
    assertThat(adapter.verifyAndDecode(raw, sign(raw), "")).isEmpty();
  }

  private String paymentBody(String amount) {
    return "{\"tenantId\":1,\"requestNo\":\"PAY-INV-1\",\"eventId\":\"PAY-EVT-1\""
        + (amount == null ? "" : ",\"amount\":" + amount)
        + ",\"currency\":\"CNY\"}";
  }

  @Test
  void validPaymentEventDecoded() {
    String raw = paymentBody("10.0000");
    Optional<PaymentRecordedEvent> event = adapter.verifyAndDecodePayment(raw, sign(raw), TENANT);
    assertThat(event).isPresent();
    assertThat(event.get().requestNo()).isEqualTo("PAY-INV-1");
    assertThat(event.get().eventId()).isEqualTo("PAY-EVT-1");
    assertThat(event.get().amount()).isEqualByComparingTo("10.0000");
    assertThat(event.get().currency()).isEqualTo("CNY");
  }

  @Test
  void paymentAmountMayBeAbsent() {
    String raw = paymentBody(null);
    Optional<PaymentRecordedEvent> event = adapter.verifyAndDecodePayment(raw, sign(raw), TENANT);
    assertThat(event).isPresent();
    assertThat(event.get().amount()).isNull();
  }

  @Test
  void paymentTenantMismatchReturnsEmpty() {
    String raw = paymentBody("10.0000");
    assertThat(adapter.verifyAndDecodePayment(raw, sign(raw), "2")).isEmpty();
  }

  @Test
  void nonNumericPaymentAmountReturnsEmpty() {
    String raw = paymentBody("\"many\"");
    assertThat(adapter.verifyAndDecodePayment(raw, sign(raw), TENANT)).isEmpty();
  }
}
