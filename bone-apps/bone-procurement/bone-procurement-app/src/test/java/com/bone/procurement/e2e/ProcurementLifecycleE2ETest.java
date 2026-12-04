package com.bone.procurement.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import com.bone.core.security.jwt.JwtTokenService;
import com.bone.procurement.transaction.domain.port.VendorQueryPort;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

/**
 * 智能采购端到端联调：完整启动 Spring 上下文（连本地 MySQL 独立库 {@code bone_proc_e2e}），经真实 Controller → Application →
 * Domain → Repository → DB 跑通主链路。
 *
 * <p>覆盖：目录合并请购 → 提交 → 审批自动下单 → 下单 → 收货；合同价格清单多版本；权限考试与品类认证；寻源过程操作。
 *
 * <p>独立库由 {@code bone-init.sql} 灌入（仅替换库名为 {@code bone_proc_e2e}），避免污染开发库 {@code bone}。
 * 本测试<b>仅在本地联调环境运行</b>：需显式开启（{@code -De2e.local=true} 或环境变量 {@code E2E_LOCAL=on/1}） 且本地 MySQL
 * 可达，否则由 {@link LocalE2EEnvironment} 在上下文加载前干净跳过。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ExtendWith(LocalE2EEnvironment.class)
@Import(ProcurementLifecycleE2ETest.E2EConfig.class)
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:mysql://127.0.0.1:3306/bone_proc_e2e?useUnicode=true&characterEncoding=utf8&serverTimezone=UTC",
      "spring.datasource.username=root",
      "spring.datasource.password=mysql123",
      "bone.procurement.transaction.enabled=true",
      "bone.procurement.fulfillment.enabled=true",
      "bone.procurement.default-tax-code-version=VAT-E2E",
      "bone.iam.jwt.secret-key=dev-only-secret-key-minimum-32-bytes-long"
    })
@DisplayName("智能采购端到端联调")
class ProcurementLifecycleE2ETest {

  private static final long TENANT = 0L;
  private static final long USER_ID = 9001L;
  private static final List<String> PERMISSIONS =
      List.of(
          "procurement:catalog:write",
          "procurement:catalog:read",
          "procurement:requisition:write",
          "procurement:requisition:read",
          "procurement:purchase-order:write",
          "procurement:purchase-order:read",
          "procurement:fulfillment:write",
          "procurement:fulfillment:read",
          "procurement:contract:review:write",
          "procurement:contract:review:read",
          "procurement:sourcing-project:write",
          "procurement:rfx:approve",
          "procurement:qualification:write",
          "procurement:qualification:read");

  @Autowired private TestRestTemplate rest;
  @Autowired private JwtTokenService jwtTokenService;
  @Autowired private ObjectMapper objectMapper;

  @Test
  @DisplayName("目录合并请购 → 审批自动下单 → 下单 → 收货")
  void catalogToReceipt() throws Exception {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    String catalogId = "CAT-E2E-" + suffix;
    String itemId = "ITEM-E2E-" + suffix;

    JsonNode created =
        post(
            "/api/v1/procurement/catalog/items",
            """
            {"tenantId":%d,"catalogId":"%s","itemId":"%s","itemName":"E2E 目录物料","unit":"PCS",
             "unitPrice":100.00,"currency":"CNY","vendorPartyId":"SUP-E2E","categoryId":"CAT-E2E",
             "effectiveFrom":"%s","effectiveTo":"%s","active":true}
            """
                .formatted(
                    TENANT,
                    catalogId,
                    itemId,
                    Instant.now().minus(1, ChronoUnit.DAYS),
                    Instant.now().plus(30, ChronoUnit.DAYS)));
    assertThat(created.path("itemId").asText()).isEqualTo(itemId);

    JsonNode pr =
        post(
            "/api/v1/procurement/catalog/merged-requisitions",
            """
            {"tenantId":%d,"orgId":1,"legalEntityId":1,"requesterId":9002,"purpose":"E2E 合并请购","assetFlag":false,
             "currency":"CNY","catalogLines":[{"catalogId":"%s","itemId":"%s","quantity":2}]}
            """
                .formatted(TENANT, catalogId, itemId));
    String prNo = pr.path("prNo").asText();
    assertThat(prNo).startsWith("PR-");

    JsonNode submitted =
        post("/api/v1/procurement/requisitions/" + prNo + "/submit?tenantId=" + TENANT, null);
    assertThat(submitted.path("status").asText()).isEqualTo("SUBMITTED");

    JsonNode approved =
        post("/api/v1/procurement/requisitions/" + prNo + "/approve?tenantId=" + TENANT, null);
    assertThat(approved.path("status").asText()).isEqualTo("CONVERTED");

    JsonNode poPage =
        get("/api/v1/procurement/purchase-orders?tenantId=" + TENANT + "&page=1&size=50");
    JsonNode po =
        firstWhere(poPage.path("records"), "prNo", prNo)
            .orElseThrow(() -> new AssertionError("审批后未自动生成采购订单：" + poPage));
    String poNo = po.path("poNo").asText();
    assertThat(poNo).startsWith("PO-");

    JsonNode submittedPo =
        post("/api/v1/procurement/purchase-orders/" + poNo + "/submit?tenantId=" + TENANT, null);
    assertThat(submittedPo.path("status").asText()).isEqualTo("SUBMITTED");

    JsonNode approvedPo =
        post("/api/v1/procurement/purchase-orders/" + poNo + "/approve?tenantId=" + TENANT, null);
    assertThat(approvedPo.path("status").asText()).isEqualTo("APPROVED");

    JsonNode sent =
        post("/api/v1/procurement/purchase-orders/" + poNo + "/send?tenantId=" + TENANT, null);
    assertThat(sent.path("status").asText()).isEqualTo("SENT");

    JsonNode lines =
        get("/api/v1/procurement/purchase-orders/" + poNo + "/lines?tenantId=" + TENANT);
    JsonNode line = lines.get(0);
    int lineNo = line.path("lineNo").asInt();
    String receiptNo = "GR-E2E-" + suffix;

    JsonNode receipt =
        post(
            "/api/v1/procurement/goods-receipts",
            """
            {"tenantId":%d,"receiptNo":"%s","poNo":"%s","receivedBy":"e2e-receiver",
             "lines":[{"poLineNo":%d,"itemId":"%s","qty":2}]}
            """
                .formatted(TENANT, receiptNo, poNo, lineNo, itemId));
    assertThat(receipt.path("receiptNo").asText()).isEqualTo(receiptNo);

    JsonNode poDetail = get("/api/v1/procurement/purchase-orders/" + poNo + "?tenantId=" + TENANT);
    assertThat(poDetail.path("receivedAmount").decimalValue()).isPositive();
  }

  @Test
  @DisplayName("合同价格清单多版本 → 再次报价追加条目")
  void contractPriceVersions() throws Exception {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    String contractNo =
        post(
                "/api/v1/procurement/contracts",
                """
                {"tenantId":%d,"orgId":1,"vendorPartyId":"SUP-E2E","legalEntityId":1,
                 "contractType":"FRAMEWORK","currency":"CNY","totalAmount":10000.00,
                 "validFrom":"2026-01-01","validTo":"2027-12-31","sourceNo":"E2E-%s",
                 "priceItems":[{"itemId":"ITEM-E2E-%s","itemName":"E2E 合同物料","unit":"PCS",
                   "unitPrice":100.00,"taxRate":0.13,"validFrom":"2026-01-01","validTo":"2026-12-31","minQty":1}]}
                """
                    .formatted(TENANT, suffix, suffix))
            .path("contractNo")
            .asText();
    assertThat(contractNo).startsWith("CT-");

    JsonNode activated =
        post("/api/v1/procurement/contracts/" + contractNo + "/activate?tenantId=" + TENANT, null);
    assertThat(activated.path("status").asText()).isEqualTo("ACTIVE");

    post(
        "/api/v1/procurement/contracts/" + contractNo + "/price-items?tenantId=" + TENANT,
        """
        {"itemId":"ITEM-E2E-%s","itemName":"E2E 合同物料","unit":"PCS","unitPrice":95.00,
         "taxRate":0.13,"validFrom":"2027-01-01","validTo":"2027-12-31","minQty":1}
        """
            .formatted(suffix));

    JsonNode items =
        get("/api/v1/procurement/contracts/" + contractNo + "/price-items?tenantId=" + TENANT);
    assertThat(items.size()).isEqualTo(2);
  }

  @Test
  @DisplayName("权限考试 → 自动阅卷 → 资格判定；品类认证 → 准入校验")
  void competenceAndCategoryCert() throws Exception {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    String examNo = "EX-E2E-" + suffix;
    post(
        "/api/v1/procurement/permission-exams",
        """
        {"tenantId":%d,"examNo":"%s","roleKey":"buyer","categoryId":"CAT-E2E","title":"E2E 权限考试",
         "questionsJson":"[{\\"question\\":\\"Q1\\",\\"options\\":[\\"a\\",\\"b\\"],\\"correctIndex\\":0},{\\"question\\":\\"Q2\\",\\"options\\":[\\"a\\",\\"b\\"],\\"correctIndex\\":1}]",
         "passScore":60}
        """
            .formatted(TENANT, examNo));

    post("/api/v1/procurement/permission-exams/" + examNo + "/publish", "{\"tenantId\":0}");

    JsonNode attempt =
        post(
            "/api/v1/procurement/exam-attempts",
            """
            {"tenantId":%d,"attemptNo":"ATT-E2E-%s","examNo":"%s","userId":%d,"answersJson":"[0,1]"}
            """
                .formatted(TENANT, suffix, examNo, USER_ID));
    assertThat(attempt.path("score").asInt()).isEqualTo(100);
    assertThat(attempt.path("passed").asBoolean()).isTrue();

    JsonNode qualified =
        get(
            "/api/v1/procurement/competence/qualified?tenantId=%d&userId=%d&roleKey=buyer&categoryId=CAT-E2E"
                .formatted(TENANT, USER_ID));
    assertThat(qualified.asBoolean()).isTrue();

    post(
        "/api/v1/procurement/supplier-category-certs",
        """
        {"tenantId":%d,"supplierId":"SUP-E2E","categoryId":"CAT-E2E-%s","certNo":"CERT-E2E-%s",
         "expiresAt":"%s"}
        """
            .formatted(TENANT, suffix, suffix, Instant.now().plus(30, ChronoUnit.DAYS)));
    JsonNode certified =
        get(
            "/api/v1/procurement/supplier-category-certs/check?tenantId=%d&supplierId=SUP-E2E&categoryId=CAT-E2E-%s"
                .formatted(TENANT, suffix));
    assertThat(certified.asBoolean()).isTrue();
  }

  @Test
  @DisplayName("寻源：建项目 → 发布 → 顺延截止 → 新一轮 → 转移负责人")
  void sourcingProcessOps() throws Exception {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    String projectNo = "SP-E2E-" + suffix;
    String rfxNo = "RFX-E2E-" + suffix;
    String dueAt = new Date(System.currentTimeMillis() + 3600_000L).toInstant().toString();

    post(
        "/api/v1/procurement/sourcing-projects",
        """
        {"tenantId":%d,"projectNo":"%s","categoryId":"CAT-E2E","budgetAmount":50000.00,
         "currency":"CNY","strategy":"COMPETITIVE","ownerId":"9001","rfxNo":"%s","rfxType":"RFQ",
         "dueAt":"%s"}
        """
            .formatted(TENANT, projectNo, rfxNo, dueAt));

    Date parsedDue = objectMapper.readValue("\"" + dueAt + "\"", Date.class);
    assertThat(parsedDue).as("dueAt 必须被解析为未来时间，实际 %s", parsedDue).isAfter(new Date());

    post("/api/v1/procurement/rfx/" + rfxNo + "/publish", "{\"tenantId\":0}");

    String extended = new Date(System.currentTimeMillis() + 7200_000L).toInstant().toString();
    JsonNode newDue =
        post(
            "/api/v1/procurement/rfx/" + rfxNo + "/due-at",
            """
            {"tenantId":%d,"dueAt":"%s"}
            """
                .formatted(TENANT, extended));
    assertThat(newDue.asText()).isNotBlank();

    String round2 = "RFX-E2E-" + suffix + "-R2";
    JsonNode round2No =
        post(
            "/api/v1/procurement/rfx/" + rfxNo + "/new-round",
            """
            {"tenantId":%d,"newRfxNo":"%s","rfxType":"RFQ","dueAt":"%s"}
            """
                .formatted(TENANT, round2, extended));
    assertThat(round2No.path("rfxNo").asText()).isEqualTo(round2);

    post(
        "/api/v1/procurement/sourcing-projects/" + projectNo + "/transfer",
        """
        {"tenantId":%d,"newOwner":"buyer-e2e-2"}
        """.formatted(TENANT));
  }

  // ---------- HTTP helpers ----------

  private JsonNode post(String path, String body) throws Exception {
    ResponseEntity<String> resp =
        rest.exchange(
            path,
            HttpMethod.POST,
            new HttpEntity<>(body == null ? "{}" : body, authHeaders()),
            String.class);
    return data(resp);
  }

  private JsonNode get(String path) throws Exception {
    ResponseEntity<String> resp =
        rest.exchange(path, HttpMethod.GET, new HttpEntity<>(authHeaders()), String.class);
    return data(resp);
  }

  private HttpHeaders authHeaders() {
    String token = jwtTokenService.generateToken(USER_ID, "e2e-operator", TENANT, PERMISSIONS);
    HttpHeaders headers = new HttpHeaders();
    headers.setBearerAuth(token);
    headers.set("X-Tenant-Id", String.valueOf(TENANT));
    headers.setContentType(MediaType.APPLICATION_JSON);
    return headers;
  }

  private JsonNode data(ResponseEntity<String> resp) throws Exception {
    assertThat(resp.getStatusCode().is2xxSuccessful())
        .as("HTTP 2xx，实际 %s，body=%s", resp.getStatusCode(), resp.getBody())
        .isTrue();
    JsonNode root = objectMapper.readTree(resp.getBody());
    JsonNode data = root.path("data");
    return data.isMissingNode() ? root : data;
  }

  private static java.util.Optional<JsonNode> firstWhere(
      JsonNode array, String field, String value) {
    for (JsonNode node : array) {
      if (value.equals(node.path(field).asText())) {
        return java.util.Optional.of(node);
      }
    }
    return java.util.Optional.empty();
  }

  /** E2E 专用装配：采购域不引入 masterdata，供应商资格用端口替身固定为 ACTIVE_VENDOR。 */
  @TestConfiguration
  static class E2EConfig {

    @Bean
    @Primary
    VendorQueryPort e2eVendorQueryPort() {
      return (tenantId, partyId) ->
          Optional.of(new VendorQueryPort.VendorSnapshot(partyId, "ACTIVE_VENDOR", null));
    }
  }
}
