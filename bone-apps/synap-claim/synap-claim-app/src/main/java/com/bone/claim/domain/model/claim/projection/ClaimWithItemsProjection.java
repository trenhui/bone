package com.bone.claim.domain.model.claim.projection;

import com.bone.claim.common.DisplayMask;
import com.bone.claim.domain.model.claim.valueobject.ClaimStatus;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 赔案 + 明细扁平投影（SQL 每明细一行）。
 *
 * <p>{@code findById} 不回填聚合内集合（SDK 语义），明细一律经本投影获取——与 blueprint Order 同款纪律。
 *
 * <p><b>为什么是可变 POJO 而不是 record</b>：SDK 的行映射（{@code SmartRowMapper}）先调 {@code
 * BeanUtils.instantiateClass(Class)} 建实例、再按列名反射写字段，即<strong>必须有无参构造且字段可写</strong>。 record
 * 只有全参规范构造、字段 final，实测直接抛 {@code Failed to instantiate} / {@code wrong number of arguments: 0
 * expected: 37}（2026-10-25 联调）。字段名按 SDK 的 camelCase→snake_case 规则与列标签对齐（{@code claimId}↔ {@code
 * claim_id}、{@code itemValidAmount}↔{@code item_valid_amount}），无需逐个写 {@code @Column}。
 *
 * <p>{@code @AllArgsConstructor} 仅服务单测夹具的整行构造；运行时由 SDK 走无参构造。{@code externalStatus} 不是数据库列，故不设字段，由
 * {@link ClaimStatus#toExternal()} 派生。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ClaimWithItemsProjection {

  private Long claimId;
  private String claimNo;

  /**
   * 所属报案 id 与报案号（{@code t_claim_report}，1:0..N 的反向可见性）。
   *
   * <p><b>为什么详情要带报案号</b>：客服受理的是「一次事故告知」，后续所有赔付都挂在同一报案下。 只给赔案号，客服无法回答「这次事故一共赔了几笔」；两个编号的口径不同，不能互相推导。
   */
  private Long reportId;

  private String reportNo;
  private String policyNo;
  private Long planId;
  private String insuredIdHash;

  /**
   * PIPL 单独同意记录号（{@code t_claim_case.consent_record_id}；未登记为 {@code null}）。
   *
   * <p><b>为什么详情里要带出来</b>：同意留痕的价值只在"能被查"时才成立——合规抽查、DSAR 查阅（第 45 条）都要 看到这笔案子的处理依据是哪个同意记录。只写不读等于没留痕。
   */
  private String consentRecordId;

  /** 同意撤回标记（{@code t_claim_case.consent_withdrawn_flag}；0 未撤回 / 1 已撤回）。 */
  private int consentWithdrawnFlag;

  private String claimType;
  private String status;
  private String stage;
  private int hangUpStatus;
  private String invoiceCode;
  private String invoiceNo;
  private java.time.Instant outInsureTime;
  private String sourceChannel;
  private String sourceSystem;
  private BigDecimal claimAmount;
  private BigDecimal approvedAmount;
  private String firstReviewerId;
  private String secondReviewerId;
  private String rejectComment;
  private String rejectType;
  private String planVersion;
  private java.time.Instant createdAt;

  // ---- SLA 物化列（t_claim_case_sla，1:1；未物化时四列均为 null）----
  /**
   * 内部作业 SLA 截止（读模型 {@code t_claim_case_sla.sla_due_at}）。
   *
   * <p><b>为什么要从读模型带出来</b>：此前案件详情与工作台都拿不到 SLA，前端只能写「后端未提供」； 而 SLA 是排班、超时升级、监管时限的基础事实。数据源是每 20
   * 分钟物化的读模型，不是前端临时估算—— 未物化必须显示「未物化」，不得用创建时间 + 拍脑袋工时倒推。
   */
  private java.time.Instant slaDueAt;

  /** 法定时限截止（自然日，不可放宽；{@code t_claim_case_sla.legal_due_at}）。 */
  private java.time.Instant legalDueAt;

  /** 剩余工作小时（工作日口径、已扣挂起占用、下限 0；{@code t_claim_case_sla.remaining_work_hours}）。 */
  private BigDecimal remainingWorkHours;

  /** SLA 物化时间（{@code t_claim_case_sla.last_refresh_at}）：让读侧能判断「这组数字有多新」。 */
  private java.time.Instant slaRefreshedAt;

  // ---- 明细列（无明细行为 null）----
  private Long itemId;
  private String itemName;
  private String itemCode;
  private String itemCategory;

  /**
   * 费用类别编码（{@code t_claim_item.fee_code}，取值见 {@code t_ref_fee_category}）。
   *
   * <p><b>与 {@code itemCategory}（DRUG/SERVICE/EXAM/MATERIAL）不是一回事</b>：后者是"项目类型"四分类，
   * 前者是收费类别（床位费/检查费/手术费…十类），责任费用规则的差异化维度是后者。缺省空串 = 未分类， 引擎按责任统一比例算并落诊断，不按粗类目猜类别。
   */
  private String itemFeeCode;

  private BigDecimal itemQuantity;
  private BigDecimal itemUnitPrice;
  private BigDecimal itemAmount;
  private String itemSocialFlag;
  private String itemMedicalType;
  private BigDecimal itemPoolingAmount;
  private BigDecimal itemSelfPay1;
  private BigDecimal itemSelfPay2;
  private BigDecimal itemSelfPayC;

  /** 第三方已赔付（社保统筹之外：商保/公账/其他基金）。理算的"不可获利"护栏依赖此列。 */
  private BigDecimal itemThirdPartyPaid;

  private BigDecimal itemValidAmount;
  private BigDecimal itemInvalidAmount;

  // ---- 「次」分组维度（V1 §7.3；发票级三列一案一值，科室为行级）----
  /**
   * 发票开票日期（<b>发票级</b>：一赔案一发票，故案内恒定）。
   *
   * <p>历史案件为 {@code null}——不得用 {@code outInsureTime} 顶替：出险日与开票日可以不同， 顶替会让"同日"分组按错误日期切分，且错误不可见。
   */
  private java.time.LocalDate invoiceDate;

  /** 医院编码（发票级；按编码而非名称比对，名称可改、编码是身份）。 */
  private String hospitalCode;

  /** 病种/诊断编码（发票级；一次就诊一个主要诊断）。 */
  private String diagnosisCode;

  /** 就诊科室（<b>行级</b>：一张发票可跨科室，这是"同院同科室"档唯一能拆分的维度）。 */
  private String itemDepartment;

  /** 内部关联读真实证件号；对外 JSON 只输出掩码值，明文不出后端。 */
  @JsonIgnore
  public String getInsuredIdHash() {
    return insuredIdHash;
  }

  @JsonProperty("insuredIdHash")
  public String maskedInsuredIdHash() {
    return DisplayMask.idNo(insuredIdHash);
  }

  /** 对外状态码（pk-tpa 口径）；{@code status} 非枚举名时返回 null，不抛异常污染读链路。 */
  @JsonProperty("externalStatus")
  public String externalStatus() {
    if (status == null) {
      return null;
    }
    try {
      return ClaimStatus.valueOf(status).toExternal();
    } catch (IllegalArgumentException ex) {
      return null;
    }
  }

  /**
   * 当前环节责任岗位（读侧派生，不落库、非具体处理人）。
   *
   * <p>映射真源在 {@link ClaimStatus#ownerRole()}；status 非枚举名时返回 null，与 {@link #externalStatus()} 同样的
   * fail-soft 口径——异常数据不应污染读链路，前端据此降级为「待分配」。
   */
  @JsonProperty("currentOwnerRole")
  public String currentOwnerRole() {
    if (status == null) {
      return null;
    }
    try {
      return ClaimStatus.valueOf(status).ownerRole().name();
    } catch (IllegalArgumentException ex) {
      return null;
    }
  }
}
