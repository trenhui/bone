package com.bone.claim.adapter.web.dto.response;

import com.bone.claim.common.DisplayMask;
import com.bone.claim.domain.model.stakeholder.BankAccountRef;
import com.bone.claim.domain.model.stakeholder.ClaimStakeholder;
import com.bone.claim.domain.model.stakeholder.CollectType;
import com.bone.claim.domain.model.stakeholder.RelationKind;
import com.bone.claim.domain.model.stakeholder.StakeholderRole;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * 赔案干系人响应（出险人 / 领款人 / 受益人 / 报案人 / 申请人）。
 *
 * <p><b>为什么单独一个端点，而不是塞进案件详情投影</b>：干系人是 1:N（一张赔案可以有两个受益人、两个领款人），案件详情投影是 「明细每行一行」的扁平表，把 1:N
 * 的人塞进去会按行数乘积放大（3 条明细 × 2 个受益人 = 6 行假象）。按案件取一份人员清单， 前端按 role 分组即可，语义和行数都不失真。
 *
 * <p><b>姓名明文、证件与账号掩码</b>：审核岗要拿姓名与身份证/银行卡影像逐字核对，掩成「张*」等于没给；证件号保留前 6 后 4、手机号保留前 3 后
 * 4、账号只给尾号，足够定位又不成完整凭据。口径与旧 TPA 审核详情页一致。
 *
 * <p><b>{@code roleLabel} 由服务端翻译</b>：前端各自维护一份中英映射，迟早与后端角色枚举漂移；枚举的权威在中台，故随响应下发。
 *
 * <p><b>{@code relation} 归一到标准中文</b>：库里「妻子」与「配偶」并存，前端按原值展示会让同一关系出现两种写法；服务端统一翻译，
 * 未知关系原样保留（不冒充「其他」），空值仍为空串。
 */
@Schema(description = "赔案干系人")
public record ClaimStakeholderResp(
    @Schema(description = "角色码（INSURED/PAYEE/BENEFICIARY/APPLICANT/REPORTER）") String role,
    @Schema(description = "角色中文名") String roleLabel,
    @Schema(description = "姓名（审核核对用明文）") String name,
    @Schema(description = "证件号（前 6 后 4）") String idNoMasked,
    @Schema(description = "手机号（前 3 后 4）") String phoneMasked,
    @Schema(description = "与被保人关系（归一中文；未知关系原样保留）") String relation,
    @Schema(description = "领款人类型（person/company；非领款人为空）") String collectType,
    @Schema(description = "领款账户（银行 + 尾号；不返回完整卡号）") String accountMasked,
    @Schema(description = "干系人行ID（补录扩展信息时用；实名不可改）") Long stakeholderId,
    @Schema(description = "乐观锁版本（补录时回传，不匹配 409）") Long version,
    @Schema(description = "与出险人关系（归一中文；空=未登记，回落单列 relation）") String relationToInsured,
    @Schema(description = "与主被保人/申请人关系（归一中文）") String relationToApplicant,
    @Schema(description = "与受益人关系（归一中文）") String relationToBeneficiary,
    @Schema(description = "受益份额百分比（0..100；null=未登记）") String benefitPercentage,
    @Schema(description = "关联受益行ID（同一案件；null=不关联）") Long relatedBenefitId,
    @Schema(description = "主体类型（person/company；空=未登记）") String businessType,
    @Schema(description = "企业名称（对公登记时返回）") String businessName,
    @Schema(description = "法定代表人（公开工商登记信息）") String businessLegalPerson) {

  public static ClaimStakeholderResp of(ClaimStakeholder s) {
    // 角色码归一到枚举：历史行大小写漂移时前端仍按同一组 key 分组，不会漏人。
    String role = s.role().map(StakeholderRole::name).orElse(s.getRole());
    com.bone.claim.domain.model.stakeholder.RelationScope relations = s.relationScope();
    com.bone.claim.domain.model.stakeholder.BenefitShare benefit = s.benefitShare();
    com.bone.claim.domain.model.stakeholder.BusinessIdentity business = s.businessIdentity();
    return new ClaimStakeholderResp(
        role,
        StakeholderRole.labelOf(role),
        s.displayName(),
        DisplayMask.idNo(s.getPersonIdHash()),
        DisplayMask.phone(s.getPhoneMasked()),
        RelationKind.labelOf(s.getRelation()),
        CollectType.codeOf(s.getCollectType()),
        BankAccountRef.of(s.getBankRef()).masked(),
        s.getId(),
        s.getVersion(),
        relations.insuredLabel(),
        relations.applicantLabel(),
        relations.beneficiaryLabel(),
        benefit.display(),
        benefit.relatedBenefitId(),
        CollectType.codeOf(business.type()),
        business.displayName(),
        business.legalRepresentative());
  }
}
