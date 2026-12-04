package com.bone.procurement.contract.domain;

import com.bone.core.exception.BizException;

/** 合同履行错误码与 HTTP 映射。 */
public final class ContractErrors {

  public static final String CONTRACT_NOT_FOUND = "31601";
  public static final String CONTRACT_NOT_ACTIVE = "31602";
  public static final String CONTRACT_ITEM_NOT_FOUND = "31603";
  public static final String CONTRACT_ITEM_INVALID = "31604";
  public static final String CONTRACT_SCOPE_EXCEEDED = "31605";

  private ContractErrors() {}

  public static BizException of(String code, Object detail) {
    return new BizException(httpStatusOf(code), "[" + code + "] " + detail, code);
  }

  private static int httpStatusOf(String code) {
    if (CONTRACT_NOT_FOUND.equals(code)) return 404;
    if (CONTRACT_NOT_ACTIVE.equals(code)
        || CONTRACT_ITEM_INVALID.equals(code)
        || CONTRACT_SCOPE_EXCEEDED.equals(code)) {
      return 409;
    }
    return 400;
  }
}
