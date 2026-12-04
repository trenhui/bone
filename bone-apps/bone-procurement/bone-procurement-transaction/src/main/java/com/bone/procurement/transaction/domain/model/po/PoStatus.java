package com.bone.procurement.transaction.domain.model.po;

import java.util.Collections;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/** 采购订单状态与显式迁移表（未列出即拒绝；仅受控解锁 SENT→ACKNOWLEDGED，其余履约态无入口）。 */
public enum PoStatus {
  DRAFT,
  SUBMITTED,
  APPROVED,
  SENT,
  ACKNOWLEDGED,
  PARTIAL_RECEIVED,
  FULLY_RECEIVED,
  CLOSED,
  CANCELLED;

  private static final Map<PoStatus, Map<PoEvent, PoStatus>> TRANSITIONS;

  static {
    Map<PoStatus, Map<PoEvent, PoStatus>> t = new EnumMap<>(PoStatus.class);
    t.put(DRAFT, Map.of(PoEvent.SUBMIT, SUBMITTED, PoEvent.CANCEL, CANCELLED));
    t.put(SUBMITTED, Map.of(PoEvent.APPROVE, APPROVED, PoEvent.CANCEL, CANCELLED));
    t.put(APPROVED, Map.of(PoEvent.SEND, SENT, PoEvent.CANCEL, CANCELLED));
    // 履约：SENT 可先确认再收货，也可直接收货（部分供应商不走 PO 确认）。
    t.put(
        SENT,
        Map.of(
            PoEvent.ACKNOWLEDGE, ACKNOWLEDGED,
            PoEvent.RECEIVE_PARTIAL, PARTIAL_RECEIVED,
            PoEvent.RECEIVE_FULL, FULLY_RECEIVED));
    t.put(
        ACKNOWLEDGED,
        Map.of(
            PoEvent.RECEIVE_PARTIAL, PARTIAL_RECEIVED,
            PoEvent.RECEIVE_FULL, FULLY_RECEIVED));
    t.put(
        PARTIAL_RECEIVED,
        Map.of(
            PoEvent.RECEIVE_PARTIAL, PARTIAL_RECEIVED,
            PoEvent.RECEIVE_FULL, FULLY_RECEIVED,
            PoEvent.RETURN_PARTIAL, PARTIAL_RECEIVED,
            PoEvent.RETURN_ALL, ACKNOWLEDGED));
    t.put(
        FULLY_RECEIVED,
        Map.of(
            PoEvent.RETURN_PARTIAL, PARTIAL_RECEIVED,
            PoEvent.RETURN_ALL, ACKNOWLEDGED,
            PoEvent.CLOSE, CLOSED));
    t.put(CLOSED, Map.of());
    t.put(CANCELLED, Map.of());
    TRANSITIONS = Collections.unmodifiableMap(t);
  }

  public static boolean canTransition(PoStatus from, PoEvent event) {
    return TRANSITIONS.getOrDefault(from, Map.of()).containsKey(event);
  }

  public static PoStatus transition(PoStatus from, PoEvent event) {
    PoStatus to = TRANSITIONS.getOrDefault(from, Map.of()).get(event);
    if (to == null) {
      throw new IllegalStateException(
          "invalid_transition: currentState="
              + from
              + ", attempted="
              + event
              + ", allowed="
              + allowedEvents(from));
    }
    return to;
  }

  public static Set<PoEvent> allowedEvents(PoStatus from) {
    Map<PoEvent, PoStatus> next = TRANSITIONS.getOrDefault(from, Map.of());
    return next.isEmpty()
        ? Collections.emptySet()
        : Collections.unmodifiableSet(EnumSet.copyOf(next.keySet()));
  }
}
