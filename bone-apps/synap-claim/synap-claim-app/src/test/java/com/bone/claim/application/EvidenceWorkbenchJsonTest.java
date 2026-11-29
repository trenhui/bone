package com.bone.claim.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bone.claim.common.ClaimErrorCodes;
import com.bone.core.exception.BizException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 影像作业台 JSON 归并：append-only、不改解析事实、坏输入 fail-closed。 */
class EvidenceWorkbenchJsonTest {

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final Instant AT = Instant.parse("2026-11-29T10:00:00Z");

  private static final String BASE =
      "{\"complete\":true,\"fields\":["
          + "{\"code\":\"invoice_no\",\"value\":\"12345678\",\"evidenceRef\":\"text@1:1\"},"
          + "{\"code\":\"total_amount\",\"value\":\"1062.00\",\"evidenceRef\":\"text@1:2\"}]}";

  @Test
  @DisplayName("增量 diff 只覆盖给定字段，未提交字段与 complete 标记保持原值")
  void applyDiffOnlyTouchesChangedFields() throws Exception {
    Map<String, String> changes = new LinkedHashMap<>();
    changes.put("invoiceNo", "87654321");

    String next =
        EvidenceWorkbenchJson.applyDiff(BASE, changes, "EVIDENCE_DIFF_CORRECTION", "op-1", AT);
    JsonNode root = MAPPER.readTree(next);

    assertThat(root.path("complete").asBoolean()).isTrue();
    JsonNode fields = root.path("fields");
    assertThat(fields).hasSize(2);
    assertThat(fieldValue(fields, "invoice_no")).isEqualTo("87654321");
    assertThat(fieldValue(fields, "total_amount")).isEqualTo("1062.00");
    assertThat(fields.get(0).path("evidenceRef").asText()).isEqualTo("text@1:1");
    JsonNode diff = root.path("workbench").path("lastDiff");
    assertThat(diff.path("reasonCode").asText()).isEqualTo("EVIDENCE_DIFF_CORRECTION");
    assertThat(diff.path("fields").get(0).asText()).isEqualTo("invoiceno");
    assertThat(root.path("workbench").path("history").get(0).path("op").asText())
        .isEqualTo("DIFF_SAVED");
  }

  @Test
  @DisplayName("保留键 workbench 不允许作为 diff 字段，防止覆盖审计轨迹")
  void rejectsInternalKey() {
    assertThatThrownBy(
            () ->
                EvidenceWorkbenchJson.applyDiff(
                    BASE, Map.of("workbench", "{}"), "EVIDENCE_DIFF_CORRECTION", "op-1", AT))
        .isInstanceOf(BizException.class)
        .satisfies(
            ex ->
                assertThat(((BizException) ex).getErrorCode())
                    .isEqualTo(ClaimErrorCodes.CLAIM_EVIDENCE_DIFF_INVALID));
  }

  @Test
  @DisplayName("OCR 回填保留旧 workbench，不抹掉人工 diff 与发票绑定")
  void preserveWorkbenchAcrossParse() throws Exception {
    String withWorkbench =
        EvidenceWorkbenchJson.applyDiff(
            BASE, Map.of("total_amount", "999.00"), "EVIDENCE_DIFF_SUPPLEMENT", "op-2", AT);
    String newParse = "{\"complete\":false,\"fields\":[{\"code\":\"other\",\"value\":\"x\"}]}";

    String merged = EvidenceWorkbenchJson.preserveWorkbench(withWorkbench, newParse);
    JsonNode root = MAPPER.readTree(merged);

    assertThat(root.path("complete").asBoolean()).isFalse();
    assertThat(root.path("workbench").path("lastDiff").path("operatorId").asText())
        .isEqualTo("op-2");
    assertThat(root.path("fields").get(0).path("code").asText()).isEqualTo("other");
  }

  @Test
  @DisplayName("发票绑定从目标发票 JSON 读取票号，未解析出时为空串而非编造")
  void bindInvoiceReadsTargetFacts() throws Exception {
    String bound =
        EvidenceWorkbenchJson.bindInvoice(
            BASE,
            "{\"fields\":[{\"code\":\"invoice_code\",\"value\":\"0440000123\"}]}",
            77L,
            "EVIDENCE_INVOICE_BIND",
            "op-3",
            AT);
    JsonNode binding = MAPPER.readTree(bound).path("workbench").path("invoiceBinding");

    assertThat(binding.path("evidenceId").asLong()).isEqualTo(77L);
    assertThat(binding.path("invoiceCode").asText()).isEqualTo("0440000123");
    assertThat(binding.path("invoiceNo").asText()).isEmpty();
  }

  private static String fieldValue(JsonNode fields, String code) {
    for (JsonNode field : fields) {
      if (code.equals(field.path("code").asText())) {
        return field.path("value").asText();
      }
    }
    return null;
  }
}
