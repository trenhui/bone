package com.bone.procurement.flow;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.procurement.contract.application.ContractApplicationService;
import com.bone.procurement.contract.domain.ContractErrors;
import com.bone.procurement.sourcing.application.SourcingApplicationService;
import com.bone.procurement.transaction.application.PurchaseOrderApplicationService;
import com.bone.procurement.transaction.application.RequisitionApplicationService;
import com.bone.procurement.transaction.application.command.AmendPurchaseOrderCommand;
import com.bone.procurement.transaction.application.command.CreatePurchaseOrderCommand;
import com.bone.procurement.transaction.domain.ProcurementErrorCodes;
import com.bone.procurement.transaction.domain.ProcurementErrors;
import com.bone.procurement.transaction.domain.model.po.PurchaseOrder;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionStatus;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * P2P 跨上下文编排：合同 → 采购订单。
 *
 * <p>价格只从合同价格清单取，订单金额与合同额度占用在同一本地事务内完成：任一步失败 （价格失效/额度不足/供应商资格未开通）整体回滚，不产生半成品订单或幽灵占用。
 */
@Service
@NoDomainEvent
public class ProcurementFlowApplicationService {

  /** PR 一键寻源的默认投标窗口：7 天（可按寻源策略在后续变更中配置化）。 */
  private static final long DEFAULT_BIDDING_WINDOW_MILLIS = 7L * 24 * 60 * 60 * 1000;

  private final ContractApplicationService contractService;
  private final PurchaseOrderApplicationService poService;
  private final RequisitionApplicationService requisitionService;
  private final SourcingApplicationService sourcingService;

  public ProcurementFlowApplicationService(
      ContractApplicationService contractService,
      PurchaseOrderApplicationService poService,
      RequisitionApplicationService requisitionService,
      SourcingApplicationService sourcingService) {
    this.contractService = contractService;
    this.poService = poService;
    this.requisitionService = requisitionService;
    this.sourcingService = sourcingService;
  }

