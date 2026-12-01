package com.bone.procurement.fulfillment.adapter.web.controller;

import com.bone.core.model.ApiResponse;
import com.bone.procurement.fulfillment.application.FinanceMatchInboundService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Finance INBOUND 签名 Webhook（默认关闭）。
 *
 * <p>租户只认 {@code X-Tenant-Id} 头，签名只认 {@code X-Finance-Signature} 头；请求体自报的 tenant_id/vendor_id/role
 * 一律不采信。验签失败返回空成功响应（不回显业务数据、不泄露原因）。
 */
@RestController
@RequestMapping("/api/v1/procurement/finance/inbound")
@ConditionalOnProperty(
    prefix = "bone.procurement.finance-acl",
    name = "enabled",
    havingValue = "true")
public class FinanceMatchWebhookController {

  private final FinanceMatchInboundService inbound;

  public FinanceMatchWebhookController(FinanceMatchInboundService inbound) {
    this.inbound = inbound;
  }

  @PostMapping(value = "/invoice-match", consumes = MediaType.APPLICATION_JSON_VALUE)
  @PreAuthorize("hasAuthority('procurement:fulfillment:write')")
  public ApiResponse<?> receive(
      @RequestBody String rawBody,
      @RequestHeader(value = "X-Finance-Signature", required = false) String signature,
      @RequestHeader(value = "X-Tenant-Id", required = false) String tenantId) {
    inbound.apply(rawBody, signature, tenantId);
    // Webhook 对账回执：任何结果都不回显业务数据（发票/PII/租户信息一律不回传）
    return ApiResponse.success();
  }
}
