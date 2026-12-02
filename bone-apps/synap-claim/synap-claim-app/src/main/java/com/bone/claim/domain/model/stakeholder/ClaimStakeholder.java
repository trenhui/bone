package com.bone.claim.domain.model.stakeholder;

import com.bone.core.tenant.TenantAbstractEntity;
import com.bone.metadata.sdk.domain.annotation.Column;
import com.bone.metadata.sdk.domain.annotation.Table;
import com.bone.metadata.sdk.domain.annotation.Version;
import java.time.Instant;
import java.util.Date;
import java.util.Optional;
import lombok.Getter;

/**
 * 赔案干系人（报案人 / 出险人 / 申请人 / 领款人 / 受益人，§9.5 A1）。
 *
 * <p><b>受益人为什么也落这张表</b>：受益人与领款人同构——都是「赔给谁」的关系人，都有姓名/证件/关系，且都是 1:N（一张赔案可有多个受益人
 * 按份额受领）。另建一张表只会把同一件事拆成两套口径；{@code role} 本来就是为区分人群而设，{@code BENEFICIARY}
 * 只是新增一个取值，列宽（varchar(16)）与索引（{@code idx_claim}）均无需变更。
 *
 * <p><b>敏感字段处理</b>：{@code person_id_hash} 存真实证件号， {@code name_masked} 存真实姓名； {@code phone_masked} /
 * {@code bank_ref} 为遮蔽或加密值。响应展示时对证件号/账号加星，明文不出后端。
 *
 * <p><b>姓名为什么在审核详情里给明文</b>：审核员要拿姓名与身份证/银行卡影像逐字核对，掩成「张*」就失去了核对价值（旧 TPA 审核页同样是明文）。故 {@code
 * ClaimStakeholderResp} 对姓名原样返回、证件号与账号掩码；如实名口径收紧，改一处 {@code DisplayMask.name} 即可，不影响调用方契约。
 *
 * <p><b>可变表</b>：带 {@code @Version} 乐观锁（SDK 要求 version 列 NOT NULL DEFAULT 0）。审计列由 {@link
 * TenantAbstractEntity} 框架注入，但 {@code created_at}/{@code updated_at} 无默认值， 落库前必须显式赋值（否则 INSERT 报
 * ERROR 1054）。
 */
@Getter
@Table("t_claim_stakeholder")
public class ClaimStakeholder extends TenantAbstractEntity<Long> {

  /** 干系人角色库值。保留 String 常量兼容既有调用方与 SQL 投影，权威定义（中文名/核对顺序）在 {@link StakeholderRole}，不得在这里另写一份角色列表。 */
  public static final String ROLE_REPORTER = StakeholderRole.REPORTER.name();

  public static final String ROLE_INSURED = StakeholderRole.INSURED.name();
  public static final String ROLE_APPLICANT = StakeholderRole.APPLICANT.name();
  public static final String ROLE_PAYEE = StakeholderRole.PAYEE.name();

  /** 受益人（按份额受领保险金；与 PAYEE 的区别：受益人是合同权利主体，领款人是实际收款经办人）。 */
  public static final String ROLE_BENEFICIARY = StakeholderRole.BENEFICIARY.name();

  @Column(name = "claim_id", nullable = false)
  private Long claimId;

  @Column(name = "role", nullable = false)
  private String role;

  @Column(name = "person_id_hash", nullable = false)
  private String personIdHash;

  @Column(name = "name_masked", nullable = false)
  private String nameMasked;

  @Column(name = "relation")
  private String relation;

  @Column(name = "phone_masked")
  private String phoneMasked;

  @Column(name = "collect_type")
  private String collectType;

  @Column(name = "bank_ref")
  private String bankRef;

  /**
   * 关系三视角（与出险人 / 与主被保人 / 与受益人）。空值不等于「没关系」，而是「未登记」——{@link RelationScope#of} 负责把历史单列 relation
   * 作为兼容基线回落。
   */
  @Column(name = "relation_to_insured")
  private String relationToInsured;

