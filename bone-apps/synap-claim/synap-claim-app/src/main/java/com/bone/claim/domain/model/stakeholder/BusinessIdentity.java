package com.bone.claim.domain.model.stakeholder;

import java.util.Objects;
import java.util.Optional;

/**
 * 对公领款主体身份（借鉴 TPA SaaS 的 person_type + business_* 字段族）。
 *
 * <p><b>为什么不能只靠 collectType=company</b>：{@link CollectType} 只回答「走对公还是对私账户」，不回答「对公主体是谁」。出金对账要回答的是「谁
 * + 哪个账户」；对公时只有开户行尾号而不落企业名与统一社会信用代码，对账时无法定位到法人主体。
 *
 * <p><b>与实名口径的关系</b>：本值对象存的是企业公开登记信息（企业名/信用代码/法定代表人），不是个人证件号；不进入 {@code DisplayMask}
 * 的证件遮蔽口径。法定代表人姓名同理属公开工商登记信息。
 *
 * <p><b>不可变</b>：允许空对象（个人领款），但不接受「半截企业身份」——{@link #validForCompany()} 供写入前校验，领域对象本身不猜。
 *
 * @param type 主体类型编码（person/company；空串=未登记）
 * @param companyName 企业名称
 * @param licenseNo 统一社会信用代码
 * @param legalRepresentative 法定代表人
 */
public record BusinessIdentity(
    String type, String companyName, String licenseNo, String legalRepresentative) {

  public static final BusinessIdentity EMPTY = new BusinessIdentity("", "", "", "");

  public BusinessIdentity {
    type = nullToEmpty(type);
    companyName = nullToEmpty(companyName);
    licenseNo = nullToEmpty(licenseNo);
    legalRepresentative = nullToEmpty(legalRepresentative);
  }

  public Optional<CollectType> collectType() {
    return CollectType.fromCode(type);
  }

  public boolean isCompany() {
    return collectType().filter(CollectType.COMPANY::equals).isPresent();
  }

  /** 对公身份是否完整：企业名 + 信用代码必填，法定代表人可空（部分主体无登记）。 */
  public boolean validForCompany() {
    if (!isCompany()) {
      return true;
    }
    return !companyName.isBlank() && !licenseNo.isBlank();
  }

  /** 响应展示用：个人主体返回空串，对公返回企业名称（未完成身份登记时返回空串不冒充）。 */
  public String displayName() {
    return isCompany() && !companyName.isBlank() ? companyName : "";
  }

  private static String nullToEmpty(String value) {
    return value == null ? "" : value;
  }

  @Override
  public boolean equals(Object other) {
    if (this == other) {
      return true;
    }
    if (!(other instanceof BusinessIdentity that)) {
      return false;
    }
    return Objects.equals(type, that.type)
        && Objects.equals(companyName, that.companyName)
        && Objects.equals(licenseNo, that.licenseNo)
        && Objects.equals(legalRepresentative, that.legalRepresentative);
  }

  @Override
  public int hashCode() {
    return Objects.hash(type, companyName, licenseNo, legalRepresentative);
  }
}
