package com.bone.procurement.transaction.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.core.model.PageResult;
import com.bone.procurement.transaction.application.command.AmendPurchaseOrderCommand;
import com.bone.procurement.transaction.application.command.CreatePurchaseOrderCommand;
import com.bone.procurement.transaction.domain.ProcurementErrorCodes;
import com.bone.procurement.transaction.domain.ProcurementErrors;
import com.bone.procurement.transaction.domain.model.po.PoAmendment;
import com.bone.procurement.transaction.domain.model.po.PoEvent;
import com.bone.procurement.transaction.domain.model.po.PoStatus;
import com.bone.procurement.transaction.domain.model.po.PurchaseOrder;
import com.bone.procurement.transaction.domain.model.po.PurchaseOrderLine;
import com.bone.procurement.transaction.domain.model.pricing.Money;
import com.bone.procurement.transaction.domain.port.ApprovalIdentityPort;
import com.bone.procurement.transaction.domain.port.VendorQueryPort;
import com.bone.procurement.transaction.domain.repository.PoAmendmentRepository;
import com.bone.procurement.transaction.domain.repository.PurchaseOrderLineRepository;
import com.bone.procurement.transaction.domain.repository.PurchaseOrderRepository;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Date;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 采购订单应用服务。
 *
 * <p>@NoDomainEvent：本期为单库本地事务切片，状态迁移均为内部状态迁移/终态到达，不发 DomainEvent； 跨上下文编排由后续 change 的 Orchestrator
 * 承担（E-5.4 豁免）。
 */
@Service
@NoDomainEvent
public class PurchaseOrderApplicationService {

  private final PurchaseOrderRepository poRepository;
  private final PurchaseOrderLineRepository lineRepository;
  private final PoAmendmentRepository amendmentRepository;
  private final VendorQueryPort vendorPort;
  private final OrderNoGenerator noGenerator;
  private final ApprovalIdentityPort approvalIdentity;

  public PurchaseOrderApplicationService(
      PurchaseOrderRepository poRepository,
      PurchaseOrderLineRepository lineRepository,
      PoAmendmentRepository amendmentRepository,
      VendorQueryPort vendorPort,
      OrderNoGenerator noGenerator,
      ApprovalIdentityPort approvalIdentity) {
    this.poRepository = poRepository;
    this.lineRepository = lineRepository;
    this.amendmentRepository = amendmentRepository;
    this.vendorPort = vendorPort;
    this.noGenerator = noGenerator;
    this.approvalIdentity = approvalIdentity;
  }

