package com.bone.procurement.transaction.domain.model.po;

/** 采购订单领域事件：审批、下达、履约确认与收货/退回驱动。 */
public enum PoEvent {
  SUBMIT,
  APPROVE,
  SEND,
  ACKNOWLEDGE,
  RECEIVE_PARTIAL,
  RECEIVE_FULL,
  RETURN_PARTIAL,
  RETURN_ALL,
  CLOSE,
  CANCEL
}
