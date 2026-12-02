package com.bone.claim.adapter.web.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import lombok.Data;

/**
 * 干系人扩展信息补录请求（只补登记，不改实名）。
 *
 * <p><b>刻意不接受这些字段</b>：{@code personIdHash} / {@code nameMasked} / {@code role} / {@code bankRef} /
 * {@code relation}（旧单列）。实名与角色是签收/受理链路的业务事实，允许覆盖等于允许把 A 的份额挂到 B 身上；领款账户另有受控链路。本请求只登记「关系三视角 / 受益份额 /
 * 对公主体」三类扩展信息。
 *
 * <p><b>未知字段不静默吞</b>：沿用 {@link AppendCaseReq} 的做法用 {@link
 * com.fasterxml.jackson.annotation.JsonAnySetter} 捕获，命中禁改字段即 400，避免调用方以为改成功了。
 */
@Data
@Schema(description = "干系人扩展信息补录（实名/角色/账户不可改）")
public class StakeholderProfileReq {

  private static final java.util.Set<String> FORBIDDEN_KEYS =
      java.util.Set.of(
          "personIdHash", "nameMasked", "role", "bankRef", "relation", "tenantId", "claimId", "id");

  private final java.util.Map<String, Object> unexpected = new java.util.LinkedHashMap<>();

  @Schema(description = "与出险人关系（妻子/配偶归一为配偶；空=未登记）")
  private String relationToInsured;

  @Schema(description = "与主被保人/申请人关系")
  private String relationToApplicant;

  @Schema(description = "与受益人关系")
  private String relationToBeneficiary;

  @Schema(description = "受益份额百分比（0..100，两位小数；null=未登记）。只记录合同权利，不触发分账")
  private BigDecimal benefitPercentage;

  @Schema(description = "关联受益行ID（同一案件另一受益人；null=不关联）")
  private Long relatedBenefitId;

  @Schema(description = "主体类型（person/company；空=未登记）")
  private String businessType;

  @Schema(description = "企业名称（对公必填）")
  private String businessName;

  @Schema(description = "统一社会信用代码（对公必填）")
  private String businessLicenseNo;

  @Schema(description = "法定代表人（对公可空）")
  private String businessLegalPerson;

  /** 禁改字段出现在请求体里即拒绝，不静默忽略。 */
  public boolean hasForbiddenKeys() {
    return unexpected.keySet().stream().anyMatch(FORBIDDEN_KEYS::contains);
  }

  @com.fasterxml.jackson.annotation.JsonAnySetter
  public void captureUnexpected(String key, Object value) {
    unexpected.put(key, value);
  }
}
