package com.bone.procurement.sourcing.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.procurement.sourcing.domain.gateway.SourcingProjectRepository;
import com.bone.procurement.sourcing.domain.model.sourcing.Rfx;
import com.bone.procurement.sourcing.domain.model.sourcing.SourcingProject;
import com.bone.procurement.sourcing.domain.model.sourcing.SourcingProjectStatus;
import java.math.BigDecimal;
import java.util.Date;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** RFx 六种过程操作：改截止/新一轮/撤回/作废回需求池/转移/比价审批。 */
class SourcingProcessOpsTest {

  private final SourcingProjectRepository repository = mock(SourcingProjectRepository.class);
  private final SourcingApplicationService service = new SourcingApplicationService(repository);

  private Rfx publishedRfx() {
    Rfx rfx =
        Rfx.create(1L, 10L, "RFX-1", "RFQ", new Date(System.currentTimeMillis() + 86_400_000L));
    rfx.publish(new Date(System.currentTimeMillis() - 3_600_000L));
    return rfx;
  }

  private SourcingProject project(SourcingProjectStatus status) {
    SourcingProject p =
        SourcingProject.create(
            1L, "PRJ-1", "CAT-1", new BigDecimal("100"), "CNY", "COMPETITIVE", "owner-1");
    if (status == SourcingProjectStatus.PUBLISHED || status.ordinal() > 1) {
      p.publish();
    }
    if (status == SourcingProjectStatus.BIDDING_CLOSED || status.ordinal() > 2) {
      p.closeBidding();
    }
    if (status == SourcingProjectStatus.AWARDED) {
      p.awardByHuman("alice");
    }
    return p;
  }

  @Test
  void 改截止时间只允许向后顺延() {
    Rfx rfx = publishedRfx();
    when(repository.findRfxByNo(1L, "RFX-1")).thenReturn(Optional.of(rfx));
    Date later = new Date(rfx.getDueAt().getTime() + 3_600_000L);

    assertThat(service.extendDueAt(1L, "RFX-1", later)).isEqualTo(later);
    verify(repository).saveRfx(rfx);
    assertThatThrownBy(
            () -> service.extendDueAt(1L, "RFX-1", new Date(rfx.getDueAt().getTime() - 1)))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void 新一轮沿用同项目且编号不可重复() {
    Rfx previous = publishedRfx();
    when(repository.findRfxByNo(1L, "RFX-1")).thenReturn(Optional.of(previous));
    when(repository.findRfxByNo(1L, "RFX-2")).thenReturn(Optional.empty());

    String created =
        service.startNewRound(
            1L, "RFX-1", "RFX-2", "RFQ", new Date(System.currentTimeMillis() + 172_800_000L));

    assertThat(created).isEqualTo("RFX-2");
    verify(repository).saveRfx(any());
  }

  @Test
  void 换轮编号重复被拒绝() {
    Rfx previous = publishedRfx();
    when(repository.findRfxByNo(1L, "RFX-1")).thenReturn(Optional.of(previous));
    when(repository.findRfxByNo(1L, "RFX-2")).thenReturn(Optional.of(publishedRfx()));

    assertThatThrownBy(
            () ->
                service.startNewRound(
                    1L, "RFX-1", "RFX-2", "RFQ", new Date(System.currentTimeMillis() + 1_000L)))
        .isInstanceOf(IllegalStateException.class);
    verify(repository, never()).saveRfx(any());
  }

  @Test
  void 撤回后不可再收标() {
    Rfx rfx = publishedRfx();
    when(repository.findRfxByNo(1L, "RFX-1")).thenReturn(Optional.of(rfx));

    service.withdrawRfx(1L, "RFX-1");

    assertThat(rfx.getStatus()).isEqualTo("CANCELLED");
    assertThat(rfx.acceptsBidAt(new Date())).isFalse();
    assertThatThrownBy(() -> rfx.withdraw()).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void 作废回需求池返回来源PR号() {
    SourcingProject p = project(SourcingProjectStatus.PUBLISHED);
    p.linkRequisition("PR-1");
    when(repository.findProjectByRfxNo(1L, "RFX-1")).thenReturn(Optional.of(p));

    assertThat(service.voidToDemandPool(1L, "RFX-1")).isEqualTo("PR-1");
    assertThat(p.status()).isEqualTo(SourcingProjectStatus.CANCELLED);
    assertThat(p.getCancelReason()).isNotBlank();
  }

  @Test
  void 转移负责人授标前允许授标后拒绝() {
    SourcingProject pub = project(SourcingProjectStatus.PUBLISHED);
    when(repository.findByProjectNo(1L, "PRJ-1")).thenReturn(Optional.of(pub));
    service.transferProject(1L, "PRJ-1", "bob");
    assertThat(pub.getOwnerId()).isEqualTo("bob");

    SourcingProject awarded = project(SourcingProjectStatus.AWARDED);
    when(repository.findByProjectNo(1L, "PRJ-A")).thenReturn(Optional.of(awarded));
    assertThatThrownBy(() -> service.transferProject(1L, "PRJ-A", "bob"))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void 比价审批留痕且必须具名() {
    SourcingProject p = project(SourcingProjectStatus.BIDDING_CLOSED);
    when(repository.findProjectByRfxNo(1L, "RFX-1")).thenReturn(Optional.of(p));

    service.approveComparison(1L, "RFX-1", "alice");

    assertThat(p.getComparisonApprovedBy()).isEqualTo("alice");
    assertThat(p.getComparisonApprovedAt()).isNotNull();
    assertThatThrownBy(() -> service.approveComparison(1L, "RFX-1", " "))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
