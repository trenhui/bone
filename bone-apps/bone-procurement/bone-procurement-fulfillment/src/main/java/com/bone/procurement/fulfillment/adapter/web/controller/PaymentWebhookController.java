package com.bone.procurement.fulfillment.adapter.web.controller;

import com.bone.core.model.ApiResponse;
import com.bone.procurement.fulfillment.application.PaymentInboundService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Finance 付款完成 INBOUND 签名 Webhook（默认关闭）。
 *
 * <p>租户只认 {@code X-Tenant-Id} 头，签名只认 {@code X-Finance-Signature} 头；验签失败或金额不一致 一律空成功响应，不回显付款事实。
 */
@RestController
@RequestMapping("/api/v1/procurement/finance/inbound")
@ConditionalOnProperty(
    prefix = "bone.procurement.finance-acl",
    name = "enabled",
    havingValue = "true")
public class PaymentWebhookController {

  private final PaymentInboundService inbound;

  public PaymentWebhookController(PaymentInboundService inbound) {
    this.inbound = inbound;
  }

  @PostMapping(value = "/payment-recorded", consumes = MediaType.APPLICATION_JSON_VALUE)
  @PreAuthorize("hasAuthority('procurement:fulfillment:write')")
  public ApiResponse<?> receive(
      @RequestBody String rawBody,
      @RequestHeader(value = "X-Finance-Signature", required = false) String signature,
      @RequestHeader(value = "X-Tenant-Id", required = false) String tenantId) {
    inbound.apply(rawBody, signature, tenantId);
    return ApiResponse.success();
  }
}
