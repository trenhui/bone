package com.bone.claim.domain.model.stakeholder;

import java.util.Optional;

/**
 * 赔案干系人角色（领域词汇表）。
 *
 * <p><b>为什么是枚举而不是 String 常量</b>：角色携带两个业务事实——中文名与审核核对顺序。此前顺序写在查询服务、中文名写在响应 DTO，两处各自维护，新增角色时只要漏改一处，
 * 页面就会出现「有角色但没名字」或「排在最后」的错乱。把这两个事实收进枚举，展示层与应用层只消费，不再各自翻译。
 *
 * <p><b>库里仍是字符串</b>：{@code t_claim_stakeholder.role} 为 varchar(16)，落 {@link Enum#name()}； {@link
 * #fromCode(String)} 对未知/空值返回空 Optional，历史脏数据不会被误判成某个已知角色，也不阻断读取。
 */
public enum StakeholderRole {
  /** 出险人：赔案的事故主体，先看。 */
  INSURED("出险人", 0),
  /** 领款人：实际收款经办人，第二看。 */
  PAYEE("领款人", 1),
  /** 受益人：合同权利主体，第三看。 */
  BENEFICIARY("受益人", 2),
  /** 申请人：代为申请赔付的人。 */
  APPLICANT("申请人", 3),
  /** 报案人：事件报告人。 */
  REPORTER("报案人", 4);

  /** 未知角色的排序位：始终排在已知角色之后，不猜测其语义。 */
  public static final int UNKNOWN_ORDER = Integer.MAX_VALUE;

  private final String label;
  private final int reviewOrder;

  StakeholderRole(String label, int reviewOrder) {
    this.label = label;
    this.reviewOrder = reviewOrder;
  }

  public String label() {
    return label;
  }

  /** 审核核对顺序：出险的是谁 → 钱付给谁 → 谁在办。 */
  public int reviewOrder() {
    return reviewOrder;
  }

  /** 容错解析：未知码与空值不报错，避免历史数据让整份干系人清单读不出来。 */
  public static Optional<StakeholderRole> fromCode(String code) {
    if (code == null || code.isBlank()) {
      return Optional.empty();
    }
    String normalized = code.trim();
    for (StakeholderRole role : values()) {
      if (role.name().equalsIgnoreCase(normalized)) {
        return Optional.of(role);
      }
    }
    return Optional.empty();
  }

  /** 响应侧角色名：未知角色原码返回，让审核员看得见「有个没识别的角色」，而不是空串。 */
  public static String labelOf(String code) {
    return fromCode(code).map(StakeholderRole::label).orElse(code);
  }

  /** 排序键：未知角色排最后，保持相对稳定（同档再按 id）。 */
  public static int orderOf(String code) {
    return fromCode(code).map(StakeholderRole::reviewOrder).orElse(UNKNOWN_ORDER);
  }
}
