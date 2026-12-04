package com.bone.procurement.transaction.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.*;

import com.bone.core.exception.BizException;
import com.bone.core.model.PageResult;
import com.bone.procurement.transaction.application.command.ConvertRequisitionLinesCommand;
import com.bone.procurement.transaction.application.command.CreatePurchaseOrderCommand;
import com.bone.procurement.transaction.application.command.CreateRequisitionCommand;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionLine;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionStatus;
import com.bone.procurement.transaction.domain.port.ApprovalIdentityPort;
import com.bone.procurement.transaction.domain.repository.RequisitionLineRepository;
import com.bone.procurement.transaction.domain.repository.RequisitionRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** 请购单生命周期：建单（行合计）、提交、审批、转单前提、转单失败状态不变、终态保护。 */
@ExtendWith(MockitoExtension.class)
class RequisitionApplicationServiceTest {

  @Mock RequisitionRepository repo;
  @Mock RequisitionLineRepository lineRepo;
  @Mock OrderNoGenerator noGen;
  @Mock PurchaseOrderApplicationService poService;

  private RequisitionApplicationService service;
  private final Long tenant = 1L;
  private ApprovalIdentityPort.Actor actor;

  @BeforeEach
  void setUp() {
    actor = new ApprovalIdentityPort.Actor(tenant, 3L, "bob");
    service = new RequisitionApplicationService(repo, lineRepo, noGen, poService, () -> actor);
  }

  private Requisition requisition(RequisitionStatus status) {
    Requisition r = new Requisition();
    r.setTenantId(tenant);
    r.setPrNo("PR-2026-000001");
    r.setStatus(status.name());
    r.setTotalAmount(new BigDecimal("100.0000"));
    r.setVersion(0);
    return r;
  }

  private CreateRequisitionCommand command(BigDecimal declared) {
    return new CreateRequisitionCommand(
        tenant,
        2L,
        1L,
        3L,
        "办公用品",
        false,
        "杭州市",
        null,
        null,
        null,
        "CNY",
        null,
        declared,
        null,
        null,
        List.of(
            new CreateRequisitionCommand.Line(
                "ITEM-1",
                "物料1",
                "CAT-1",
                new BigDecimal("1"),
                "个",
                new BigDecimal("100.0000"),
                BigDecimal.ZERO,
                null)));
  }

  @Test
  void 资产类未指定收货人被拒31424() {
    CreateRequisitionCommand asset =
        new CreateRequisitionCommand(
            tenant,
            2L,
            1L,
            3L,
            "资产采购",
            true,
            "杭州市",
            null,
            null,
            null,
            "CNY",
            null,
            null,
            null,
            null,
            List.of(
                new CreateRequisitionCommand.Line(
                    "ITEM-1",
                    "资产1",
                    "CAT-1",
                    BigDecimal.ONE,
                    "个",
                    new BigDecimal("100.0000"),
                    BigDecimal.ZERO,
                    null)));
    assertThatThrownBy(() -> service.create(asset))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31424");
  }

  @Test
  void 补提关联不存在的原PR被拒31425() {
    when(repo.hasNo(tenant, "PR-OLD-1")).thenReturn(false);
    CreateRequisitionCommand replenish =
        new CreateRequisitionCommand(
            tenant,
            2L,
            1L,
            3L,
            "补提",
            false,
            "杭州市",
            null,
            "PR-OLD-1",
            null,
            "CNY",
            null,
            null,
            null,
            null,
            List.of(
                new CreateRequisitionCommand.Line(
                    "ITEM-1",
                    "物料1",
                    "CAT-1",
                    BigDecimal.ONE,
                    "个",
                    new BigDecimal("100.0000"),
                    BigDecimal.ZERO,
                    null)));
    assertThatThrownBy(() -> service.create(replenish))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31425");
  }

  @Test
  void 建单按行合计生成DRAFT请购单() {
    when(noGen.nextPoRequisitionNo(tenant)).thenReturn("PR-2026-000001");
    when(repo.save(any())).thenAnswer(inv -> 1L);
    Requisition r = service.create(command(null));
    assertThat(r.getStatus()).isEqualTo(RequisitionStatus.DRAFT.name());
    assertThat(r.getPrNo()).isEqualTo("PR-2026-000001");
    assertThat(r.getTotalAmount()).isEqualByComparingTo("100.0000");
    verify(lineRepo).save(any());
  }

  @Test
  void 声明总额与行合计不一致被拒() {
    assertThatThrownBy(() -> service.create(command(new BigDecimal("999.0000"))))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31406");
  }

