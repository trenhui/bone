package com.bone.claim.adapter.web.dto.request;

import com.bone.claim.domain.model.claim.valueobject.ItemCategory;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** 报案提交请求（员工端 / 存量旁路 sync 共用）。 */
@Schema(description = "报案提交请求")
public record SubmitClaimReq(
    @Schema(
            description =
                "平台保单号（t_claim_policy.policy_no）。与 insurerPolicyNo 二者至少填一个；"
                    + "两者都填时以本字段为准，保司号作为交叉校验（不一致即拒收 422）")
        String policyNo,
    @Schema(
            description =
                "保司侧保单号（t_claim_policy.insurer_policy_no，§16-2）。用于只拿得到保司自己保单号的渠道；"
                    + "该号不唯一，命中多张可用保单且无法按被保人收敛时返回 422 SC_CLAIM_POLICY_AMBIGUOUS，"
                    + "需改传平台保单号")
        String insurerPolicyNo,
    @Schema(description = "计划ID", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "计划ID不能为空")
        Long planId,
    @Schema(
            description =
                "旧渠道兼容字段：服务端派生开关关闭时作为被保人标识传入；开启后退化为一致性校验位，"
                    + "权威值由 ServerDerivedInsuredIdHash 按已验签登录主体查绑定表得到，客户端不得声明归属。")
        String insuredIdHash,
    @Schema(
            description =
                "PIPL 单独同意记录号（上游同意流水引用）。医疗数据属敏感个人信息，PIPL 第 29 条要求单独同意；"
                    + "不传则不登记引用（存量渠道/旁路同步），但撤回同意后本模块一律拒绝继续处理")
        String consentRecordId,
    @Schema(description = "险种（一期仅 OUTPATIENT）", defaultValue = "OUTPATIENT") String claimType,
    @Schema(description = "发票代码") String invoiceCode,
    @Schema(description = "发票号码") String invoiceNo,
    @Schema(
            description =
                "发票开票日期（「次」分组维度）。与出险时间不同：出险日是就医发生日，开票日是结算日。"
                    + "缺省时，配置了「同日」次限额的责任仅在可证单票时才降级处理，否则转人工")
        java.time.LocalDate invoiceDate,
    @Schema(description = "医院编码（按编码比对，不按名称）") String hospitalCode,
    @Schema(description = "病种/诊断编码（一次就诊一个主要诊断）") String diagnosisCode,
    @Schema(description = "出险时间", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "出险时间不能为空")
        Instant outInsureTime,
    @Schema(description = "批次号（OSS 路径前缀/复制赔案分组；不参与报案号生成，可空）") String batchNo,
    @Schema(
            description =
                "承保主体编码（多保司映射解析维度；空 = 跳过解析走存量行为）。"
                    + "已登记保司的报案会按保司码表翻译费用类别/医院/诊断码并落标准码；"
                    + "存在未命中码值时案件将挂起待补，映射解决后自动恢复")
        String insurerCode,
    @Schema(description = "费用明细（至少一项）", requiredMode = Schema.RequiredMode.REQUIRED)
        @Valid
        @NotNull(message = "费用明细不能为空")
        @Size(min = 1, message = "至少需要一个费用明细项")
        List<@Valid ClaimItemReq> items) {

  /** 明细入参。 */
  @Schema(description = "费用明细项")
  public record ClaimItemReq(
      @Schema(description = "项目名称", requiredMode = Schema.RequiredMode.REQUIRED)
          @NotBlank(message = "明细项名称不能为空")
          String itemName,
      @Schema(description = "医保项目/药品编码（目录编码匹配唯一键）") String itemCode,
      @Schema(description = "费用类别") ItemCategory category,
      @Schema(description = "数量") @DecimalMin(value = "0", message = "数量不能为负") BigDecimal quantity,
      @Schema(description = "单价") @DecimalMin(value = "0", message = "单价不能为负") BigDecimal unitPrice,
      @Schema(description = "金额", requiredMode = Schema.RequiredMode.REQUIRED)
          @NotNull(message = "金额不能为空")
          @DecimalMin(value = "0", message = "金额不能为负")
          BigDecimal amount,
      @Schema(description = "就诊科室（行级「次」分组维度；一张发票可跨科室）") String department,
      @Schema(description = "费用类别编码（t_ref_fee_category.fee_code；床位费/检查费/手术费…空 = 未分类，按责任统一比例算）")
          String feeCode) {}
}
