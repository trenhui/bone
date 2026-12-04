package com.bone.masterdata.domain.model.supplier;

import com.bone.core.exception.DomainException;
import java.math.BigDecimal;

/**
 * 供货条目（Purchasing Org data，Owner = 采购）。
 *
 * <p><b>不可变</b>：改价不修改既有条目，而是追加一个版本更高的新条目。价格历史因此天然可审计， 且历史版本的金额不会被后续改价追溯性改写。
 *
 * <p><b>跨品类认证</b>：{@code categoryId} 标识该供货条目所属的采购品类，同一供应商可在多条供货关系中持有不同品类的条目， 天然支持跨品类供货；品类认证状态由准入流程在
 * ONBOARDING_APPROVED 时校验。
 *
 * @param itemCode 物料/服务编码，同一供货关系内唯一
 * @param version 从 1 开始单调递增的条目版本
 * @param unitPrice 含税单价，不得为负
 * @param uom 计量单位
 * @param categoryId 采购品类ID（跨品类认证的载体，可空表示未归类）
 */
public record SupplierItem(
    String itemCode, long version, BigDecimal unitPrice, String uom, String categoryId) {

  public static SupplierItem of(
      String itemCode, long version, BigDecimal unitPrice, String uom, String categoryId) {
    if (isBlank(itemCode)) {
      throw new DomainException("供货条目缺少 itemCode，禁止构造");
    }
    if (version < 1L) {
      throw new DomainException("供货条目版本必须从 1 开始: " + version);
    }
    if (unitPrice == null || unitPrice.signum() < 0) {
      throw new DomainException("供货条目单价必须为非负数: " + itemCode);
    }
    if (isBlank(uom)) {
      throw new DomainException("供货条目缺少计量单位: " + itemCode);
    }
    return new SupplierItem(
        itemCode.trim(),
        version,
        unitPrice,
        uom.trim(),
        isBlank(categoryId) ? null : categoryId.trim());
  }

  /** 兼容旧调用：无品类的供货条目（categoryId 为 null）。 */
  public static SupplierItem of(String itemCode, long version, BigDecimal unitPrice, String uom) {
    return of(itemCode, version, unitPrice, uom, null);
  }

  private static boolean isBlank(String value) {
    return value == null || value.trim().isEmpty();
  }
}