  @Column(name = "relation_to_applicant")
  private String relationToApplicant;

  @Column(name = "relation_to_beneficiary")
  private String relationToBeneficiary;

  /** 受益份额（0..100 两位小数）；NULL = 未登记，与 0% 严格区分。 */
  @Column(name = "benefit_percentage")
  private java.math.BigDecimal benefitPercentage;

  /** 关联受益行 ID：同一案件内另一受益干系人；NULL = 不依赖其他受益行。 */
  @Column(name = "related_benefit_id")
  private Long relatedBenefitId;

  /** 主体类型编码（person/company）；空 = 未登记。与 collect_type 的分工：主体身份 vs 领款账户形态。 */
  @Column(name = "business_type")
  private String businessType;

  @Column(name = "business_name")
  private String businessName;

  @Column(name = "business_license_no")
  private String businessLicenseNo;

  @Column(name = "business_legal_person")
  private String businessLegalPerson;

  @Version
  @Column(name = "version", nullable = false)
  private Long version;

  ClaimStakeholder() {}

  /** 角色的领域语义。未知角色返回空 Optional——不猜成 INSURED，让上层看到「无法识别」而不是错误的人。 */
  public Optional<StakeholderRole> role() {
    return StakeholderRole.fromCode(role);
  }

  /** 领款类型：个人 / 对公；非领款人通常为空。未知值返回空 Optional，不猜成个人。 */
  public Optional<CollectType> collectType() {
    return CollectType.fromCode(collectType);
  }

  /**
   * 与被保人的关系（归一后的领域取值）。空值与枚举未覆盖的关系返回空 Optional，不猜成 OTHER。
   *
   * <p>原始 {@code relation} 仍原样保留在实体上，供对账追溯；这里只提供归一后的语义判定，避免各消费方各自做字符串比较。
   */
  public Optional<RelationKind> relationKind() {
    return RelationKind.fromCode(relation);
  }

  /** 领款账户的结构化视图：开户行、尾号、脱敏值；空账户返回空值对象（非 null）。 */
  public BankAccountRef bankAccountRef() {
    return BankAccountRef.of(bankRef);
  }

  /** 关系三视角：新列为空时回落历史单列 relation，旧数据一行不丢。 */
  public RelationScope relationScope() {
    return RelationScope.of(
        relationToInsured, relationToApplicant, relationToBeneficiary, relation);
  }

  /** 受益份额值对象（合同权利记录，不参与分账计算）。 */
  public BenefitShare benefitShare() {
    return new BenefitShare(benefitPercentage, relatedBenefitId);
  }

  /** 对公主体身份值对象；个人主体返回空对象。 */
  public BusinessIdentity businessIdentity() {
    return new BusinessIdentity(businessType, businessName, businessLicenseNo, businessLegalPerson);
  }

  /**
   * 富化扩展字段（关系三视角 / 受益份额 / 对公身份）。
   *
   * <p><b>不可修改的字段</b>：实名锚点（{@code personIdHash}/{@code nameMasked}）、角色、领款账户与单列 {@code relation}
   * 一律不在本方法覆盖范围。富化是「补登记」而非「换人」——允许改实名等于允许把 A 的份额挂到 B 身上。旧 relation 保留为对账基线，只读。
   *
   * <p>值对象在构造时已归一编码；这里只做「写入前最后一道值域校验」，失败抛 {@link IllegalArgumentException} 由应用层转成 400。
   */
  public void enrich(RelationScope relations, BenefitShare benefit, BusinessIdentity business) {
    if (relations == null || benefit == null || business == null) {
      throw new IllegalArgumentException("关系/份额/主体身份值对象不得为 null");
    }
    if (!benefit.valid()) {
      throw new IllegalArgumentException("受益份额必须在 0..100 之间（两位小数）");
    }
    if (!business.validForCompany()) {
      throw new IllegalArgumentException("对公主体必须登记企业名称与统一社会信用代码");
    }
    // 关系归一落编码，避免「妻子/配偶」再写回库里；未知关系原样保留供对账。
    this.relationToInsured = RelationKind.codeOf(relations.toInsured());
    this.relationToApplicant = RelationKind.codeOf(relations.toApplicant());
    this.relationToBeneficiary = RelationKind.codeOf(relations.toBeneficiary());
    this.benefitPercentage = benefit.percentage();
    this.relatedBenefitId = benefit.relatedBenefitId();
    CollectType normalized = business.collectType().orElse(null);
    this.businessType = normalized == null ? business.type() : normalized.code();
    this.businessName = business.companyName();
    this.businessLicenseNo = business.licenseNo();
    this.businessLegalPerson = business.legalRepresentative();
  }

