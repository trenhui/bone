package com.bone.procurement.transaction.domain.port;

/**
 * 审批身份端口：从登录态解析租户与数字用户 ID，不读取请求体。
 *
 * <p>四眼原则要求审批人与请购人可比较，因此必须拿到稳定的数字用户 ID；解析不到时调用方 fail-closed， 禁止匿名或仅凭用户名放行审批。
 */
public interface ApprovalIdentityPort {

  Actor current();

  record Actor(Long tenantId, Long userId, String name) {}
}
