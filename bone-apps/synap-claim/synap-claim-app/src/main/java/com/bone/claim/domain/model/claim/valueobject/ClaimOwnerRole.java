package com.bone.claim.domain.model.claim.valueobject;

/**
 * 当前案件环节的责任岗位（读侧口径）。
 *
 * <p>这是<b>展示派生值</b>，不是状态机事实、也不是具体处理人：具体派工在 {@code ClaimTask.assignee*} 上，由 {@code TaskAssigner}
 * 按规则分配，可未分配、可一人多岗。本枚举只回答「这个环节该哪个岗位处理」， 供审核详情页缺口表展示「谁负责」，避免前端再维护一份 status → 岗位的 switch 而与后端状态枚举漂移。
 *
 * <p>唯一映射真源在 {@link ClaimStatus#ownerRole()}。
 */
public enum ClaimOwnerRole {
  /** 受理段：草稿 / 已签收 / 补录中。 */
  INTAKE,
  /** 初审段：待分配 / 初审中 / 自动化初审中 / 已初审。 */
  PRE_EXAM,
  /** 核赔理算段：待核赔 / 核赔中 / 已审核。 */
  ADJUST,
  /** 复核段：双人复核 / 独立复审。 */
  REVIEW,
  /** 资金结算段：终态结案由资金岗收口（已支付）。 */
  FUND,
  /** 申诉段。 */
  APPEAL,
  /** 无在办环节：终态（拒赔/撤销），或无法归属。 */
  NONE;
}
