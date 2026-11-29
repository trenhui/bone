package com.bone.claim.application;

import com.bone.claim.common.ClaimErrorCodes;
import com.bone.claim.common.ClaimErrors;
import com.bone.claim.domain.model.evidence.EvidenceFactPolicy;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 影像作业台元数据的 JSON 归并器。
 *
 * <p>所有状态都追加在 {@code extracted_json} 的 {@code workbench} 键下，保留既有 {@code fields}/{@code complete}
 * 等解析事实， 不新增数据库列。写入一律 fail-closed：坏 JSON、越权保留键、超长值都拒绝，绝不静默覆盖解析结果。
 *
 * <p>调用方负责在同一事务内保存聚合与本类产出的新 JSON；这里只做纯函数式归并，方便单测钉住行为。
 */
public final class EvidenceWorkbenchJson {

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final String WORKBENCH = "workbench";
  private static final String FIELDS = "fields";
  private static final String INTERNAL_KEY = "workbench";
  private static final int MAX_CODE_LENGTH = 64;
  private static final int MAX_VALUE_LENGTH = 200;
  private static final int MAX_HISTORY = 20;

  private EvidenceWorkbenchJson() {}

  /** 只读视图：坏 JSON 返回空视图，列表端点不能被作业台元数据拖垮。 */
  public static Map<String, Object> view(String extractedJson) {
    Map<String, Object> root = readOrNull(extractedJson);
    if (root == null) {
      return Map.of();
    }
    Object workbench = root.get(WORKBENCH);
    return workbench instanceof Map<?, ?> map ? castMap(map) : Map.of();
  }

