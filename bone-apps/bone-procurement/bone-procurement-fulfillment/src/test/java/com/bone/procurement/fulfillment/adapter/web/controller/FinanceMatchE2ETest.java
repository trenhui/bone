package com.bone.procurement.fulfillment.adapter.web.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bone.procurement.fulfillment.application.FinanceMatchInboundService;
import com.bone.procurement.fulfillment.application.InvoiceSubmissionApplicationService;
import com.bone.procurement.fulfillment.application.IrExceptionService;
import com.bone.procurement.fulfillment.application.PaymentRequestApplicationService;
import com.bone.procurement.fulfillment.application.ReceivedAmountCalculator;
import com.bone.procurement.fulfillment.domain.model.invoice.InvoiceSubmission;
import com.bone.procurement.fulfillment.domain.port.PoQueryPort;
import com.bone.procurement.fulfillment.domain.port.ToleranceConfigPort;
import com.bone.procurement.fulfillment.domain.port.VendorIdentityPort;
import com.bone.procurement.fulfillment.domain.repository.InvoiceSubmissionRepository;
import com.bone.procurement.fulfillment.infrastructure.FinanceAclAdapter;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/**
 * 端到端联调：真实 HMAC 验签适配器 + 真实 Inbound/回写服务 + 内存仓储，经 MockMvc 发真实 HTTP 报文，
 * 验证合法回写一次、错签名/跨租户/未知状态零回写、EXCEPTION 只生成 IR 例外。
 */
class FinanceMatchE2ETest {

  private static final String SECRET = "e2e-secret-key";
  private static final String PATH = "/api/v1/procurement/finance/inbound/invoice-match";

  private InvoiceSubmissionRepository repo;
  private IrExceptionService irException;
  private InvoiceSubmission invoice;
  private MockMvc mvc;

  @BeforeEach
  void setUp() {
    repo = mock(InvoiceSubmissionRepository.class);
    irException = mock(IrExceptionService.class);
    invoice = new InvoiceSubmission();
    invoice.setTenantId(1L);
    invoice.setInvoiceNo("INV-E2E");
    invoice.setVendorPartyId("V-A");
    invoice.setStatus("MATCH_PENDING");
    when(repo.findByDedupKey(any(), any(), any())).thenReturn(Optional.of(invoice));
    when(repo.save(any())).thenAnswer(inv -> 1L);

    FinanceAclAdapter adapter = new FinanceAclAdapter(SECRET);
    InvoiceSubmissionApplicationService invoiceService =
        new InvoiceSubmissionApplicationService(
            repo,
            mock(PoQueryPort.class),
            mock(VendorIdentityPort.class),
            mock(ToleranceConfigPort.class),
            adapter,
            irException,
            mock(ReceivedAmountCalculator.class));
    FinanceMatchInboundService inbound =
        new FinanceMatchInboundService(
            adapter, invoiceService, mock(PaymentRequestApplicationService.class));
    FinanceMatchWebhookController controller = new FinanceMatchWebhookController(inbound);
    mvc = MockMvcBuilders.standaloneSetup(controller).build();
  }

  private String body(long tenant, String status, String eventId) {
    return "{\"tenantId\":"
        + tenant
        + ",\"invoiceNo\":\"INV-E2E\",\"vendorPartyId\":\"V-A\",\"matchStatus\":\""
        + status
        + "\",\"eventId\":\""
        + eventId
        + "\",\"tenant_id\":999,\"vendor_id\":\"HACK\"}";
  }

  private String sign(String raw) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      byte[] bytes = mac.doFinal(raw.getBytes(StandardCharsets.UTF_8));
      StringBuilder sb = new StringBuilder();
      for (byte b : bytes) sb.append(String.format("%02x", b));
      return sb.toString();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private void postEvent(String raw, String sig, String tenant) throws Exception {
    mvc.perform(
            post(PATH)
                .contentType("application/json")
                .header("X-Finance-Signature", sig)
                .header("X-Tenant-Id", tenant)
                .content(raw))
        .andExpect(status().isOk());
  }

  @Test
  void validSignedEventWritesMatchedOnce() throws Exception {
    String raw = body(1, "MATCHED", "E-E2E-1");
    postEvent(raw, sign(raw), "1");
    assertThat(invoice.getStatus()).isEqualTo("MATCHED");
    assertThat(invoice.getFinanceEventId()).isEqualTo("E-E2E-1");
    verify(repo, times(1)).save(any());
  }

  @Test
  void forgedSignatureKeepsPending() throws Exception {
    String raw = body(1, "MATCHED", "E-E2E-2");
    postEvent(raw, "forged", "1");
    assertThat(invoice.getStatus()).isEqualTo("MATCH_PENDING");
    verify(repo, times(0)).save(any());
  }

  @Test
  void crossTenantEventDropped() throws Exception {
    String raw = body(2, "MATCHED", "E-E2E-3");
    postEvent(raw, sign(raw), "1");
    assertThat(invoice.getStatus()).isEqualTo("MATCH_PENDING");
    verify(repo, times(0)).save(any());
  }

  @Test
  void duplicateEventNoSecondWrite() throws Exception {
    String raw = body(1, "MATCHED", "E-E2E-4");
    postEvent(raw, sign(raw), "1");
    postEvent(raw, sign(raw), "1");
    verify(repo, times(1)).save(any());
  }

  @Test
  void exceptionEventBlocksAndRaisesIrOnly() throws Exception {
    String raw = body(1, "EXCEPTION", "E-E2E-5");
    postEvent(raw, sign(raw), "1");
    assertThat(invoice.getStatus()).isEqualTo("BLOCKED");
    verify(irException, times(1))
        .raise(anyLong(), anyString(), anyString(), anyString(), anyString());
  }

  @Test
  void unknownStatusKeepsPending() throws Exception {
    String raw = body(1, "UNKNOWN", "E-E2E-6");
    postEvent(raw, sign(raw), "1");
    assertThat(invoice.getStatus()).isEqualTo("MATCH_PENDING");
    verify(repo, times(0)).save(any());
  }
}
