package com.bone.claim.domain.model.stakeholder;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 账户引用：拆出开户行/尾号、遮蔽口径与 DisplayMask 一致、完整卡号可判定但不擅自改写。 */
class BankAccountRefTest {

  @Test
  @DisplayName("「开户行 + 尾号」拆出结构与展示值，不判为完整卡号")
  void parsesTailOnly() {
    BankAccountRef ref = BankAccountRef.of("中国人民银行重庆市分行 尾号3805");
    assertThat(ref.bankName()).isEqualTo("中国人民银行重庆市分行");
    assertThat(ref.tail()).isEqualTo("3805");
    assertThat(ref.masked()).isEqualTo("中国人民银行重庆市分行 尾号3805");
    assertThat(ref.looksLikeFullCardNumber()).isFalse();
    assertThat(ref.isEmpty()).isFalse();
  }

  @Test
  @DisplayName("完整卡号（含带空格写法）只取尾号展示，并判为疑似完整卡号")
  void detectsFullCardNumber() {
    BankAccountRef spaced = BankAccountRef.of("6222 0212 3456 7890");
    assertThat(spaced.tail()).isEqualTo("7890");
    assertThat(spaced.bankName()).isEmpty();
    assertThat(spaced.masked()).isEqualTo("**** **** **** 7890");
    assertThat(spaced.looksLikeFullCardNumber()).isTrue();

    BankAccountRef plain = BankAccountRef.of("6222021234567890123");
    assertThat(plain.tail()).isEqualTo("0123");
    assertThat(plain.looksLikeFullCardNumber()).isTrue();
  }

  @Test
  @DisplayName("空值返回空值对象而非 null，各访问器安全")
  void handlesEmpty() {
    BankAccountRef ref = BankAccountRef.of(null);
    assertThat(ref.isEmpty()).isTrue();
    assertThat(ref.bankName()).isEmpty();
    assertThat(ref.tail()).isEmpty();
    assertThat(ref.masked()).isEmpty();
    assertThat(ref.looksLikeFullCardNumber()).isFalse();
    assertThat(BankAccountRef.of("  ").isEmpty()).isTrue();
  }
}