  /**
   * 增量 diff：只覆盖请求给出的字段，未给出的字段原样保留。
   *
   * <p>字段码按 {@link EvidenceFactPolicy#normalizeCode(String)} 归一匹配，避免 {@code invoice_no} 与 {@code
   * invoiceNo} 被当成两个字段；新字段才追加，且带 {@code manual@workbench} 来源，不冒充机器解析。
   */
  public static String applyDiff(
      String extractedJson,
      Map<String, String> changes,
      String reasonCode,
      String operatorId,
      Instant at) {
    if (changes == null || changes.isEmpty() || isBlank(reasonCode) || isBlank(operatorId)) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_DIFF_INVALID, "变更、原因码或操作人为空");
    }
    for (Map.Entry<String, String> change : changes.entrySet()) {
      String normalized = EvidenceFactPolicy.normalizeCode(change.getKey());
      if (normalized.isEmpty()
          || normalized.length() > MAX_CODE_LENGTH
          || INTERNAL_KEY.equals(normalized)) {
        throw ClaimErrors.of(
            ClaimErrorCodes.CLAIM_EVIDENCE_DIFF_INVALID, "字段码非法: " + change.getKey());
      }
      if (change.getValue() == null || change.getValue().length() > MAX_VALUE_LENGTH) {
        throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_DIFF_INVALID, "字段值非法: " + normalized);
      }
    }

    Map<String, Object> root = read(extractedJson);
    List<Object> fields = fieldsOf(root);
    List<String> changed = new ArrayList<>();
    for (Map.Entry<String, String> change : changes.entrySet()) {
      String normalized = EvidenceFactPolicy.normalizeCode(change.getKey());
      boolean found = false;
      for (Object raw : fields) {
        if (!(raw instanceof Map<?, ?> candidate)) {
          continue;
        }
        Object code = candidate.get("code");
        if (code != null && normalized.equals(EvidenceFactPolicy.normalizeCode(code.toString()))) {
          Map<String, Object> field = castMap(candidate);
          field.put("value", change.getValue());
          field.put("source", "manual");
          found = true;
          break;
        }
      }
      if (!found) {
        Map<String, Object> field = new LinkedHashMap<>();
        field.put("code", change.getKey().trim());
        field.put("value", change.getValue());
        field.put("evidenceRef", "manual@workbench");
        field.put("source", "manual");
        fields.add(field);
      }
      changed.add(normalized);
    }
    root.put(FIELDS, fields);

    Map<String, Object> workbench = workbenchOf(root);
    Map<String, Object> lastDiff = new LinkedHashMap<>();
    lastDiff.put("fields", changed);
    lastDiff.put("reasonCode", reasonCode);
    lastDiff.put("operatorId", operatorId);
    lastDiff.put("at", at.toString());
    workbench.put("lastDiff", lastDiff);
    appendHistory(workbench, "DIFF_SAVED", reasonCode, operatorId, at);
    return write(root);
  }

  /** 发票绑定：票号从目标发票材料的解析字段读取；没有就是空串，绝不臆造票号。 */
  public static String bindInvoice(
      String extractedJson,
      String invoiceExtractedJson,
      long invoiceEvidenceId,
      String reasonCode,
      String operatorId,
      Instant at) {
    if (isBlank(reasonCode) || isBlank(operatorId)) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED, "绑定原因码或操作人为空");
    }
    Map<String, Object> root = read(extractedJson);
    Map<String, Object> workbench = workbenchOf(root);
    Map<String, Object> binding = new LinkedHashMap<>();
    Map<String, Object> invoiceRoot = readOrNull(invoiceExtractedJson);
    if (invoiceRoot == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_WORKFLOW_REJECTED, "目标发票解析结果不是合法对象 JSON");
    }
    binding.put("evidenceId", invoiceEvidenceId);
    binding.put("invoiceCode", fieldValue(invoiceRoot, "invoice_code"));
    binding.put("invoiceNo", fieldValue(invoiceRoot, "invoice_no"));
    binding.put("reasonCode", reasonCode);
    binding.put("operatorId", operatorId);
    binding.put("at", at.toString());
    workbench.put("invoiceBinding", binding);
    appendHistory(workbench, "INVOICE_BOUND", reasonCode, operatorId, at);
    return write(root);
  }

  /** 批量推送状态：锁定后仍可写，作为投递台账的业务侧镜像。 */
  public static String markPush(
      String extractedJson, String batchId, String reasonCode, String operatorId, Instant at) {
    Map<String, Object> root = read(extractedJson);
    Map<String, Object> workbench = workbenchOf(root);
    Map<String, Object> push = new LinkedHashMap<>();
    push.put("batchId", batchId);
    push.put("status", "QUEUED");
    push.put("reasonCode", reasonCode);
    push.put("operatorId", operatorId);
    push.put("at", at.toString());
    workbench.put("push", push);
    appendHistory(workbench, "PUSH_QUEUED", reasonCode, operatorId, at);
    return write(root);
  }

  /** 批量 OCR 请求留痕：解析结果本身由感知层写回，这里只记录批次归因。 */
  public static String markOcr(
      String extractedJson,
      String batchId,
      boolean success,
      String reason,
      String reasonCode,
      String operatorId,
      Instant at) {
    Map<String, Object> root = read(extractedJson);
    Map<String, Object> workbench = workbenchOf(root);
    Map<String, Object> ocrBatch = new LinkedHashMap<>();
    ocrBatch.put("batchId", batchId);
    ocrBatch.put("status", success ? "SUCCEEDED" : "FAILED");
    ocrBatch.put("reason", reason == null ? "" : reason);
    ocrBatch.put("reasonCode", reasonCode);
    ocrBatch.put("operatorId", operatorId);
    ocrBatch.put("at", at.toString());
    workbench.put("ocrBatch", ocrBatch);
    appendHistory(
        workbench,
        success ? "OCR_BATCH_SUCCEEDED" : "OCR_BATCH_FAILED",
        reasonCode,
        operatorId,
        at);
    return write(root);
  }

  /** 感知层回填时保留旧 workbench：OCR/LLM 回调不得抹掉人工 diff 与绑定留痕。 */
  public static String preserveWorkbench(String oldJson, String newJson) {
    if (newJson == null || newJson.isBlank()) {
      return oldJson == null ? "" : oldJson;
    }
    Map<String, Object> oldRoot = readOrNull(oldJson);
    Object oldWorkbench = oldRoot == null ? null : oldRoot.get(WORKBENCH);
    if (oldWorkbench == null) {
      return newJson;
    }
    Map<String, Object> newRoot = readOrNull(newJson);
    if (newRoot == null) {
      return newJson;
    }
    newRoot.put(WORKBENCH, oldWorkbench);
    return write(newRoot);
  }

  /** 从解析字段或既有顶层键读取票号；不存在返回空串。 */
  private static String fieldValue(Map<String, Object> root, String code) {
    Object direct = root.get(code);
    if (direct != null && !direct.toString().isBlank()) {
      return direct.toString().trim();
    }
    for (Object raw : fieldsOf(root)) {
      if (!(raw instanceof Map<?, ?> candidate)) {
        continue;
      }
      Object fieldCode = candidate.get("code");
      if (fieldCode != null
          && EvidenceFactPolicy.normalizeCode(code)
              .equals(EvidenceFactPolicy.normalizeCode(fieldCode.toString()))) {
        Object value = candidate.get("value");
        return value == null ? "" : value.toString().trim();
      }
    }
    return "";
  }

  private static Map<String, Object> read(String extractedJson) {
    Map<String, Object> root = readOrNull(extractedJson);
    if (root == null) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_DIFF_INVALID, "解析结果不是合法对象 JSON");
    }
    return root;
  }

  private static Map<String, Object> readOrNull(String extractedJson) {
    if (extractedJson == null || extractedJson.isBlank()) {
      return new LinkedHashMap<>();
    }
    try {
      JsonNode node = MAPPER.readTree(extractedJson);
      if (node == null || !node.isObject()) {
        return null;
      }
      return MAPPER.convertValue(node, new TypeReference<LinkedHashMap<String, Object>>() {});
    } catch (JsonProcessingException ex) {
      return null;
    }
  }

  private static String write(Map<String, Object> root) {
    try {
      return MAPPER.writeValueAsString(root);
    } catch (JsonProcessingException ex) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_DIFF_INVALID, "作业台 JSON 序列化失败");
    }
  }

  private static List<Object> fieldsOf(Map<String, Object> root) {
    Object fields = root.get(FIELDS);
    if (fields == null) {
      List<Object> created = new ArrayList<>();
      root.put(FIELDS, created);
      return created;
    }
    if (!(fields instanceof List<?> list)) {
      throw ClaimErrors.of(ClaimErrorCodes.CLAIM_EVIDENCE_DIFF_INVALID, "fields 不是数组");
    }
    return new ArrayList<>(list);
  }

  private static Map<String, Object> workbenchOf(Map<String, Object> root) {
    Object workbench = root.get(WORKBENCH);
    if (workbench instanceof Map<?, ?> map) {
      Map<String, Object> typed = castMap(map);
      root.put(WORKBENCH, typed);
      return typed;
    }
    Map<String, Object> created = new LinkedHashMap<>();
    root.put(WORKBENCH, created);
    return created;
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> castMap(Map<?, ?> source) {
    return (Map<String, Object>) source;
  }

  private static void appendHistory(
      Map<String, Object> workbench, String op, String reasonCode, String operatorId, Instant at) {
    Object rawHistory = workbench.get("history");
    List<Object> history =
        rawHistory instanceof List<?> list ? new ArrayList<>(list) : new ArrayList<>();
    Map<String, Object> entry = new LinkedHashMap<>();
    entry.put("op", op);
    entry.put("reasonCode", reasonCode);
    entry.put("operatorId", operatorId);
    entry.put("at", at.toString());
    history.add(entry);
    while (history.size() > MAX_HISTORY) {
      history.remove(0);
    }
    workbench.put("history", history);
  }

  private static boolean isBlank(String value) {
    return value == null || value.isBlank();
  }
}
