package com.bone.procurement.contract.domain.model.execution;

import java.util.Collections;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/** 合同履行状态（显式迁移表，未列出即拒绝）。 */
public enum ContractStatus {
  DRAFT,
  ACTIVE,
  CLOSED;

  public enum Event {
    ACTIVATE,
    CLOSE
  }

  private static final Map<ContractStatus, Map<Event, ContractStatus>> TRANSITIONS;

  static {
    Map<ContractStatus, Map<Event, ContractStatus>> t = new EnumMap<>(ContractStatus.class);
    t.put(DRAFT, Map.of(Event.ACTIVATE, ACTIVE));
    t.put(ACTIVE, Map.of(Event.CLOSE, CLOSED));
    t.put(CLOSED, Map.of());
    TRANSITIONS = Collections.unmodifiableMap(t);
  }

  public static ContractStatus transition(ContractStatus from, Event event) {
    ContractStatus to = TRANSITIONS.getOrDefault(from, Map.of()).get(event);
    if (to == null) {
      throw new IllegalStateException(
          "invalid_transition: currentState=" + from + ", attempted=" + event);
    }
    return to;
  }

  public static Set<Event> allowedEvents(ContractStatus from) {
    Map<Event, ContractStatus> next = TRANSITIONS.getOrDefault(from, Map.of());
    return next.isEmpty()
        ? Collections.emptySet()
        : Collections.unmodifiableSet(EnumSet.copyOf(next.keySet()));
  }
}