  @Transactional
  public PurchaseOrder create(CreatePurchaseOrderCommand cmd) {
    VendorQueryPort.VendorSnapshot vendor =
        vendorPort
            .findSnapshot(cmd.tenantId(), cmd.vendorPartyId())
            .orElseThrow(
                () ->
                    ProcurementErrors.of(
                        ProcurementErrorCodes.VENDOR_NOT_ACTIVE, "供应商不存在：" + cmd.vendorPartyId()));
    if (!vendor.isActiveVendor()) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.VENDOR_NOT_ACTIVE, "供应商交易资格未开通：" + vendor.vendorState());
    }
    // 法人隔离：供应商侧能解析出法人时须与订单一致；解析能力未装配（null）时不臆造匹配，
    // 但仍由 vendorState 闸门放行——该降级在验证报告中如实标注为本期边界。
    if (vendor.legalEntityId() != null && !vendor.legalEntityId().equals(cmd.legalEntityId())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.LEGAL_ENTITY_MISMATCH,
          "法人实体不匹配：订单=" + cmd.legalEntityId() + ", 供应商=" + vendor.legalEntityId());
    }

    List<PurchaseOrderLine> lines = buildLines(cmd.tenantId(), currencyOf(cmd), cmd.lines());
    Money total = sum(lines, currencyOf(cmd));
    if (cmd.declaredAmount() != null
        && total.amount().compareTo(cmd.declaredAmount().setScale(4, Money.ROUNDING)) != 0) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PO_AMOUNT_MISMATCH,
          "订单总额=" + cmd.declaredAmount() + ", 行合计=" + total.amount());
    }

    PurchaseOrder po = new PurchaseOrder();
    po.setTenantId(cmd.tenantId());
    po.setPoNo(noGenerator.nextPurchaseOrderNo(cmd.tenantId()));
    po.setPrNo(cmd.prNo());
    po.setContractNo(cmd.contractNo());
    po.setSourceType(cmd.sourceType() == null ? "DIRECT" : cmd.sourceType());
    po.setOrgId(cmd.orgId());
    po.setVendorPartyId(cmd.vendorPartyId());
    po.setLegalEntityId(cmd.legalEntityId());
    po.setStatus(PoStatus.DRAFT.name());
    po.setPoAmount(total.amount());
    po.setOriginalAmount(total.amount());
    po.setReceivedAmount(BigDecimal.ZERO.setScale(4));
    po.setCurrency(total.currency());
    po.setTaxAmount(BigDecimal.ZERO.setScale(4));
    po.setFxRate(cmd.fxRate());
    po.setFxSource(cmd.fxSource());
    po.setTaxCodeVersion(cmd.taxCodeVersion());
    po.setBudgetRef(cmd.budgetRef());
    po.setVersion(0);
    po.setCreatedAt(new Date());
    po.setUpdatedAt(new Date());
    Long poId = poRepository.save(po);
    po.setId(poId);
    for (PurchaseOrderLine line : lines) {
      line.setPoId(poId);
      line.setCreatedAt(new Date());
      line.setUpdatedAt(new Date());
      lineRepository.save(line);
    }
    return po;
  }

  /** 审批：SUBMITTED → APPROVED；审批人取登录态，未知身份或跨租户拒绝。 */
  @Transactional
  public PurchaseOrder approve(Long tenantId, String poNo) {
    ApprovalIdentityPort.Actor actor = approvalIdentity.current();
    if (actor == null || actor.userId() == null) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_APPROVER_UNKNOWN, "无法解析审批人身份，禁止审批：" + poNo);
    }
    if (!tenantId.equals(actor.tenantId())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_APPROVAL_FORBIDDEN,
          "审批人租户=" + actor.tenantId() + " 与订单租户=" + tenantId + " 不一致");
    }
    PurchaseOrder po =
        poRepository
            .findByNo(tenantId, poNo)
            .orElseThrow(() -> ProcurementErrors.of("PO_NOT_FOUND", poNo));
    if (PoStatus.CLOSED.name().equals(po.getStatus())
        || PoStatus.CANCELLED.name().equals(po.getStatus())) {
      throw ProcurementErrors.of(ProcurementErrorCodes.TERMINAL_WRITE_BACK, poNo);
    }
    po.setStatus(PoStatus.transition(PoStatus.valueOf(po.getStatus()), PoEvent.APPROVE).name());
    po.setUpdatedAt(new Date());
    poRepository.save(po);
    return po;
  }

  /** 下达：冻结价格快照。缺快照输入（汇率/税码版本缺失且系统未配置默认）→ 31405。 */
  @Transactional
  public PurchaseOrder send(Long tenantId, String poNo) {
    PurchaseOrder po =
        poRepository
            .findByNo(tenantId, poNo)
            .orElseThrow(() -> ProcurementErrors.of("PO_NOT_FOUND", poNo));
    if (PoStatus.CLOSED.name().equals(po.getStatus())
        || PoStatus.CANCELLED.name().equals(po.getStatus())) {
      throw ProcurementErrors.of(ProcurementErrorCodes.TERMINAL_WRITE_BACK, poNo);
    }
    // 本期快照依赖逐行净价与税码版本；缺任一即拒绝下达（M4-10）
    if (po.getTaxCodeVersion() == null || po.getTaxCodeVersion().isBlank()) {
      throw ProcurementErrors.of(ProcurementErrorCodes.PRICE_SNAPSHOT_MISSING, "缺税码版本：" + poNo);
    }
    List<PurchaseOrderLine> lines = lineRepository.findByPoId(tenantId, po.getId());
    if (lines.isEmpty()) {
      throw ProcurementErrors.of(ProcurementErrorCodes.PRICE_SNAPSHOT_MISSING, "缺订单行快照输入：" + poNo);
    }
    po.setStatus(PoStatus.transition(PoStatus.valueOf(po.getStatus()), PoEvent.SEND).name());
    po.setUpdatedAt(new Date());
    poRepository.save(po);
    return po;
  }

  /**
   * 整单改单（2017 版规则）：金额只能减，不得超过原始金额；已收货须先退接收。
   *
   * <p>允许 DRAFT/SUBMITTED/APPROVED/SENT；已下达订单改单后仍须保留税码版本，否则拒绝。
   *
   * <p>改单审批留痕：改单人从登录态取（不接受命令自报），改单前后金额与行数写入 {@link PoAmendment}， 与 PO 主表同事务落库，保证留痕不可缺失。
   */
  @Transactional
  public PurchaseOrder amend(Long tenantId, String poNo, AmendPurchaseOrderCommand cmd) {
    if (cmd.reason() == null || cmd.reason().isBlank()) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PO_AMEND_REASON_REQUIRED, "改单必须填写原因：" + poNo);
    }
    ApprovalIdentityPort.Actor actor = approvalIdentity.current();
    if (actor == null || actor.userId() == null) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_APPROVER_UNKNOWN, "无法解析改单人身份，禁止改单：" + poNo);
    }
    if (!tenantId.equals(actor.tenantId())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_APPROVAL_FORBIDDEN,
          "改单人租户=" + actor.tenantId() + " 与订单租户=" + tenantId + " 不一致");
    }
    PurchaseOrder po =
        poRepository
            .findByNo(tenantId, poNo)
            .orElseThrow(() -> ProcurementErrors.of("PO_NOT_FOUND", poNo));
    PoStatus current = PoStatus.valueOf(po.getStatus());
    Set<PoStatus> amendable =
        EnumSet.of(PoStatus.DRAFT, PoStatus.SUBMITTED, PoStatus.APPROVED, PoStatus.SENT);
    if (!amendable.contains(current)) {
      throw ProcurementErrors.of(ProcurementErrorCodes.INVALID_TRANSITION, "当前状态不可改单：" + current);
    }
    if (po.getReceivedAmount() != null && po.getReceivedAmount().signum() > 0) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PO_AMEND_AFTER_RECEIPT,
          "已收货订单须先退接收再改单，已收货金额=" + po.getReceivedAmount());
    }
    String taxCodeVersion =
        cmd.taxCodeVersion() == null || cmd.taxCodeVersion().isBlank()
            ? po.getTaxCodeVersion()
            : cmd.taxCodeVersion();
    if (current == PoStatus.SENT && (taxCodeVersion == null || taxCodeVersion.isBlank())) {
      throw ProcurementErrors.of(ProcurementErrorCodes.PRICE_SNAPSHOT_MISSING, "缺税码版本：" + poNo);
    }

    List<PurchaseOrderLine> existingLines = lineRepository.findByPoId(tenantId, po.getId());
    BigDecimal beforeAmount = po.getPoAmount();
    int beforeLineCount = existingLines.size();

    List<PurchaseOrderLine> newLines = buildLines(tenantId, po.getCurrency(), cmd.lines());
    Money total = sum(newLines, po.getCurrency());
    BigDecimal original =
        po.getOriginalAmount() == null ? po.getPoAmount() : po.getOriginalAmount();
    if (total.amount().compareTo(original) > 0) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PO_AMEND_ABOVE_ORIGINAL,
          "改单金额=" + total.amount() + ", 原始金额=" + original + "，只允许下调");
    }
    if (cmd.declaredAmount() != null
        && total.amount().compareTo(cmd.declaredAmount().setScale(4, Money.ROUNDING)) != 0) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PO_AMOUNT_MISMATCH,
          "改单声明总额=" + cmd.declaredAmount() + ", 行合计=" + total.amount());
    }

    lineRepository.removeByPoId(tenantId, po.getId());
    Date now = new Date();
    for (PurchaseOrderLine line : newLines) {
      line.setPoId(po.getId());
      line.setCreatedAt(now);
      line.setUpdatedAt(now);
      lineRepository.save(line);
    }
    po.setOriginalAmount(original);
    po.setPoAmount(total.amount());
    po.setTaxCodeVersion(taxCodeVersion);
    po.setUpdatedAt(now);
    poRepository.save(po);

    recordAmendment(
        tenantId,
        po,
        beforeAmount,
        beforeLineCount,
        total.amount(),
        newLines.size(),
        cmd.reason(),
        actor.userId(),
        now);
    return po;
  }

  /** 改单留痕写入：与 PO 主表同事务，amendment_no 取已有改单笔数 + 1。 */
  private void recordAmendment(
      Long tenantId,
      PurchaseOrder po,
      BigDecimal beforeAmount,
      int beforeLineCount,
      BigDecimal afterAmount,
      int afterLineCount,
      String reason,
      Long amendedBy,
      Date now) {
    PoAmendment a = new PoAmendment();
    a.setTenantId(tenantId);
    a.setPoId(po.getId());
    a.setPoNo(po.getPoNo());
    a.setAmendmentNo((int) amendmentRepository.countByPoId(tenantId, po.getId()) + 1);
    a.setAmendedBy(amendedBy);
    a.setAmendedAt(now);
    a.setBeforeAmount(beforeAmount);
    a.setAfterAmount(afterAmount);
    a.setBeforeLineCount(beforeLineCount);
    a.setAfterLineCount(afterLineCount);
    a.setReason(reason);
    a.setVersion(0);
    amendmentRepository.save(a);
  }

  /** 改单留痕列表（只读）：按 amendment_no 升序返回，供详情页回溯每次改单。 */
  public List<PoAmendment> amendments(Long tenantId, String poNo) {
    PurchaseOrder po =
        poRepository
            .findByNo(tenantId, poNo)
            .orElseThrow(() -> ProcurementErrors.of("PO_NOT_FOUND", poNo));
    return amendmentRepository.findByPoId(tenantId, po.getId());
  }

  /** 通用状态推进（本期仅用于终态回写探针；生产入口见 submit/send）。 */
  @Transactional
  public PurchaseOrder transition(Long tenantId, String poNo, String event) {
    PurchaseOrder po =
        poRepository
            .findByNo(tenantId, poNo)
            .orElseThrow(() -> ProcurementErrors.of("PO_NOT_FOUND", poNo));
    if (PoStatus.CLOSED.name().equals(po.getStatus())
        || PoStatus.CANCELLED.name().equals(po.getStatus())) {
      throw ProcurementErrors.of(ProcurementErrorCodes.TERMINAL_WRITE_BACK, poNo);
    }
    PoEvent poEvent = PoEvent.valueOf(event);
    po.setStatus(PoStatus.transition(PoStatus.valueOf(po.getStatus()), poEvent).name());
    po.setUpdatedAt(new Date());
    poRepository.save(po);
    return po;
  }

  /** 列表分页（只读）：按租户锚定，status 可选过滤。 */
  @Transactional(readOnly = true)
  public PageResult<PurchaseOrder> list(Long tenantId, String status, int page, int size) {
    int safePage = Math.max(page, 1);
    int safeSize = Math.min(Math.max(size, 1), 200);
    return poRepository.findPage(tenantId, status, safePage, safeSize);
  }

  /** 详情查询（只读）。 */
  public java.util.Optional<PurchaseOrder> findByNo(Long tenantId, String poNo) {
    return poRepository.findByNo(tenantId, poNo);
  }

  /** 订单行（只读）：供详情页与履约侧数量校验使用。 */
  public List<PurchaseOrderLine> lines(Long tenantId, String poNo) {
    PurchaseOrder po =
        poRepository
            .findByNo(tenantId, poNo)
            .orElseThrow(() -> ProcurementErrors.of("PO_NOT_FOUND", poNo));
    return lineRepository.findByPoId(tenantId, po.getId());
  }

  /**
   * 收货回写（履约事实的唯一写入口）：由履约上下文在确认收货/退货后调用。
   *
   * <p>不裁决收货数量与 PO 的匹配（履约侧已校验），只负责金额累积与 PO 状态推进；累计收货金额 不得超过订单金额，越界 fail-closed。
   */
  @Transactional
  public PurchaseOrder applyReceipt(
      Long tenantId, String poNo, BigDecimal receivedAmount, boolean fullyReceived) {
    PurchaseOrder po =
        poRepository
            .findByNo(tenantId, poNo)
            .orElseThrow(() -> ProcurementErrors.of("PO_NOT_FOUND", poNo));
    BigDecimal amount = receivedAmount == null ? BigDecimal.ZERO : receivedAmount;
    if (amount.compareTo(po.getPoAmount()) > 0) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.GR_OVER_RECEIPT, "累计收货金额=" + amount + ", 订单金额=" + po.getPoAmount());
    }
    PoStatus current = PoStatus.valueOf(po.getStatus());
    PoEvent event;
    if (fullyReceived) {
      event = PoEvent.RECEIVE_FULL;
    } else if (amount.signum() == 0) {
      event = PoEvent.RETURN_ALL;
    } else if (current == PoStatus.FULLY_RECEIVED) {
      event = PoEvent.RETURN_PARTIAL;
    } else {
      event = PoEvent.RECEIVE_PARTIAL;
    }
    po.setStatus(PoStatus.transition(current, event).name());
    po.setReceivedAmount(amount.setScale(4, Money.ROUNDING));
    po.setUpdatedAt(new Date());
    poRepository.save(po);
    return po;
  }

  private List<PurchaseOrderLine> buildLines(
      Long tenantId, String currency, List<CreatePurchaseOrderCommand.Line> inputs) {
    List<PurchaseOrderLine> lines = new ArrayList<>();
    int no = 1;
    for (CreatePurchaseOrderCommand.Line l : inputs) {
      Money netPrice = Money.of(l.netPrice(), currency);
      Money lineAmount = netPrice.times(l.quantity()).times(BigDecimal.ONE.add(l.taxRate()));
      PurchaseOrderLine line = new PurchaseOrderLine();
      line.setTenantId(tenantId);
      line.setLineNo(no++);
      line.setItemId(l.itemId());
      line.setItemName(l.itemName());
      line.setQuantity(l.quantity());
      line.setUnit(l.unit());
      line.setNetPrice(netPrice.amount());
      line.setTaxRate(l.taxRate());
      line.setLineAmount(lineAmount.amount());
      line.setCurrency(currency);
      line.setVersion(0);
      lines.add(line);
    }
    return lines;
  }

  private Money sum(List<PurchaseOrderLine> lines, String currency) {
    Money total = Money.of(BigDecimal.ZERO, currency);
    for (PurchaseOrderLine l : lines) {
      total = total.plus(Money.of(l.getLineAmount(), currency));
    }
    return total;
  }

  private String currencyOf(CreatePurchaseOrderCommand cmd) {
    return "CNY";
  }
}
