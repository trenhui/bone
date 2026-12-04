package com.bone.procurement.business.infrastructure;

import com.bone.core.annotation.Id;
import com.bone.core.annotation.Version;
import com.bone.core.domain.entity.AbstractEntity;
import com.bone.core.domain.id.GeneratedValue;
import com.bone.core.domain.id.GenerationStrategy;
import com.bone.metadata.sdk.domain.annotation.Column;
import com.bone.metadata.sdk.domain.annotation.Table;
import java.util.Date;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** 催评留痕：只追加，不回写。 */
@Getter
@Setter
@NoArgsConstructor
@Table("t_proc_evaluation_reminder")
public class EvaluationReminderEntity extends AbstractEntity<Long> {

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  @Column(name = "tenant_id")
  private Long tenantId;

  @Column(name = "reminder_no")
  private String reminderNo;

  @Column(name = "rfx_no")
  private String rfxNo;

  @Column(name = "pending_count")
  private Integer pendingCount;

  @Column(name = "reminded_by")
  private String remindedBy;

  @Column(name = "reminded_at")
  private Date remindedAt;

  @Version
  @Column(name = "version")
  private Integer version;
}
