package com.bone.procurement.transaction.infrastructure;

import com.bone.core.security.jwt.JwtPrincipal;
import com.bone.core.tenant.context.TenantContext;
import com.bone.procurement.transaction.domain.port.ApprovalIdentityPort;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * 从登录态解析审批人：租户取 JWT，数字用户 ID 取 userId（缺失时尝试 username 的纯数字形态）。
 *
 * <p>匿名、缺租户或无法解析数字用户 ID 时返回 null，审批服务据此拒绝，不退回「任意登录人可批」。
 */
@Component
public class SecurityContextApprovalIdentityAdapter implements ApprovalIdentityPort {

  @Override
  public Actor current() {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null || !authentication.isAuthenticated()) {
      return null;
    }
    Long tenantId = null;
    Long userId = null;
    String name = null;
    if (authentication.getPrincipal() instanceof JwtPrincipal principal) {
      tenantId = parseLong(principal.tenantId());
      userId = parseLong(principal.userId());
      if (userId == null) {
        userId = parseLong(principal.username());
      }
      name = firstNonBlank(principal.username(), principal.userId());
    }
    if (tenantId == null) {
      tenantId = TenantContext.getTenantIdAsLong();
    }
    if (name == null) {
      name = firstNonBlank(authentication.getName());
    }
    if (tenantId == null || userId == null) {
      return null;
    }
    return new Actor(tenantId, userId, name);
  }

  private static Long parseLong(String raw) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    try {
      return Long.valueOf(raw.trim());
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private static String firstNonBlank(String... values) {
    for (String value : values) {
      if (value != null && !value.isBlank() && !"anonymousUser".equals(value)) {
        return value.trim();
      }
    }
    return null;
  }
}
