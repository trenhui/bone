package com.bone.procurement.fulfillment.domain.port;

import java.math.BigDecimal;

/**
 * PO 收货状态回写端口（履约 → 交易）。
 *
 * <p>只允许回写收货事实与状态，不允许修改金额/供应商/行；实现必须幂等且失败时抛异常，由调用方事务回滚。
 */
public interface PoReceiptPort {

  void applyReceipt(Long tenantId, String poNo, BigDecimal receivedAmount, boolean fullyReceived);
}
