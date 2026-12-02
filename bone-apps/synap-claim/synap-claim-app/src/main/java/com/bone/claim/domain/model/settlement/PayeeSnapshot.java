package com.bone.claim.domain.model.settlement;

import com.bone.claim.domain.model.stakeholder.BankAccountRef;
import com.bone.claim.domain.model.stakeholder.ClaimStakeholder;
import com.bone.claim.domain.model.stakeholder.CollectType;
import com.bone.claim.domain.model.stakeholder.StakeholderRole;

/**
 * 结算单上的收款人快照（不可变值对象）。
 *
 * <p><b>为什么要快照而不是支付时回查干系人表</b>：干系人明细是可变聚合，审完到出金之间可以被补录/改正；
 * 出金凭证必须回答「这一单当时决定付给谁、按什么账号」，回查会得到事后版本，无法对账。 建单时决议一次、冻结在结算单上，后续变更只影响新单。
 *
 * <p><b>账号只存约定口径</b>：沿用 {@code bank_ref} 的「开户行 + 尾号」约定，不存完整卡号； 若上游误写完整卡号，落库前由 {@link
 * BankAccountRef#masked()} 收敛为尾号，避免凭据进入结算单与响应。 证件号不进快照：出金对账需要的是「谁 + 哪个账户」，不是再复制一份实名明文。
 */
public record PayeeSnapshot(
    Long stakeholderId,
    StakeholderRole sourceRole,
    String name,
    String collectType,
    String accountRef) {

  public static PayeeSnapshot of(ClaimStakeholder stakeholder, StakeholderRole sourceRole) {
    if (stakeholder == null || sourceRole == null) {
      return null;
    }
    return new PayeeSnapshot(
        stakeholder.getId(),
        sourceRole,
        stakeholder.getNameMasked(),
        CollectType.codeOf(stakeholder.getCollectType()),
        BankAccountRef.of(stakeholder.getBankRef()).masked());
  }

  /** 姓名空值不写成空白，保持可判定。 */
  public String displayName() {
    return name == null || name.isBlank() ? "—" : name;
  }
}
