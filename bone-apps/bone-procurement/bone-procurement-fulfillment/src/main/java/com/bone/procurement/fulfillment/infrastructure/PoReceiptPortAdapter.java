package com.bone.procurement.fulfillment.infrastructure;

import com.bone.procurement.fulfillment.domain.port.PoReceiptPort;
import java.lang.reflect.Method;
import java.math.BigDecimal;
import org.springframework.context.ApplicationContext;
import org.springframework.stereotype.Component;

/**
 * PO 收货状态回写适配器（履约 → 交易）。
 *
 * <p>与 PoQueryPortAdapter 同构：按 bean 名反射调用 transaction 的公开应用服务方法，不 import transaction
 * 具体类型，避免上下文反向依赖。调用失败一律抛出，由外层事务回滚（fail-closed）。
 */
@Component
public class PoReceiptPortAdapter implements PoReceiptPort {

  private static final String PO_SERVICE_BEAN = "purchaseOrderApplicationService";

  private final ApplicationContext context;

  public PoReceiptPortAdapter(ApplicationContext context) {
    this.context = context;
  }

  @Override
  public void applyReceipt(
      Long tenantId, String poNo, BigDecimal receivedAmount, boolean fullyReceived) {
    try {
      Object service = context.getBean(PO_SERVICE_BEAN);
      Method method =
          service
              .getClass()
              .getMethod("applyReceipt", Long.class, String.class, BigDecimal.class, boolean.class);
      method.invoke(service, tenantId, poNo, receivedAmount, fullyReceived);
    } catch (ReflectiveOperationException e) {
      throw new IllegalStateException("PO 收货状态回写失败：" + poNo, e);
    }
  }
}
