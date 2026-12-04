package com.bone.procurement.fulfillment.domain.port;

import java.math.BigDecimal;
import java.util.Optional;

/** Finance 只读 ACL 端口（InvoiceMatched / PaymentRecorded INBOUND）。默认 fail-closed。 */
public interface FinanceAclPort {

  /** Finance 匹配结果事件（INBOUND）；字段来自验签后的报文白名单，不由请求体自报决定是否权威。 */
  record FinanceMatchEvent(
      Long tenantId, String invoiceNo, String vendorPartyId, String matchStatus, String eventId) {}

  /** Finance 付款完成事件（INBOUND）：金额可选，携带时必须与付款请求一致才允许回写。 */
  record PaymentRecordedEvent(
      Long tenantId, String requestNo, String eventId, BigDecimal amount, String currency) {}

  /**
   * 验签并解码 Finance 事件。默认实现 fail-closed：任何输入都不产出事件；真实验签由基础设施适配器提供。
   *
   * @param rawBody 原始报文字节对应的字符串（签名必须基于原始 body，不重序列化）
   * @param signature 上游签名（HMAC-SHA256）
   * @param expectedTenant 期望租户（来自登录态/租户头，非请求体）
   */
  default Optional<FinanceMatchEvent> verifyAndDecode(
      String rawBody, String signature, String expectedTenant) {
    return Optional.empty();
  }

  /** 验签并解码付款完成事件；默认 fail-closed，真实实现见基础设施适配器。 */
  default Optional<PaymentRecordedEvent> verifyAndDecodePayment(
      String rawBody, String signature, String expectedTenant) {
    return Optional.empty();
  }

  /** 上游不可用一律返回 false；发票保持 MATCH_PENDING，不推断匹配通过（M5-11）。 */
  default boolean isAvailable() {
    return false;
  }
}
