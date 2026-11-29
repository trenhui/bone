package com.bone.claim.common;

/** 响应展示统一掩码：库内保留真实值，仅在出响应时对姓名/证件号/手机号加星。 */
public final class DisplayMask {

  private DisplayMask() {}

  /** 姓名：保留首字，其余以 * 替代；单字姓名原样返回。 */
  public static String name(String value) {
    if (value == null || value.length() <= 1) {
      return value;
    }
    return value.charAt(0) + "*".repeat(value.length() - 1);
  }

  /** 证件号：保留前 6 位与后 4 位，中间以 * 替代；不足 10 位的短值全部遮蔽。 */
  public static String idNo(String value) {
    if (value == null) {
      return null;
    }
    int len = value.length();
    if (len <= 10) {
      return "*".repeat(len);
    }
    return value.substring(0, 6) + "*".repeat(len - 10) + value.substring(len - 4);
  }

  /** 手机号：保留前 3 位与后 4 位；不足 7 位的短值全部遮蔽。 */
  public static String phone(String value) {
    if (value == null) {
      return null;
    }
    int len = value.length();
    if (len <= 7) {
      return "*".repeat(len);
    }
    return value.substring(0, 3) + "*".repeat(len - 7) + value.substring(len - 4);
  }
}