  /**
   * PR → 寻源：仅 APPROVED 请购可发起；预算取 PR 总额，寻源项目与 RFx 自动编号并回挂 prNo。
   *
   * <p>不做「一个 PR 多个寻源项目」的自动拆分；拆分属于采购员作业台能力，后续在需求池落地。
   */
  @Transactional
  public SourcingStarted startSourcingFromPr(StartSourcingCommand cmd) {
    Requisition pr =
        requisitionService
            .findByNo(cmd.tenantId(), cmd.prNo())
            .orElseThrow(
                () -> ProcurementErrors.of(ProcurementErrorCodes.PR_NOT_FOUND, cmd.prNo()));
    if (!RequisitionStatus.APPROVED.name().equals(pr.getStatus())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.INVALID_TRANSITION, "仅审批通过的请购可发起寻源，当前状态=" + pr.getStatus());
    }
    String projectNo = "SRC-" + pr.getPrNo();
    String rfxNo =
        cmd.rfxNo() == null || cmd.rfxNo().isBlank() ? "RFX-" + pr.getPrNo() : cmd.rfxNo();
    String rfxType = cmd.rfxType() == null || cmd.rfxType().isBlank() ? "RFQ" : cmd.rfxType();
    String strategy = cmd.strategy() == null || cmd.strategy().isBlank() ? "RFQ" : cmd.strategy();
    // 默认给 7 天投标窗口：RFx 无截止时间则发布/投标均不可用，PR 一键寻源必须产出可运作的询价单。
    Date dueAt = new Date(System.currentTimeMillis() + DEFAULT_BIDDING_WINDOW_MILLIS);
    Long id;
    try {
      id =
          sourcingService.createProject(
              cmd.tenantId(),
              projectNo,
              cmd.categoryId(),
              pr.getTotalAmount(),
              pr.getCurrency(),
              strategy,
              cmd.ownerId(),
              rfxNo,
              rfxType,
              dueAt,
              pr.getPrNo());
    } catch (IllegalStateException e) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.INVALID_TRANSITION, "寻源项目创建冲突：" + e.getMessage());
    }
    return new SourcingStarted(projectNo, rfxNo, id);
  }

  public record AmendPoCommand(
      Long tenantId,
      String taxCodeVersion,
      BigDecimal declaredAmount,
      String reason,
      List<CreatePurchaseOrderCommand.Line> lines) {}

  public record StartSourcingCommand(
      Long tenantId,
      String prNo,
      String categoryId,
      String ownerId,
      String strategy,
      String rfxNo,
      String rfxType) {}

  public record SourcingStarted(String projectNo, String rfxNo, Long projectId) {}

  @Transactional
  public PurchaseOrder createPoFromContract(CreatePoFromContractCommand cmd) {
    if (cmd.lines() == null || cmd.lines().isEmpty()) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "订单行不能为空");
    }
    List<CreatePurchaseOrderCommand.Line> poLines = new ArrayList<>();
    BigDecimal total = BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
    String vendor = null;
    Long legalEntityId = cmd.legalEntityId();
    Date now = new Date();

    for (CreatePoFromContractCommand.Line l : cmd.lines()) {
      ContractApplicationService.PriceQuote quote =
          contractService.quote(cmd.tenantId(), cmd.contractNo(), l.itemId(), l.quantity(), now);
      if (vendor == null) {
        vendor = quote.vendorPartyId();
        legalEntityId = legalEntityId == null ? quote.legalEntityId() : legalEntityId;
      } else if (!vendor.equals(quote.vendorPartyId())) {
        throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "同一订单不能跨供应商，合同价格清单不一致");
      }
      BigDecimal lineAmount =
          quote
              .unitPrice()
              .multiply(l.quantity())
              .multiply(BigDecimal.ONE.add(quote.taxRate()))
              .setScale(4, RoundingMode.HALF_UP);
      total = total.add(lineAmount);
      poLines.add(
          new CreatePurchaseOrderCommand.Line(
              l.itemId(),
              l.itemName(),
              l.quantity(),
              l.unit(),
              quote.unitPrice(),
              quote.taxRate()));
    }

    if (vendor == null) {
      vendor = cmd.vendorPartyId();
    }
    if (vendor == null || vendor.isBlank()) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "无法从合同解析供应商");
    }
    if (cmd.legalEntityId() != null && !cmd.legalEntityId().equals(legalEntityId)) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "订单法人与合同法人不一致");
    }

    // 先占额度再建单：额度不足直接失败；建单失败随事务回滚占用。
    contractService.reserve(cmd.tenantId(), cmd.contractNo(), total);

    String taxCodeVersion = "CONTRACT-" + cmd.contractNo();
    if (taxCodeVersion.length() > 64) {
      taxCodeVersion = taxCodeVersion.substring(0, 64);
    }
    return poService.create(
        new CreatePurchaseOrderCommand(
            cmd.tenantId(),
            cmd.orgId(),
            vendor,
            legalEntityId,
            null,
            cmd.contractNo(),
            "CONTRACT",
            total,
            null,
            null,
            null,
            taxCodeVersion,
            null,
            poLines));
  }

  /**
   * 订单改单 + 合同额度联动：金额下调释放差额，上调（不超过原始金额）重新占用差额。
   *
   * <p>改单本身由交易上下文校验「只能减、不得低于已收货」，本方法只负责合同额度差额的同事务补偿。
   */
  @Transactional
  public PurchaseOrder amendPurchaseOrder(Long tenantId, String poNo, AmendPoCommand cmd) {
    PurchaseOrder before =
        poService
            .findByNo(tenantId, poNo)
            .orElseThrow(() -> ContractErrors.of(ContractErrors.CONTRACT_NOT_FOUND, poNo));
    BigDecimal oldAmount = before.getPoAmount();
    PurchaseOrder after =
        poService.amend(
            tenantId,
            poNo,
            new AmendPurchaseOrderCommand(
                tenantId, cmd.taxCodeVersion(), cmd.declaredAmount(), cmd.reason(), cmd.lines()));
    if (before.getContractNo() != null && !before.getContractNo().isBlank()) {
      BigDecimal delta = after.getPoAmount().subtract(oldAmount);
      if (delta.signum() > 0) {
        contractService.reserve(tenantId, before.getContractNo(), delta);
      } else if (delta.signum() < 0) {
        contractService.release(tenantId, before.getContractNo(), delta.negate());
      }
    }
    return after;
  }

  /**
   * 取消订单：先由交易状态机裁决可否取消，再释放合同额度。
   *
   * <p>只允许 DRAFT/SUBMITTED/APPROVED 取消；已收货订单须先退接收再关闭，避免「取消即抹掉收货事实」。
   */
  @Transactional
  public PurchaseOrder cancelPurchaseOrder(Long tenantId, String poNo) {
    PurchaseOrder po =
        poService
            .findByNo(tenantId, poNo)
            .orElseThrow(() -> ContractErrors.of(ContractErrors.CONTRACT_NOT_FOUND, poNo));
    String contractNo = po.getContractNo();
    BigDecimal committed = po.getPoAmount();
    PurchaseOrder cancelled = poService.transition(tenantId, poNo, "CANCEL");
    if (contractNo != null && !contractNo.isBlank() && committed != null) {
      contractService.release(tenantId, contractNo, committed);
    }
    return cancelled;
  }

  /** 合同下单命令：价格不由客户端提供，全部来自合同价格清单。 */
  public record CreatePoFromContractCommand(
      Long tenantId,
      Long orgId,
      String contractNo,
      Long legalEntityId,
      String vendorPartyId,
      List<Line> lines) {

    public record Line(String itemId, String itemName, BigDecimal quantity, String unit) {}
  }
}
