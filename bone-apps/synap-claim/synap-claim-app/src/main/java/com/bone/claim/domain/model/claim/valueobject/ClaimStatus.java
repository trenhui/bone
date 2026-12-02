package com.bone.claim.domain.model.claim.valueobject;

/**
 * 案件状态（内部细粒度状态机）。
 *
 * <p><b>唯一落库表示是枚举 {@code name()}</b>（{@code t_claim_case.status}、{@code
 * appeal_record.original_status} 及一切 SQL 模板的过滤条件都按 name 写，如 {@code 'FINISHED'}）。{@link #code()} 是
 * pk-tpa-saas 体系的<b>对外桥接码</b>，只在对外集成映射处使用；两者混用会造成「按数字码过滤、行行命中不到」的静默空转。
 *
 * <p><b>对外只投影两值</b>（{@code PENDING_EVIDENCE} / {@code REVIEWING}），见 {@link #toExternal()}。
 *
 * <p>合法跃迁只允许由 {@code ClaimCase} 聚合根发起（转换表 = 工程落地版 §6.2）。
 */
public enum ClaimStatus {

  /** 草稿（未受理）。 */
  DRAFT("DRAFT", "草稿"),
  /** 已签收/受理（对外 PENDING_EVIDENCE）。 */
  ACCEPTED("7", "已签收"),
  /** 等待初审-未分配。 */
  PENDING_PRE_EXAM("10", "待初审分配"),
  /** 初审中（人工）。 */
  PRE_EXAMINING("11", "初审中"),
  /** 自动化初审中（决策图执行）。 */
  AUTO_PRE_EXAMINING("13", "自动化初审中"),
  /** 已初审（决策完成，产出 DecisionResult）。 */
  PRE_EXAMINED("12", "已初审"),
  /** 补录中（缺件/OCR，对外 PENDING_EVIDENCE）。 */
  EVIDENCE_SUBMITTING("21", "补录中"),
  /** 等待人工核赔。 */
  PENDING_ADJUST("40", "待核赔"),
  /** 人工核赔中。 */
  ADJUSTING("41", "核赔中"),
  /** 已审核（人工审核通过）。 */
  ADJUSTED("42", "已审核"),
  /** 复核中（大额 ≥1 万双人复核）。 */
  REVIEWING("44", "复核中"),
  /**
   * 独立复审待处理（43，批3 独立复审）。
   *
   * <p>与 {@link #REVIEWING}（44）、{@link #RE_REVIEW_PASSED}（46）三者并列：44 是双人复核，43 是独立复审进入待处理，46
   * 是独立复审通过。落库用 {@code name()}； {@code code()} 仅对外桥接。对外投影仍是 {@code REVIEWING}（见 {@link
   * #toExternal()}）。
   */
  RE_REVIEW_PENDING("43", "独立复审待处理"),
  /**
   * 独立复审通过（46，批3 独立复审）。
   *
   * <p>独立于 44/50：复审通过后进入本态，不再回落到双人复核或结案态，便于审计区分「双人复核通过」与「独立复审通过」。
   */
  RE_REVIEW_PASSED("46", "独立复审通过"),
  /** 已撤销/拒赔生效（终态，不回传对外枚举）。 */
  CLOSED_REJECTED("45", "已撤销/拒赔生效"),
  /** 已结案（已支付，终态）。 */
  FINISHED("50", "已结案"),
  /** 申诉中（48h 复议，对外仍投影 REVIEWING）。 */
  APPEALING("60", "申诉中");

  private final String code;
  private final String displayName;

  ClaimStatus(String code, String displayName) {
    this.code = code;
    this.displayName = displayName;
  }

  /** 对外桥接码（pk-tpa-saas 数字码体系）；<b>不是</b> DB 持久化值，落库一律用 {@link #name()}。 */
  public String code() {
    return code;
  }

  public String displayName() {
    return displayName;
  }

  /** 是否终态（不再跃迁，仅可由申诉入口进入 60）。 */
  public boolean terminal() {
    return this == CLOSED_REJECTED || this == FINISHED;
  }

  /** 材料未齐/待受理段（对外 PENDING_EVIDENCE）。 */
  public boolean pendingEvidence() {
    return this == DRAFT || this == ACCEPTED || this == EVIDENCE_SUBMITTING;
  }

  /** 已进入决策或人工审核段（对外 REVIEWING）。 */
  public boolean reviewing() {
    return !pendingEvidence() && !terminal();
  }

  /** 对外枚举两值投影（delivery/05 唯一真源；终态不回传状态枚举）。 */
  public String toExternal() {
    if (terminal()) {
      return null;
    }
    return pendingEvidence() ? "PENDING_EVIDENCE" : "REVIEWING";
  }

  /**
   * 当前环节的责任岗位（读侧派生，不落库）。
   *
   * <p>状态 → 岗位的唯一真源。审核详情页缺口表据此展示「谁负责处理」，前端不再按 status 重算一份 （前端 stageProgress 与后端 16 个状态曾出现 14 vs 16
   * 漂移，正是分散维护的反面教材）。 终态返回 {@link ClaimOwnerRole#NONE}：无在办环节可派，不臆造一个责任岗。
   */
  public ClaimOwnerRole ownerRole() {
    return switch (this) {
      case DRAFT, ACCEPTED, EVIDENCE_SUBMITTING -> ClaimOwnerRole.INTAKE;
      case PENDING_PRE_EXAM, PRE_EXAMINING, AUTO_PRE_EXAMINING, PRE_EXAMINED -> ClaimOwnerRole
          .PRE_EXAM;
      case PENDING_ADJUST, ADJUSTING, ADJUSTED -> ClaimOwnerRole.ADJUST;
      case REVIEWING, RE_REVIEW_PENDING, RE_REVIEW_PASSED -> ClaimOwnerRole.REVIEW;
      case FINISHED -> ClaimOwnerRole.FUND;
      case APPEALING -> ClaimOwnerRole.APPEAL;
      case CLOSED_REJECTED -> ClaimOwnerRole.NONE;
    };
  }

  /** DB name → 枚举（SDK String 持久化口径）。 */
  public static ClaimStatus ofName(String name) {
    for (ClaimStatus s : values()) {
      if (s.name().equals(name)) {
        return s;
      }
    }
    throw new IllegalArgumentException("未知案件状态: " + name);
  }

  public static ClaimStatus ofCode(String code) {
    for (ClaimStatus s : values()) {
      if (s.code.equals(code)) {
        return s;
      }
    }
    throw new IllegalArgumentException("未知案件状态码: " + code);
  }
}
