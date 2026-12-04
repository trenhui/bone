package com.bone.procurement.flow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.core.exception.BizException;
import com.bone.procurement.contract.application.ContractApplicationService;
import com.bone.procurement.sourcing.application.SourcingApplicationService;
import com.bone.procurement.transaction.application.PurchaseOrderApplicationService;
import com.bone.procurement.transaction.application.RequisitionApplicationService;
import com.bone.procurement.transaction.application.command.CreatePurchaseOrderCommand;
import com.bone.procurement.transaction.domain.model.po.PurchaseOrder;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionStatus;
import java.math.BigDecimal;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** P2P 编排不变量：合同价格取数、额度占用先于建单、取消释放额度。 */
@ExtendWith(MockitoExtension.class)
class ProcurementFlowApplicationServiceTest {

  @Mock ContractApplicationService contractService;
  @Mock PurchaseOrderApplicationService poService;
  @Mock RequisitionApplicationService requisitionService;
  @Mock SourcingApplicationService sourcingService;

  private ProcurementFlowApplicationService service;

  @BeforeEach
  void setUp() {
    service =
        new ProcurementFlowApplicationService(
            contractService, poService, requisitionService, sourcingService);
  }

  private Requisition pr(RequisitionStatus status) {
    Requisition r = new Requisition();
    r.setTenantId(1L);
    r.setPrNo("PR-1");
    r.setStatus(status.name());
    r.setTotalAmount(new BigDecimal("500.0000"));
    r.setCurrency("CNY");
    return r;
  }

  @Test
  void 审批通过请购一键生成寻源项目并回挂PR() {
    when(requisitionService.findByNo(1L, "PR-1"))
        .thenReturn(Optional.of(pr(RequisitionStatus.APPROVED)));
    when(sourcingService.createProject(
            eq(1L),
            eq("SRC-PR-1"),
            eq("CAT-1"),
            eq(new BigDecimal("500.0000")),
            eq("CNY"),
            eq("RFQ"),
            eq("buyer-1"),
            eq("RFX-PR-1"),
            eq("RFQ"),
            any(Date.class),
            eq("PR-1")))
        .thenReturn(77L);

    ProcurementFlowApplicationService.SourcingStarted started =
        service.startSourcingFromPr(
            new ProcurementFlowApplicationService.StartSourcingCommand(
                1L, "PR-1", "CAT-1", "buyer-1", null, null, null));

    assertThat(started.projectNo()).isEqualTo("SRC-PR-1");
    assertThat(started.rfxNo()).isEqualTo("RFX-PR-1");
    assertThat(started.projectId()).isEqualTo(77L);
  }

  @Test
  void 未审批请购不可发起寻源() {
    when(requisitionService.findByNo(1L, "PR-1"))
        .thenReturn(Optional.of(pr(RequisitionStatus.SUBMITTED)));

    assertThatThrownBy(
            () ->
                service.startSourcingFromPr(
                    new ProcurementFlowApplicationService.StartSourcingCommand(
                        1L, "PR-1", "CAT-1", "buyer-1", null, null, null)))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("409");
    verify(sourcingService, never())
        .createProject(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any());
  }

