package com.bone.procurement.transaction.domain.model.requisition;

import com.bone.core.annotation.Id;
import com.bone.core.annotation.Version;
import com.bone.core.domain.entity.AbstractEntity;
import com.bone.core.domain.id.GeneratedValue;
import com.bone.core.domain.id.GenerationStrategy;
import com.bone.metadata.sdk.domain.annotation.Column;
import com.bone.metadata.sdk.domain.annotation.Table;
import java.math.BigDecimal;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** 请购单聚合根（持久化由 @Table/@Column 驱动，审计列继承 AbstractEntity / java.util.Date）。 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_requisition")
public class Requisition extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "pr_no")
  private String prNo;

  @Column(name = "org_id")
  private Long orgId;

  /** 法人实体：目录来源审批后自动下单的归属主体（可空；为空时保持 APPROVED 转人工下单）。 */
  @Column(name = "legal_entity_id")
  private Long legalEntityId;

  @Column(name = "requester_id")
  private Long requesterId;

  /** 审批人：四眼原则下不得等于 requesterId；未审批为 null。 */
  @Column(name = "approved_by")
  private Long approvedBy;

  @Column(name = "approved_at")
  private java.util.Date approvedAt;

  @Column(name = "purpose")
  private String purpose;

  @Column(name = "asset_flag")
  private Boolean assetFlag;

  @Column(name = "delivery_address")
  private String deliveryAddress;

  /** 资产管理员/收货人：资产类请购必填（制度要求资产必须指定接收人）。 */
  @Column(name = "asset_receiver_id")
  private Long assetReceiverId;

  /** 补提关联的原请购单号：补提时必须关联原 PR，避免产生孤儿需求。 */
  @Column(name = "original_pr_no")
  private String originalPrNo;

  /** 验收标准：收货验收的可核对依据（可空，资产类建议填写）。 */
  @Column(name = "acceptance_criteria")
  private String acceptanceCriteria;

  /** 采购员：需求池分配/转移的责任人（可空，未分配时由采购主管认领）。 */
  @Column(name = "buyer_id")
  private Long buyerId;

  /** 采购类别：需求池分类与作业台筛选维度（可与行级品类并存）。 */
  @Column(name = "category_id")
  private String categoryId;

  @Column(name = "status")
  private String status;

  @Column(name = "total_amount")
  private BigDecimal totalAmount;

  @Column(name = "currency")
  private String currency;

  @Column(name = "budget_ref")
  private String budgetRef;

  /** 请购类型：STANDARD（标准）/ PROJECT（项目型）/ MANUAL（人工）。 */
  @Column(name = "requisition_type")
  private String requisitionType;

  /** 项目编号：PROJECT 类型必填，受项目预算约束。 */
  @Column(name = "project_ref")
  private String projectRef;

  @Version
  @Column(name = "version")
  private Integer version;
}
