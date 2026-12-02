package com.bone.claim.domain.model.stakeholder;

import com.bone.claim.common.DisplayMask;

/**
 * 领款账户引用：把 {@code bank_ref} 里「开户行 + 尾号」的隐式结构显式化。
 *
 * <p><b>为什么单独建模</b>：TPA 的数据模型把 {@code account_no} / {@code bank_code} / {@code branch_code} 拆成三列，
 * 说明账号与开户行是不同的领域事实。本平台约定 {@code bank_ref} 只存「开户行 + 尾号」且不改表结构，于是在领域层提供结构解析：
 * 展示要开户行和尾号、快照要脱敏值、脏数据检测要判断是否为完整卡号——三种诉求各取所需，不再由每个消费方各自切字符串。
 *
 * <p><b>遮蔽只有一份实现</b>：{@link #masked()} 委托 {@link DisplayMask#bankAccount}，不在本类复制遮蔽算法；
 * 本类只负责「拆结构」与「判定是否疑似完整卡号」。这样即使日后调整遮蔽口径，也只改 {@code DisplayMask} 一处。
 *
 * <p><b>空值不造对象语义</b>：空/空白返回全空值对象，{@link #isEmpty()} 为真；不返回 null，避免调用方到处判空。
 */
public record BankAccountRef(String bankName, String tail, String raw) {

  private static final BankAccountRef EMPTY = new BankAccountRef("", "", "");

  public static BankAccountRef of(String raw) {
    if (raw == null || raw.isBlank()) {
      return EMPTY;
    }
    String value = raw.trim();
    return new BankAccountRef(parseBankName(value), parseTail(value), value);
  }

  public boolean isEmpty() {
    return raw.isEmpty();
  }

  /** 安全展示值：完整卡号只保留后 4 位；「开户行 + 尾号」原样返回。 */
  public String masked() {
    return DisplayMask.bankAccount(raw);
  }

  /**
   * 是否疑似完整卡号（数字总量 ≥ 8）。
   *
   * <p>约定 {@code bank_ref} 不该出现完整卡号；历史导入/外部接口误写时，这里给出领域可判定的事实，
   * 供建单前提示上游整改。注意这是「检测」而非「修复」——不擅自改写库内值，避免掩盖数据源问题。
   */
  public boolean looksLikeFullCardNumber() {
    return raw.chars().filter(Character::isDigit).count() >= 8;
  }

  /** 开户行名：取「尾号」标记之前的文本；无标记（完整卡号）时为空——卡号里推不出开户行。 */
  private static String parseBankName(String value) {
    int marker = indexOfTailMarker(value);
    if (marker < 0) {
      return "";
    }
    return value.substring(0, marker).trim();
  }

  /** 尾号：优先取「尾号」标记后的连续数字；无标记时取全串最后 4 位数字（可能是完整卡号的尾号）。 */
  private static String parseTail(String value) {
    int marker = indexOfTailMarker(value);
    String scope = marker < 0 ? value : value.substring(marker);
    StringBuilder digits = new StringBuilder();
    for (int i = scope.length() - 1; i >= 0 && digits.length() < 4; i--) {
      char c = scope.charAt(i);
      if (Character.isDigit(c)) {
        digits.insert(0, c);
      }
    }
    return digits.toString();
  }

  private static int indexOfTailMarker(String value) {
    int idx = value.indexOf("尾号");
    return idx >= 0 ? idx : value.indexOf("末尾");
  }
}