  @Test
  void 合同下单先占额度再建单且价格全部来自合同() {
    when(contractService.quote(any(), any(), any(), any(), any()))
        .thenReturn(
            new ContractApplicationService.PriceQuote(
                "CT-1", "SUP-1", 100L, "CNY", new BigDecimal("10.0000"), new BigDecimal("0.13")));
    PurchaseOrder created = new PurchaseOrder();
    created.setPoNo("PO-1");
    when(poService.create(any())).thenReturn(created);

    ProcurementFlowApplicationService.CreatePoFromContractCommand cmd =
        new ProcurementFlowApplicationService.CreatePoFromContractCommand(
            1L,
            2L,
            "CT-1",
            100L,
            null,
            List.of(
                new ProcurementFlowApplicationService.CreatePoFromContractCommand.Line(
                    "ITEM-1", "物料1", BigDecimal.TEN, "个")));

    PurchaseOrder result = service.createPoFromContract(cmd);

    assertThat(result.getPoNo()).isEqualTo("PO-1");
    ArgumentCaptor<CreatePurchaseOrderCommand> captor =
        ArgumentCaptor.forClass(CreatePurchaseOrderCommand.class);
    verify(contractService).reserve(1L, "CT-1", new BigDecimal("113.0000").setScale(4));
    verify(poService).create(captor.capture());
    CreatePurchaseOrderCommand poCmd = captor.getValue();
    assertThat(poCmd.contractNo()).isEqualTo("CT-1");
    assertThat(poCmd.sourceType()).isEqualTo("CONTRACT");
    assertThat(poCmd.vendorPartyId()).isEqualTo("SUP-1");
    assertThat(poCmd.lines().get(0).netPrice()).isEqualByComparingTo("10.0000");
    assertThat(poCmd.lines().get(0).taxRate()).isEqualByComparingTo("0.13");
  }

  @Test
  void 合同订单下调金额释放差额() {
    PurchaseOrder before = new PurchaseOrder();
    before.setPoNo("PO-1");
    before.setContractNo("CT-1");
    before.setPoAmount(new BigDecimal("113.0000"));
    when(poService.findByNo(1L, "PO-1")).thenReturn(Optional.of(before));
    PurchaseOrder after = new PurchaseOrder();
    after.setPoNo("PO-1");
    after.setPoAmount(new BigDecimal("100.0000"));
    when(poService.amend(any(), any(), any())).thenReturn(after);

    service.amendPurchaseOrder(
        1L,
        "PO-1",
        new ProcurementFlowApplicationService.AmendPoCommand(1L, null, null, "价格调整", List.of()));

    verify(contractService).release(1L, "CT-1", new BigDecimal("13.0000"));
  }

  @Test
  void 合同订单回调金额补占差额() {
    PurchaseOrder before = new PurchaseOrder();
    before.setPoNo("PO-1");
    before.setContractNo("CT-1");
    before.setPoAmount(new BigDecimal("113.0000"));
    when(poService.findByNo(1L, "PO-1")).thenReturn(Optional.of(before));
    PurchaseOrder after = new PurchaseOrder();
    after.setPoNo("PO-1");
    after.setPoAmount(new BigDecimal("120.0000"));
    when(poService.amend(any(), any(), any())).thenReturn(after);

    service.amendPurchaseOrder(
        1L,
        "PO-1",
        new ProcurementFlowApplicationService.AmendPoCommand(1L, null, null, "价格调整", List.of()));

    verify(contractService).reserve(1L, "CT-1", new BigDecimal("7.0000"));
  }

  @Test
  void 取消合同订单释放已占额度() {
    PurchaseOrder po = new PurchaseOrder();
    po.setPoNo("PO-1");
    po.setContractNo("CT-1");
    po.setPoAmount(new BigDecimal("113.0000"));
    when(poService.findByNo(1L, "PO-1")).thenReturn(Optional.of(po));
    PurchaseOrder cancelled = new PurchaseOrder();
    cancelled.setPoNo("PO-1");
    cancelled.setStatus("CANCELLED");
    when(poService.transition(1L, "PO-1", "CANCEL")).thenReturn(cancelled);

    PurchaseOrder result = service.cancelPurchaseOrder(1L, "PO-1");

    assertThat(result.getStatus()).isEqualTo("CANCELLED");
    verify(contractService).release(1L, "CT-1", new BigDecimal("113.0000"));
  }

  @Test
  void 取消直接订单不触碰合同额度() {
    PurchaseOrder po = new PurchaseOrder();
    po.setPoNo("PO-1");
    po.setPoAmount(new BigDecimal("50.0000"));
    when(poService.findByNo(1L, "PO-1")).thenReturn(Optional.of(po));
    when(poService.transition(1L, "PO-1", "CANCEL")).thenReturn(po);

    service.cancelPurchaseOrder(1L, "PO-1");

    verify(contractService, never()).release(any(), any(), any());
  }
}
