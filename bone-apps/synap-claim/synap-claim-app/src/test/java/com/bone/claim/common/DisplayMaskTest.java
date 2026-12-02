package com.bone.claim.common;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("展示掩码：真实值入库，出响应时才加星")
class DisplayMaskTest {

  @Test
  @DisplayName("姓名保留姓，其余加星；单字与空值原样")
  void masksName() {
    assertThat(DisplayMask.name("张三")).isEqualTo("张*");
    assertThat(DisplayMask.name("欧阳娜娜")).isEqualTo("欧***");
    assertThat(DisplayMask.name("张")).isEqualTo("张");
    assertThat(DisplayMask.name("")).isEmpty();
    assertThat(DisplayMask.name(null)).isNull();
  }

  @Test
  @DisplayName("证件号保留前 6 后 4，中间加星")
  void masksIdNo() {
    assertThat(DisplayMask.idNo("110101199001011234")).isEqualTo("110101********1234");
    assertThat(DisplayMask.idNo("11010119900101123X")).isEqualTo("110101********123X");
    assertThat(DisplayMask.idNo("1234")).isEqualTo("****");
    // 军官证/护照类短证件：全遮等于没给（审核员无法与影像核对），保留后 4 位
    assertThat(DisplayMask.idNo("2025-08921")).isEqualTo("******8921");
    assertThat(DisplayMask.idNo("E12345678")).isEqualTo("*****5678");
    assertThat(DisplayMask.idNo(null)).isNull();
  }

  @Test
  @DisplayName("银行账号只留后 4 位；开户行+尾号原样，不误伤")
  void masksBankAccount() {
    assertThat(DisplayMask.bankAccount("6222021234567890123")).isEqualTo("***************0123");
    // 带空格/横线的完整卡号同样按数字位遮蔽
    assertThat(DisplayMask.bankAccount("6222 0212 3456 7890")).isEqualTo("**** **** **** 7890");
    assertThat(DisplayMask.bankAccount("中国银行 尾号3805")).isEqualTo("中国银行 尾号3805");
    assertThat(DisplayMask.bankAccount("")).isEmpty();
    assertThat(DisplayMask.bankAccount(null)).isNull();
  }

  @Test
  @DisplayName("手机号保留前 3 后 4")
  void masksPhone() {
    assertThat(DisplayMask.phone("13812345678")).isEqualTo("138****5678");
    assertThat(DisplayMask.phone("123")).isEqualTo("***");
    assertThat(DisplayMask.phone(null)).isNull();
  }
}
