package com.bone.claim.adapter.web.dto.response;

import com.bone.claim.common.DisplayMask;
import com.bone.claim.domain.model.stakeholder.ClaimStakeholder;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Map;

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
 */
@Schema(description = "赔案干系人")
public record ClaimStakeholderResp(
    @Schema(description = "角色码（INSURED/PAYEE/BENEFICIARY/APPLICANT/REPORTER）") String role,
    @Schema(description = "角色中文名") String roleLabel,
    @Schema(description = "姓名（审核核对用明文）") String name,
    @Schema(description = "证件号（前 6 后 4）") String idNoMasked,
    @Schema(description = "手机号（前 3 后 4）") String phoneMasked,
    @Schema(description = "与出险人关系") String relation,
    @Schema(description = "领款人类型（person/company；非领款人为空）") String collectType,
    @Schema(description = "领款账户（银行 + 尾号；不返回完整卡号）") String accountMasked) {

  private static final Map<String, String> ROLE_LABEL =
      Map.of(
          ClaimStakeholder.ROLE_INSURED, "出险人",
          ClaimStakeholder.ROLE_PAYEE, "领款人",
          ClaimStakeholder.ROLE_BENEFICIARY, "受益人",
          ClaimStakeholder.ROLE_APPLICANT, "申请人",
          ClaimStakeholder.ROLE_REPORTER, "报案人");

  public static ClaimStakeholderResp of(ClaimStakeholder s) {
    return new ClaimStakeholderResp(
        s.getRole(),
        ROLE_LABEL.getOrDefault(s.getRole(), s.getRole()),
        s.getNameMasked(),
        DisplayMask.idNo(s.getPersonIdHash()),
        DisplayMask.phone(s.getPhoneMasked()),
        s.getRelation(),
        s.getCollectType(),
        s.getBankRef());
  }
}