  @Test
  void 未审批转单被拒且状态不变() {
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    assertThatThrownBy(() -> service.convert(tenant, "PR-2026-000001", "SUP-1", 100L))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("invalid_transition");
    assertThat(r.getStatus()).isEqualTo(RequisitionStatus.SUBMITTED.name());
    verify(repo, never()).save(any());
  }

  @Test
  void 转单失败供应商未开通时请购单保持APPROVED() {
    Requisition r = requisition(RequisitionStatus.APPROVED);
    r.setId(9L);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    RequisitionLine line = new RequisitionLine();
    line.setItemId("ITEM-1");
    line.setQuantity(BigDecimal.ONE);
    line.setNetPrice(new BigDecimal("100.0000"));
    line.setTaxRate(BigDecimal.ZERO);
    line.setCurrency("CNY");
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(line));
    when(poService.create(any())).thenThrow(new BizException(400, "供应商未开通", "31003"));
    assertThatThrownBy(() -> service.convert(tenant, "PR-2026-000001", "SUP-1", 100L))
        .isInstanceOf(BizException.class);
    assertThat(r.getStatus()).isEqualTo(RequisitionStatus.APPROVED.name());
    verify(repo, never()).save(any());
  }

  @Test
  void 目录单供应商请购审批后自动下单() {
    org.springframework.test.util.ReflectionTestUtils.setField(
        service, "defaultTaxCodeVersion", "VAT-TEST");
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    r.setId(9L);
    r.setOrgId(2L);
    r.setLegalEntityId(1L);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    RequisitionLine line = new RequisitionLine();
    line.setLineNo(1);
    line.setItemId("ITEM-1");
    line.setQuantity(BigDecimal.ONE);
    line.setNetPrice(new BigDecimal("100.0000"));
    line.setTaxRate(BigDecimal.ZERO);
    line.setCurrency("CNY");
    line.setVendorPartyId("SUP-1");
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(line));

    Requisition approved = service.approve(tenant, "PR-2026-000001");

    assertThat(approved.getStatus()).isEqualTo(RequisitionStatus.CONVERTED.name());
    verify(poService).create(any());
  }

  @Test
  void 未配置默认税码版本时目录请购不自动下单() {
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    r.setId(9L);
    r.setLegalEntityId(1L);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    RequisitionLine line = new RequisitionLine();
    line.setLineNo(1);
    line.setVendorPartyId("SUP-1");
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(line));

    Requisition approved = service.approve(tenant, "PR-2026-000001");

    assertThat(approved.getStatus()).isEqualTo(RequisitionStatus.APPROVED.name());
    verify(poService, never()).create(any());
  }

  @Test
  void 未指定法人实体的目录请购审批后不自动下单() {
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    r.setId(9L);
    r.setLegalEntityId(null);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));

    Requisition approved = service.approve(tenant, "PR-2026-000001");

    assertThat(approved.getStatus()).isEqualTo(RequisitionStatus.APPROVED.name());
    verify(poService, never()).create(any());
  }

  @Test
  void 多供应商请购审批后不自动下单() {
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    r.setId(9L);
    r.setLegalEntityId(1L);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    RequisitionLine a = new RequisitionLine();
    a.setLineNo(1);
    a.setVendorPartyId("SUP-1");
    RequisitionLine b = new RequisitionLine();
    b.setLineNo(2);
    b.setVendorPartyId("SUP-2");
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(a, b));

    Requisition approved = service.approve(tenant, "PR-2026-000001");

    assertThat(approved.getStatus()).isEqualTo(RequisitionStatus.APPROVED.name());
    verify(poService, never()).create(any());
  }

  @Test
  void 含人工行请购审批后不自动下单() {
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    r.setId(9L);
    r.setLegalEntityId(1L);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    RequisitionLine manual = new RequisitionLine();
    manual.setLineNo(1);
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(manual));

    Requisition approved = service.approve(tenant, "PR-2026-000001");

    assertThat(approved.getStatus()).isEqualTo(RequisitionStatus.APPROVED.name());
    verify(poService, never()).create(any());
  }

  @Test
  void 审批通过后转单携带行项目与来源PR号() {
    Requisition r = requisition(RequisitionStatus.APPROVED);
    r.setId(9L);
    r.setOrgId(2L);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    RequisitionLine line = new RequisitionLine();
    line.setItemId("ITEM-1");
    line.setItemName("物料1");
    line.setQuantity(BigDecimal.ONE);
    line.setUnit("个");
    line.setNetPrice(new BigDecimal("100.0000"));
    line.setTaxRate(BigDecimal.ZERO);
    line.setCurrency("CNY");
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(line));
    when(poService.create(any())).thenAnswer(inv -> null);

    Requisition converted = service.convert(tenant, "PR-2026-000001", "SUP-1", 100L);

    assertThat(converted.getStatus()).isEqualTo(RequisitionStatus.CONVERTED.name());
    org.mockito.ArgumentCaptor<CreatePurchaseOrderCommand> captor =
        org.mockito.ArgumentCaptor.forClass(CreatePurchaseOrderCommand.class);
    verify(poService).create(captor.capture());
    CreatePurchaseOrderCommand cmd = captor.getValue();
    assertThat(cmd.prNo()).isEqualTo("PR-2026-000001");
    assertThat(cmd.sourceType()).isEqualTo("PR_CONVERT");
    assertThat(cmd.lines()).hasSize(1);
    assertThat(cmd.lines().get(0).itemId()).isEqualTo("ITEM-1");
    assertThat(cmd.declaredAmount()).isEqualByComparingTo("100.0000");
  }

  private RequisitionLine line(int no, String qty, String price, String converted) {
    RequisitionLine line = new RequisitionLine();
    line.setTenantId(tenant);
    line.setLineNo(no);
    line.setItemId("ITEM-" + no);
    line.setItemName("物料" + no);
    line.setQuantity(new BigDecimal(qty));
    line.setUnit("个");
    line.setNetPrice(new BigDecimal(price));
    line.setTaxRate(BigDecimal.ZERO);
    line.setCurrency("CNY");
    line.setConvertedQty(converted == null ? null : new BigDecimal(converted));
    return line;
  }

  private ConvertRequisitionLinesCommand convertCmd(int lineNo, String qty) {
    return new ConvertRequisitionLinesCommand(
        tenant,
        "SUP-1",
        null,
        List.of(new ConvertRequisitionLinesCommand.Line(lineNo, new BigDecimal(qty))));
  }

  @Test
  void 部分转单保留剩余数量并进入部分转单态() {
    Requisition r = requisition(RequisitionStatus.APPROVED);
    r.setId(9L);
    r.setOrgId(2L);
    RequisitionLine l1 = line(1, "10", "10.0000", null);
    RequisitionLine l2 = line(2, "5", "20.0000", null);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(l1, l2));
    when(poService.create(any())).thenAnswer(inv -> null);

    Requisition converted = service.convertLines("PR-2026-000001", convertCmd(1, "4"));

    assertThat(converted.getStatus()).isEqualTo(RequisitionStatus.PARTIALLY_CONVERTED.name());
    assertThat(l1.getConvertedQty()).isEqualByComparingTo("4");
    assertThat(l2.getConvertedQty()).isNull();
    org.mockito.ArgumentCaptor<CreatePurchaseOrderCommand> captor =
        org.mockito.ArgumentCaptor.forClass(CreatePurchaseOrderCommand.class);
    verify(poService).create(captor.capture());
    assertThat(captor.getValue().declaredAmount()).isEqualByComparingTo("40.0000");
    assertThat(captor.getValue().lines()).hasSize(1);
    assertThat(captor.getValue().lines().get(0).quantity()).isEqualByComparingTo("4");
    verify(lineRepo).save(l1);
    verify(lineRepo, never()).save(l2);
  }

  @Test
  void 第二次转完剩余数量后进入CONVERTED() {
    Requisition r = requisition(RequisitionStatus.PARTIALLY_CONVERTED);
    r.setId(9L);
    r.setOrgId(2L);
    RequisitionLine l1 = line(1, "10", "10.0000", "4");
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(l1));
    when(poService.create(any())).thenAnswer(inv -> null);

    Requisition converted = service.convertLines("PR-2026-000001", convertCmd(1, "6"));

    assertThat(converted.getStatus()).isEqualTo(RequisitionStatus.CONVERTED.name());
    assertThat(l1.getConvertedQty()).isEqualByComparingTo("10");
  }

  @Test
  void 转单数量超剩余被拒且不建单() {
    Requisition r = requisition(RequisitionStatus.PARTIALLY_CONVERTED);
    r.setId(9L);
    RequisitionLine l1 = line(1, "10", "10.0000", "4");
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(l1));

    assertThatThrownBy(() -> service.convertLines("PR-2026-000001", convertCmd(1, "7")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31413");
    verify(poService, never()).create(any());
    verify(lineRepo, never()).save(any());
  }

  @Test
  void 同一行重复转单与不存在行号被拒() {
    Requisition r = requisition(RequisitionStatus.APPROVED);
    r.setId(9L);
    RequisitionLine l1 = line(1, "10", "10.0000", null);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(l1));

    ConvertRequisitionLinesCommand duplicated =
        new ConvertRequisitionLinesCommand(
            tenant,
            "SUP-1",
            null,
            List.of(
                new ConvertRequisitionLinesCommand.Line(1, BigDecimal.ONE),
                new ConvertRequisitionLinesCommand.Line(1, BigDecimal.ONE)));
    assertThatThrownBy(() -> service.convertLines("PR-2026-000001", duplicated))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31413");
    assertThatThrownBy(() -> service.convertLines("PR-2026-000001", convertCmd(99, "1")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31413");
    verify(poService, never()).create(any());
  }

  @Test
  void 我提交的按登录用户锚定() {
    PageResult<Requisition> page =
        PageResult.of(List.of(requisition(RequisitionStatus.SUBMITTED)), 1L, 1, 10);
    when(repo.findPageByRequester(tenant, 3L, null, 1, 10)).thenReturn(page);

    assertThat(service.mySubmissions(tenant, null, 1, 10)).isSameAs(page);
  }

  @Test
  void 待我审批排除本人并由登录用户锚定() {
    when(repo.findPagePendingApproval(tenant, 3L, 1, 20))
        .thenReturn(PageResult.of(List.of(), 0L, 1, 20));

    service.pendingApproval(tenant, 1, 20);

    verify(repo).findPagePendingApproval(tenant, 3L, 1, 20);
  }

  @Test
  void 我处理过按审批人锚定() {
    when(repo.findPageApprovedBy(tenant, 3L, 1, 20))
        .thenReturn(PageResult.of(List.of(), 0L, 1, 20));

    service.handledByMe(tenant, 1, 20);

    verify(repo).findPageApprovedBy(tenant, 3L, 1, 20);
  }

  @Test
  void 无身份时审批视图拒绝() {
    actor = null;
    assertThatThrownBy(() -> service.pendingApproval(tenant, 1, 20))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31412");
    verify(repo, never()).findPagePendingApproval(any(), any(), anyInt(), anyInt());
  }

  @Test
  void 审批人不得为请购人本人且状态不变() {
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    r.setRequesterId(3L);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));

    assertThatThrownBy(() -> service.approve(tenant, "PR-2026-000001"))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31411");
    assertThat(r.getStatus()).isEqualTo(RequisitionStatus.SUBMITTED.name());
    assertThat(r.getApprovedBy()).isNull();
    verify(repo, never()).save(any());
  }

  @Test
  void 无法解析审批人身份时拒绝审批() {
    actor = null;
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    r.setRequesterId(2L);

    assertThatThrownBy(() -> service.approve(tenant, "PR-2026-000001"))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31412");
    assertThat(r.getStatus()).isEqualTo(RequisitionStatus.SUBMITTED.name());
  }

  @Test
  void 跨租户审批被拒() {
    actor = new ApprovalIdentityPort.Actor(9L, 3L, "eve");
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    r.setRequesterId(2L);

    assertThatThrownBy(() -> service.approve(tenant, "PR-2026-000001"))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31411");
    assertThat(r.getStatus()).isEqualTo(RequisitionStatus.SUBMITTED.name());
  }

  @Test
  void 合法审批记录审批人与审批时间() {
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    r.setRequesterId(2L);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));

    Requisition approved = service.approve(tenant, "PR-2026-000001");

    assertThat(approved.getStatus()).isEqualTo(RequisitionStatus.APPROVED.name());
    assertThat(approved.getApprovedBy()).isEqualTo(3L);
    assertThat(approved.getApprovedAt()).isNotNull();
    verify(repo).save(approved);
  }

  @Test
  void CONVERTED终态回写被拒() {
    Requisition r = requisition(RequisitionStatus.CONVERTED);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    assertThatThrownBy(() -> service.submit(tenant, "PR-2026-000001"))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void 取消需申请人本人确认() {
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    // 非申请人（actor.userId=3，requesterId=77）确认取消被拒
    assertThatThrownBy(() -> service.cancel(tenant, "PR-2026-000001", "不需要了", true))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31411");
  }

  @Test
  void 未勾选申请人确认取消被拒31426() {
    assertThatThrownBy(() -> service.cancel(tenant, "PR-2026-000001", "不需要了", false))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("31426");
  }

  @Test
  void 拆分未转单数量生成关联原PR的新单() {
    Requisition source = requisition(RequisitionStatus.SUBMITTED);
    source.setId(9L);
    source.setCurrency("CNY");
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(source));
    RequisitionLine line = new RequisitionLine();
    line.setLineNo(1);
    line.setItemId("ITEM-1");
    line.setQuantity(new BigDecimal("10"));
    line.setConvertedQty(BigDecimal.ZERO);
    line.setNetPrice(new BigDecimal("100"));
    line.setTaxRate(BigDecimal.ZERO);
    line.setLineAmount(new BigDecimal("1000.0000"));
    line.setCurrency("CNY");
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(line));
    when(noGen.nextPoRequisitionNo(tenant)).thenReturn("PR-NEW-1");

    Requisition target = service.splitLine(tenant, "PR-2026-000001", 1, new BigDecimal("4"));

    assertThat(target.getPrNo()).isEqualTo("PR-NEW-1");
    assertThat(target.getOriginalPrNo()).isEqualTo("PR-2026-000001");
    assertThat(target.getTotalAmount()).isEqualByComparingTo("400.0000");
    assertThat(line.getQuantity()).isEqualByComparingTo("6");
    assertThat(line.getLineAmount()).isEqualByComparingTo("600.0000");
  }

  @Test
  void 拆分超过未转单数量被拒() {
    Requisition source = requisition(RequisitionStatus.SUBMITTED);
    source.setId(9L);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(source));
    RequisitionLine line = new RequisitionLine();
    line.setLineNo(1);
    line.setQuantity(new BigDecimal("5"));
    line.setConvertedQty(new BigDecimal("3"));
    when(lineRepo.findByRequisitionId(tenant, 9L)).thenReturn(List.of(line));

    assertThatThrownBy(() -> service.splitLine(tenant, "PR-2026-000001", 1, new BigDecimal("3")))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("超过未转单数量");
  }

  @Test
  void 转移采购员与改类别终态被拒() {
    Requisition done = requisition(RequisitionStatus.CONVERTED);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(done));
    assertThatThrownBy(() -> service.transfer(tenant, "PR-2026-000001", 55L))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("409");
    assertThatThrownBy(() -> service.changeCategory(tenant, "PR-2026-000001", "CAT-9"))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("409");
  }

  @Test
  void 非终态可转移采购员并改类别() {
    Requisition r = requisition(RequisitionStatus.SUBMITTED);
    when(repo.findByNo(tenant, "PR-2026-000001")).thenReturn(Optional.of(r));
    service.transfer(tenant, "PR-2026-000001", 55L);
    service.changeCategory(tenant, "PR-2026-000001", "CAT-9");
    assertThat(r.getBuyerId()).isEqualTo(55L);
    assertThat(r.getCategoryId()).isEqualTo("CAT-9");
  }

  @Test
  void 主管批量转单跳过终态并返回转移条数() {
    Requisition submitted = requisition(RequisitionStatus.SUBMITTED);
    submitted.setId(1L);
    submitted.setBuyerId(7L);
    Requisition approved = requisition(RequisitionStatus.APPROVED);
    approved.setId(2L);
    approved.setBuyerId(7L);
    Requisition converted = requisition(RequisitionStatus.CONVERTED);
    converted.setId(3L);
    converted.setBuyerId(7L);
    Requisition cancelled = requisition(RequisitionStatus.CANCELLED);
    cancelled.setId(4L);
    cancelled.setBuyerId(7L);
    when(repo.findByBuyer(tenant, 7L))
        .thenReturn(List.of(submitted, approved, converted, cancelled));

    int moved = service.transferBuyerBulk(tenant, 7L, 8L);

    assertThat(moved).isEqualTo(2);
    assertThat(submitted.getBuyerId()).isEqualTo(8L);
    assertThat(approved.getBuyerId()).isEqualTo(8L);
    assertThat(converted.getBuyerId()).isEqualTo(7L);
    assertThat(cancelled.getBuyerId()).isEqualTo(7L);
    verify(repo).save(submitted);
    verify(repo).save(approved);
    verify(repo, never()).save(converted);
    verify(repo, never()).save(cancelled);
  }

  @Test
  void 批量转单原新采购员相同或缺失被拒() {
    assertThatThrownBy(() -> service.transferBuyerBulk(tenant, 7L, 7L))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("不能相同");
    assertThatThrownBy(() -> service.transferBuyerBulk(tenant, null, 8L))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("必须指定");
    verify(repo, never()).save(any());
  }
}
