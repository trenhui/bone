package com.bone.procurement.transaction.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

import com.bone.procurement.transaction.domain.repository.PurchaseOrderRepository;
import com.bone.procurement.transaction.domain.repository.RequisitionRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** 单号格式 PR-{yyyy}-{6位} / PO-{yyyy}-{6位}，顺序探测跳过已占用序号。 */
@ExtendWith(MockitoExtension.class)
class OrderNoGeneratorTest {

  @Mock RequisitionRepository reqRepo;
  @Mock PurchaseOrderRepository poRepo;

  @Test
  void 生成PR单号格式正确() {
    when(reqRepo.hasNo(any(), anyString())).thenReturn(false);
    OrderNoGenerator gen = new OrderNoGenerator(reqRepo, poRepo, () -> 2026);
    String no = gen.nextPoRequisitionNo(1L);
    assertThat(no).matches("PR-2026-\\d{6}");
  }

  @Test
  void 生成PO单号格式正确() {
    when(poRepo.hasNo(any(), anyString())).thenReturn(false);
    OrderNoGenerator gen = new OrderNoGenerator(reqRepo, poRepo, () -> 2026);
    assertThat(gen.nextPurchaseOrderNo(1L)).matches("PO-2026-\\d{6}");
  }

  @Test
  void 跳过已占用序号取下一个() {
    when(reqRepo.hasNo(any(), anyString())).thenReturn(true, true, false, false);
    OrderNoGenerator gen = new OrderNoGenerator(reqRepo, poRepo, () -> 2026);
    assertThat(gen.nextPoRequisitionNo(1L)).isEqualTo("PR-2026-000003");
    verify(reqRepo, times(3)).hasNo(any(), anyString());
  }

  @Test
  void 同年度多张单据序号持续递增() {
    when(reqRepo.hasNo(any(), anyString())).thenReturn(true, true, true, true, true, false);
    OrderNoGenerator gen = new OrderNoGenerator(reqRepo, poRepo, () -> 2026);
    assertThat(gen.nextPoRequisitionNo(1L)).isEqualTo("PR-2026-000006");
  }
}
