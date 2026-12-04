package com.bone.procurement.sourcing.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.procurement.sourcing.domain.gateway.SourcingProjectRepository;
import com.bone.procurement.sourcing.domain.model.sourcing.Rfx;
import com.bone.procurement.sourcing.domain.model.sourcing.SourcingProject;
import java.math.BigDecimal;
import java.util.Date;
import org.springframework.stereotype.Service;

/**
 * 寻源应用服务（骨架）。AI 评分仅作建议，授标最终确认必须具名人工操作人。
 *
 * <p>@NoDomainEvent：本批为内部状态迁移与终态登记，属 E-5.4 豁免，不发布领域事件。
 */
@Service
@NoDomainEvent
public class SourcingApplicationService {

  private final SourcingProjectRepository repository;

  public SourcingApplicationService(SourcingProjectRepository repository) {
    this.repository = repository;
  }

  public Long createProject(
      Long tenantId,
      String projectNo,
      String categoryId,
      BigDecimal budgetAmount,
      String currency,
      String strategy,
      String ownerId,
      String rfxNo,
      String rfxType,
      Date dueAt,
      String prNo) {
    if (repository.findByProjectNo(tenantId, projectNo).isPresent()) {
      throw new IllegalStateException("项目号已存在（幂等冲突）");
    }
    SourcingProject project =
        SourcingProject.create(
            tenantId, projectNo, categoryId, budgetAmount, currency, strategy, ownerId);
    project.linkRequisition(prNo);
    Long id = repository.save(project);
    Rfx rfx = Rfx.create(tenantId, id, rfxNo, rfxType, dueAt);
    repository.saveRfx(rfx);
    return id;
  }

  public void publishRfx(Long tenantId, String rfxNo) {
    Rfx rfx =
        repository
            .findRfxByNo(tenantId, rfxNo)
            .orElseThrow(() -> new IllegalArgumentException("RFx 不存在"));
    rfx.publish(new Date());
    repository.saveRfx(rfx);
  }

  /** 改截止时间：只允许单调向后顺延（INV-03），并保留旧轮次可追溯。 */
  public Date extendDueAt(Long tenantId, String rfxNo, Date newDueAt) {
    Rfx rfx =
        repository
            .findRfxByNo(tenantId, rfxNo)
            .orElseThrow(() -> new IllegalArgumentException("RFx 不存在"));
    if ("CANCELLED".equals(rfx.getStatus())) {
      throw new IllegalStateException("已撤回的 RFx 不可改截止时间");
    }
    rfx.extendDueAt(newDueAt);
    repository.saveRfx(rfx);
    return rfx.getDueAt();
  }

  /** 新一轮：同项目追加新 RFx；旧轮次保持不可变，形成可审计的多轮寻源。 */
  public String startNewRound(
      Long tenantId, String rfxNo, String newRfxNo, String rfxType, Date dueAt) {
    Rfx previous =
        repository
            .findRfxByNo(tenantId, rfxNo)
            .orElseThrow(() -> new IllegalArgumentException("RFx 不存在"));
    if (!previous.canStartNewRound()) {
      throw new IllegalStateException("当前 RFx 状态不可发起新一轮：" + previous.getStatus());
    }
    if (repository.findRfxByNo(tenantId, newRfxNo).isPresent()) {
      throw new IllegalStateException("新一轮 RFx 编号已存在（幂等冲突）：" + newRfxNo);
    }
    Rfx next = Rfx.create(tenantId, previous.getProjectId(), newRfxNo, rfxType, dueAt);
    repository.saveRfx(next);
    return newRfxNo;
  }

  /** 撤回：撤回后截止时间失效，不可再收标。 */
  public void withdrawRfx(Long tenantId, String rfxNo) {
    Rfx rfx =
        repository
            .findRfxByNo(tenantId, rfxNo)
            .orElseThrow(() -> new IllegalArgumentException("RFx 不存在"));
    rfx.withdraw();
    repository.saveRfx(rfx);
  }

  /**
   * 作废回需求池：取消寻源项目并返回来源 PR 号，供需求池重新分配。
   *
   * @return 来源请购单号；独立寻源返回 null
   */
  public String voidToDemandPool(Long tenantId, String rfxNo) {
    SourcingProject project =
        repository
            .findProjectByRfxNo(tenantId, rfxNo)
            .orElseThrow(() -> new IllegalArgumentException("RFx 对应项目不存在或不匹配"));
    project.cancel("作废回需求池");
    repository.save(project);
    return project.getPrNo();
  }

  /** 转移负责人：授标前可转移，终态与已授标拒绝。 */
  public void transferProject(Long tenantId, String projectNo, String newOwner) {
    SourcingProject project =
        repository
            .findByProjectNo(tenantId, projectNo)
            .orElseThrow(() -> new IllegalArgumentException("项目不存在"));
    project.transferTo(newOwner);
    repository.save(project);
  }

  /** 比价审批：具名人工确认并留痕；比价结论是授标的审计前置。 */
  public void approveComparison(Long tenantId, String rfxNo, String operator) {
    SourcingProject project =
        repository
            .findProjectByRfxNo(tenantId, rfxNo)
            .orElseThrow(() -> new IllegalArgumentException("RFx 对应项目不存在或不匹配"));
    project.approveComparison(operator);
    repository.save(project);
  }

  /** 人工授标：operator 必须来自登录态，AI 建议不得调用此入口（红线）。 */
  public void awardByHuman(Long tenantId, String projectNo, String operator) {
    SourcingProject project =
        repository
            .findByProjectNo(tenantId, projectNo)
            .orElseThrow(() -> new IllegalArgumentException("项目不存在"));
    project.awardByHuman(operator);
    repository.save(project);
  }

  /**
   * 按 RFx 编号人工授标：路径键 rfxNo 经 RFx.projectId 租户锚定定位项目；operator 必须来自登录态， 空白操作人抛
   * IllegalArgumentException（400），AI 建议不得调用此入口（红线）。
   */
  public void awardByRfxNo(Long tenantId, String rfxNo, String operator) {
    if (operator == null || operator.isBlank()) {
      throw new IllegalArgumentException("授标必须具名人工操作人，AI/匿名不得终决");
    }
    SourcingProject project =
        repository
            .findProjectByRfxNo(tenantId, rfxNo)
            .orElseThrow(() -> new IllegalArgumentException("RFx 对应项目不存在或不匹配"));
    project.awardByHuman(operator);
    repository.save(project);
  }
}
