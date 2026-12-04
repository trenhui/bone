package com.bone.procurement.fulfillment.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.procurement.fulfillment.application.command.InvoiceCommand;
import com.bone.procurement.fulfillment.domain.FulfillmentErrorCodes;
import com.bone.procurement.fulfillment.domain.FulfillmentErrors;
import com.bone.procurement.fulfillment.domain.model.invoice.InvoiceStatus;
import com.bone.procurement.fulfillment.domain.model.invoice.InvoiceSubmission;
import com.bone.procurement.fulfillment.domain.model.invoice.InvoiceType;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort;
import com.bone.procurement.fulfillment.domain.port.FinanceAclPort.FinanceMatchEvent;
import com.bone.procurement.fulfillment.domain.port.PoQueryPort;
import com.bone.procurement.fulfillment.domain.port.ToleranceConfigPort;
import com.bone.procurement.fulfillment.domain.port.VendorIdentityPort;
import com.bone.procurement.fulfillment.domain.repository.InvoiceSubmissionRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Date;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 自助开票应用服务：去重 + 未开票余额 + TDS 校验 + 只提交不裁决。
 *
 * <p>997 语法回执只推进到 MATCH_PENDING；Finance 匹配结果经 applyFinanceResult 回写，采购域无放行入口（PA-04）。
 */
@Service
@NoDomainEvent
public class InvoiceSubmissionApplicationService {

  private final InvoiceSubmissionRepository repository;
  private final PoQueryPort poQuery;
  private final VendorIdentityPort identity;
  private final ToleranceConfigPort tolerance;
  private final FinanceAclPort financeAcl;
  private final IrExceptionService irExceptionService;
  private final ReceivedAmountCalculator receivedAmountCalculator;

  public InvoiceSubmissionApplicationService(
      InvoiceSubmissionRepository repository,
      PoQueryPort poQuery,
      VendorIdentityPort identity,
      ToleranceConfigPort tolerance,
      FinanceAclPort financeAcl,
      IrExceptionService irExceptionService,
      ReceivedAmountCalculator receivedAmountCalculator) {
    this.repository = repository;
    this.poQuery = poQuery;
    this.identity = identity;
    this.tolerance = tolerance;
    this.financeAcl = financeAcl;
    this.irExceptionService = irExceptionService;
    this.receivedAmountCalculator = receivedAmountCalculator;
  }

