package com.bone.procurement.transaction.domain.model.po;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

/** TDD RED：PO 显式迁移表——合法链、跳步拒绝、终态回写拒绝、保留枚举不可在本期推进。 */
class PoStatusTest {

  @Test
  void 合法迁移链通过() {
    assertThat(PoStatus.canTransition(PoStatus.DRAFT, PoEvent.SUBMIT)).isTrue();
    assertThat(PoStatus.canTransition(PoStatus.SUBMITTED, PoEvent.APPROVE)).isTrue();
    assertThat(PoStatus.canTransition(PoStatus.APPROVED, PoEvent.SEND)).isTrue();
  }

  @Test
  void DRAFT直接SENT被拒绝() {
    assertThat(PoStatus.canTransition(PoStatus.DRAFT, PoEvent.SEND)).isFalse();
    assertThatThrownBy(() -> PoStatus.transition(PoStatus.DRAFT, PoEvent.SEND))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("DRAFT")
        .hasMessageContaining("SEND");
  }

  @Test
  void CLOSED与CANCELLED终态回写被拒绝() {
    assertThat(PoStatus.canTransition(PoStatus.CLOSED, PoEvent.SEND)).isFalse();
    assertThat(PoStatus.canTransition(PoStatus.CANCELLED, PoEvent.SUBMIT)).isFalse();
  }

  @Test
  void SENT可确认或直接收货() {
    // 履约闭环：SENT 先 ACK 再收货，或供应商不走确认时直接收货
    assertThat(PoStatus.canTransition(PoStatus.SENT, PoEvent.ACKNOWLEDGE)).isTrue();
    assertThat(PoStatus.transition(PoStatus.SENT, PoEvent.ACKNOWLEDGE))
        .isEqualTo(PoStatus.ACKNOWLEDGED);
    assertThat(PoStatus.allowedEvents(PoStatus.SENT))
        .containsExactlyInAnyOrder(
            PoEvent.ACKNOWLEDGE, PoEvent.RECEIVE_PARTIAL, PoEvent.RECEIVE_FULL);
    assertThat(PoStatus.canTransition(PoStatus.SENT, PoEvent.SUBMIT)).isFalse();
    assertThat(PoStatus.canTransition(PoStatus.SENT, PoEvent.SEND)).isFalse();
  }

  @Test
  void 收货与退货迁移闭环() {
    assertThat(PoStatus.transition(PoStatus.SENT, PoEvent.RECEIVE_PARTIAL))
        .isEqualTo(PoStatus.PARTIAL_RECEIVED);
    assertThat(PoStatus.transition(PoStatus.ACKNOWLEDGED, PoEvent.RECEIVE_FULL))
        .isEqualTo(PoStatus.FULLY_RECEIVED);
    assertThat(PoStatus.transition(PoStatus.PARTIAL_RECEIVED, PoEvent.RECEIVE_FULL))
        .isEqualTo(PoStatus.FULLY_RECEIVED);
    assertThat(PoStatus.transition(PoStatus.FULLY_RECEIVED, PoEvent.RETURN_PARTIAL))
        .isEqualTo(PoStatus.PARTIAL_RECEIVED);
    assertThat(PoStatus.transition(PoStatus.FULLY_RECEIVED, PoEvent.RETURN_ALL))
        .isEqualTo(PoStatus.ACKNOWLEDGED);
    assertThat(PoStatus.transition(PoStatus.FULLY_RECEIVED, PoEvent.CLOSE))
        .isEqualTo(PoStatus.CLOSED);
    // 终态不可再推进
    assertThat(PoStatus.allowedEvents(PoStatus.CLOSED)).isEmpty();
    assertThat(PoStatus.allowedEvents(PoStatus.CANCELLED)).isEmpty();
  }

  @Test
  void 非法迁移错误体携带允许事件集() {
    assertThatThrownBy(() -> PoStatus.transition(PoStatus.DRAFT, PoEvent.SEND))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("allowed=");
  }
}