  /** 是否指定角色（字符串比较走枚举，大小写/空白差异不产生假阴性）。 */
  public boolean is(StakeholderRole target) {
    return target != null && role().filter(target::equals).isPresent();
  }

  /** 审核展示用姓名：空姓名不显示成空白格，明确标记为未提供。 */
  public String displayName() {
    return nameMasked == null || nameMasked.isBlank() ? "—" : nameMasked;
  }

  /** 角色已确定时的重载：调用方不可能再传错角色码。 */
  public static ClaimStakeholder create(
      Long tenantId,
      Long claimId,
      StakeholderRole role,
      String personIdHash,
      String nameMasked,
      String relation,
      String phoneMasked,
      String collectType,
      String bankRef,
      Instant now) {
    return create(
        tenantId,
        claimId,
        role == null ? null : role.name(),
        personIdHash,
        nameMasked,
        relation,
        phoneMasked,
        collectType,
        bankRef,
        now);
  }

  public static ClaimStakeholder create(
      Long tenantId,
      Long claimId,
      String role,
      String personIdHash,
      String nameMasked,
      String relation,
      String phoneMasked,
      String collectType,
      String bankRef,
      Instant now) {
    ClaimStakeholder stakeholder = new ClaimStakeholder();
    stakeholder.setTenantId(tenantId);
    stakeholder.claimId = claimId;
    // 已知角色统一落枚举 name（消除大小写/空白漂移）；未知角色原样保留，不静默改成 INSURED。
    stakeholder.role =
        StakeholderRole.fromCode(role)
            .map(StakeholderRole::name)
            .orElse(role == null || role.isBlank() ? ROLE_INSURED : role.trim());
    stakeholder.personIdHash = personIdHash == null ? "" : personIdHash;
    stakeholder.nameMasked = nameMasked == null ? "" : nameMasked;
    stakeholder.relation = relation == null ? "" : relation;
    stakeholder.phoneMasked = phoneMasked == null ? "" : phoneMasked;
    // 个人/对公归一为领域编码；空值保持空，未知值保留原样供排查。
    stakeholder.collectType = CollectType.codeOf(collectType);
    stakeholder.bankRef = bankRef == null ? "" : bankRef;
    // 新增列显式给空：SDK 按实体元数据生成 INSERT，null 会撞 NOT NULL 约束（ERROR 1048）。
    stakeholder.relationToInsured = "";
    stakeholder.relationToApplicant = "";
    stakeholder.relationToBeneficiary = "";
    stakeholder.benefitPercentage = null;
    stakeholder.relatedBenefitId = null;
    stakeholder.businessType = "";
    stakeholder.businessName = "";
    stakeholder.businessLicenseNo = "";
    stakeholder.businessLegalPerson = "";
    stakeholder.version = 0L;
    Date nowDate = Date.from(now);
    stakeholder.setCreatedAt(nowDate);
    stakeholder.setUpdatedAt(nowDate);
    return stakeholder;
  }
}