  @Transactional
  public InvoiceSubmission submit(InvoiceCommand cmd) {
    String vendor = requireIdentity();
    // INV-07 / M5-2：(tenant, invoice_no, vendor) 去重
    Optional<InvoiceSubmission> existing =
        repository.findByDedupKey(cmd.tenantId(), cmd.invoiceNo(), vendor);
    if (existing.isPresent()) {
      throw FulfillmentErrors.of(FulfillmentErrorCodes.INVOICE_DUPLICATE, cmd.invoiceNo());
    }

    InvoiceType type = InvoiceType.of(cmd.invoiceType());
    if (type == InvoiceType.MILESTONE && isBlank(cmd.milestoneRef())) {
      throw FulfillmentErrors.of(FulfillmentErrorCodes.INVOICE_TYPE_INVALID, "里程碑开票必须提供里程碑编号");
    }
    if (type == InvoiceType.SETTLEMENT && !isSettlementPeriod(cmd.settlementPeriod())) {
      throw FulfillmentErrors.of(
          FulfillmentErrorCodes.INVOICE_TYPE_INVALID, "结算开票必须提供 yyyy-MM 结算周期");
    }
    if (type != InvoiceType.POST_PAYMENT && isBlank(cmd.poNo())) {
      throw FulfillmentErrors.of(FulfillmentErrorCodes.INVOICE_TYPE_INVALID, "里程碑/结算开票必须引用采购订单");
    }

    // TDS 校验：Σ IT1 ± SAC，逐行舍入后汇总；超容差拒收并生成例外（由调用方/异常落台账）
    BigDecimal computed = sumLines(cmd);
    BigDecimal tol = tolerance.tolerance(cmd.tenantId(), vendor, cmd.category());
    BigDecimal diff = cmd.amount().subtract(computed).abs();
    if (diff.compareTo(tol) > 0) {
      throw FulfillmentErrors.of(
          FulfillmentErrorCodes.ASN_GR_MISMATCH,
          "TDS 差额=" + diff + " 超容差=" + tol + "（发票 " + cmd.invoiceNo() + "）");
    }

    // INV-08 / M5-5：金额 ≤ PO 未开票余额
    if (cmd.poNo() != null && !cmd.poNo().isBlank()) {
      PoQueryPort.PoSnapshot po =
          poQuery
              .findByNo(cmd.tenantId(), cmd.poNo())
              .orElseThrow(() -> FulfillmentErrors.of("PO_NOT_FOUND", cmd.poNo()));
      if (po.vendorPartyId() == null || !po.vendorPartyId().equals(vendor)) {
        throw FulfillmentErrors.of(FulfillmentErrorCodes.VENDOR_SCOPE_FORBIDDEN, "非本供应商的 PO");
      }
      if (cmd.amount().compareTo(po.openAmount()) > 0) {
        throw FulfillmentErrors.of(
            FulfillmentErrorCodes.INVOICE_OVER_BALANCE,
            "发票金额=" + cmd.amount() + ", 未开票余额=" + po.openAmount());
      }
      // INV-09：后付型收货驱动开票。里程碑/结算型不走收货门禁，但仍受上方未开票余额约束。
      if (type == InvoiceType.POST_PAYMENT) {
        ReceivedAmountCalculator.Received received =
            receivedAmountCalculator.calculate(cmd.tenantId(), cmd.poNo());
        BigDecimal receivedAmount = received == null ? BigDecimal.ZERO : received.amount();
        if (receivedAmount.signum() == 0) {
          throw FulfillmentErrors.of(
              FulfillmentErrorCodes.INVOICE_BEFORE_RECEIPT, "未收货不可开票：" + cmd.poNo());
        }
        if (cmd.amount().compareTo(receivedAmount) > 0) {
          throw FulfillmentErrors.of(
              FulfillmentErrorCodes.INVOICE_OVER_RECEIVED,
              "发票金额=" + cmd.amount() + ", 已收货金额=" + receivedAmount);
        }
      }
    }

    InvoiceSubmission inv = new InvoiceSubmission();
    inv.setTenantId(cmd.tenantId());
    inv.setInvoiceNo(cmd.invoiceNo());
    inv.setVendorPartyId(vendor);
    inv.setPoNo(cmd.poNo());
    inv.setInvoiceType(type.name());
    inv.setMilestoneRef(type == InvoiceType.MILESTONE ? cmd.milestoneRef() : null);
    inv.setSettlementPeriod(type == InvoiceType.SETTLEMENT ? cmd.settlementPeriod() : null);
    inv.setAmount(cmd.amount());
    inv.setTax(cmd.tax() == null ? BigDecimal.ZERO : cmd.tax());
    inv.setCurrency(cmd.currency() == null ? "CNY" : cmd.currency());
    inv.setLinesJson(toJson(cmd));
    inv.setStatus(InvoiceStatus.DRAFT.name());
    inv.setVersion(0);
    Date now = new Date();
    inv.setCreatedAt(now);
    inv.setUpdatedAt(now);
    Long id = repository.save(inv);
    inv.setId(id);
    return inv;
  }

  /** 997 语法回执：只 SUBMITTED → MATCH_PENDING，绝不置 MATCHED（M5-7）。 */
  @Transactional
  public InvoiceSubmission applySyntaxAck(Long tenantId, String invoiceNo) {
    String vendor = requireIdentity();
    InvoiceSubmission inv = requireOwned(tenantId, invoiceNo, vendor);
    inv.setStatus(
        InvoiceStatus.transition(
                InvoiceStatus.valueOf(inv.getStatus()), InvoiceStatus.Event.finance_ack)
            .name());
    repository.save(inv);
    return inv;
  }

  /**
   * Finance 匹配结果回写（只回写不裁决；PA-04）：MATCH_PENDING → MATCHED/BLOCKED。
   *
   * <p>保留此签名供既有领域夹具调用；内部统一委托 {@link #receiveFinanceMatch}，确保不存在绕过 租户锚定、幂等、状态机与 IR
   * 例外的旁路（任何公开入口都不得无条件 setStatus）。
   */
  @Transactional
  public InvoiceSubmission applyFinanceResult(
      Long tenantId,
      String invoiceNo,
      String vendorPartyId,
      String matchStatus,
      String financeEventId) {
    return receiveFinanceMatch(
        tenantId,
        new FinanceMatchEvent(tenantId, invoiceNo, vendorPartyId, matchStatus, financeEventId));
  }

