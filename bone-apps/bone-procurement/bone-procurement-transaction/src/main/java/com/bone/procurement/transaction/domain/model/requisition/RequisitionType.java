package com.bone.procurement.transaction.domain.model.requisition;

/**
 * 请购单类型。
 *
 * <p>对标 2017 培训材料的请购路径分型：
 *
 * <ul>
 *   <li>{@link #STANDARD}：标准请购（默认），行项目由请购人录入或从目录带入；
 *   <li>{@link #PROJECT}：项目型请购，须绑定项目编号（project_ref），金额受项目预算约束；
 *   <li>{@link #MANUAL}：人工请购，无目录/项目来源，由采购员人工录入（如紧急采购、零星采购）。
 * </ul>
 */
public enum RequisitionType {
  /** 标准请购（默认）。 */
  STANDARD,
  /** 项目型请购：须绑定 project_ref。 */
  PROJECT,
  /** 人工请购：无目录/项目来源。 */
  MANUAL;

  public static RequisitionType of(String raw) {
    if (raw == null || raw.isBlank()) {
      return STANDARD;
    }
    try {
      return valueOf(raw.trim().toUpperCase(java.util.Locale.ROOT));
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("未知请购类型：" + raw);
    }
  }
}
