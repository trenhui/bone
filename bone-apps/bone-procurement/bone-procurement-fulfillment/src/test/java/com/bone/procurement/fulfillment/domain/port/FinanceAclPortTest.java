package com.bone.procurement.fulfillment.domain.port;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Optional;
import org.junit.jupiter.api.Test;

/** Finance ACL 端口默认实现必须 fail-closed：默认不可用、任何输入都不产出事件。 */
class FinanceAclPortTest {

  private final FinanceAclPort port = new FinanceAclPort() {};

  @Test
  void defaultPortIsUnavailable() {
    assertFalse(port.isAvailable());
  }

  @Test
  void blankBodyReturnsEmpty() {
    Optional<FinanceAclPort.FinanceMatchEvent> event = port.verifyAndDecode("", "sig", "1");
    assertTrue(event.isEmpty());
  }

  @Test
  void unknownMatchStatusReturnsEmpty() {
    String body =
        "{\"tenantId\":1,\"invoiceNo\":\"INV-1\",\"vendorPartyId\":\"V-1\","
            + "\"matchStatus\":\"UNKNOWN\",\"eventId\":\"E-1\"}";
    Optional<FinanceAclPort.FinanceMatchEvent> event = port.verifyAndDecode(body, "sig", "1");
    assertTrue(event.isEmpty());
  }
}