  /**
   * Finance 匹配结果事件入口（运行期唯一回写路径，PA-04）。
   *
   * <p>租户锚定、供应商归属、event_id 幂等、状态机迁移、IR 例外生成全在此完成；采购侧无放行接口。 任一校验失败或 Finance 不可用一律 fail-closed：保持
   * MATCH_PENDING、不生成例外。
   */
  @Transactional
  public InvoiceSubmission receiveFinanceMatch(Long tenantId, FinanceMatchEvent event) {
    if (tenantId == null || event == null || !tenantId.equals(event.tenantId())) {
      throw FulfillmentErrors.of(FulfillmentErrorCodes.VENDOR_SCOPE_FORBIDDEN, "事件租户不一致");
    }
    if (!financeAcl.isAvailable()) {
      // 上游不可用：不推断结果，保持状态（M5-11）
      return repository
          .findByDedupKey(tenantId, event.invoiceNo(), event.vendorPartyId())
          .orElseThrow(() -> FulfillmentErrors.of("INVOICE_NOT_FOUND", event.invoiceNo()));
    }
    InvoiceSubmission inv =
        repository
            .findByDedupKey(tenantId, event.invoiceNo(), event.vendorPartyId())
            .orElseThrow(
                () ->
                    FulfillmentErrors.of(FulfillmentErrorCodes.VENDOR_SCOPE_FORBIDDEN, "非本供应商的发票"));
    // 幂等：同一 (tenant, event_id) 只处理一次
    if (event.eventId() != null && event.eventId().equals(inv.getFinanceEventId())) {
      return inv;
    }
    String status = event.matchStatus();
    InvoiceStatus.Event transition;
    if ("MATCHED".equals(status)) {
      transition = InvoiceStatus.Event.invoice_matched;
    } else if ("EXCEPTION".equals(status) || "REVIEW".equals(status)) {
      transition = InvoiceStatus.Event.exception_raised;
    } else {
      return inv; // 未知状态 fail-closed
    }
    InvoiceStatus current = InvoiceStatus.valueOf(inv.getStatus());
    if (!InvoiceStatus.canTransition(current, transition)) {
      return inv; // 非法来源态（如 BLOCKED 试图放行）fail-closed
    }
    inv.setStatus(InvoiceStatus.transition(current, transition).name());
    inv.setFinanceEventId(event.eventId());
    repository.save(inv);
    if ("EXCEPTION".equals(status) || "REVIEW".equals(status)) {
      // exceptionNo 带 eventId 保证 (tenant, exception_no) 唯一；exceptionCode 固定使 (tenant,invoice,code)
      // 去重稳定——同一发票的 EXCEPTION/REVIEW 复用例外而非撞唯一键；截断到 DDL VARCHAR(64)
      String exceptionNo = "IR-" + event.invoiceNo() + "-" + event.eventId();
      if (exceptionNo.length() > 64) {
        exceptionNo = exceptionNo.substring(0, 64);
      }
      irExceptionService.raise(tenantId, exceptionNo, event.invoiceNo(), "MATCH_EXCEPTION", status);
    }
    return inv;
  }

  /** 采购域越权放行必须被拒绝（M5-6）。 */
  public void rejectProcurementRelease() {
    throw FulfillmentErrors.of(FulfillmentErrorCodes.PROCUREMENT_RELEASE_FORBIDDEN, "采购域无发票放行权限");
  }

  private InvoiceSubmission requireOwned(Long tenantId, String invoiceNo, String vendor) {
    InvoiceSubmission inv =
        repository
            .findByDedupKey(tenantId, invoiceNo, vendor)
            .orElseThrow(
                () ->
                    FulfillmentErrors.of(FulfillmentErrorCodes.VENDOR_SCOPE_FORBIDDEN, "非本供应商的发票"));
    return inv;
  }

  private String requireIdentity() {
    try {
      return identity.requireVendorPartyId();
    } catch (IllegalStateException e) {
      throw FulfillmentErrors.of(FulfillmentErrorCodes.VENDOR_SCOPE_FORBIDDEN, "无供应商身份");
    }
  }

  private static boolean isBlank(String value) {
    return value == null || value.isBlank();
  }

  private static boolean isSettlementPeriod(String value) {
    return value != null && value.trim().matches("\\d{4}-(0[1-9]|1[0-2])");
  }

  private BigDecimal sumLines(InvoiceCommand cmd) {
    BigDecimal total = BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
    if (cmd.lines() != null) {
      for (InvoiceCommand.InvoiceLine l : cmd.lines()) {
        BigDecimal amount =
            l.amount() == null
                ? l.qty().multiply(l.price()).setScale(4, RoundingMode.HALF_UP)
                : l.amount().setScale(4, RoundingMode.HALF_UP);
        total = total.add(amount);
      }
    }
    return total;
  }

  private String toJson(InvoiceCommand cmd) {
    // 不回传 PII；仅保存行金额结构
    return "[TDS," + cmd.amount().toPlainString() + "," + cmd.currency() + "]";
  }
}
