package com.bone.iam.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.core.exception.BizException;
import com.bone.iam.application.command.UpdateMenuClassificationCommand;
import com.bone.iam.application.query.dto.MenuClassificationDTO;
import com.bone.iam.application.query.qry.MenuClassificationQuery;
import com.bone.iam.domain.gateway.TenantProvider;
import com.bone.iam.domain.model.menu.Menu;
import com.bone.iam.domain.model.menu.valueobject.MenuClassification;
import com.bone.iam.domain.repository.MenuRepository;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * 归属台账与归属维护的用例契约。
 *
 * <p>两条核心判据：台账只统计导航节点（按钮的 workspace 按设计可空，计入会永久产生噪音）， 以及未归属清单在干净数据下必须为空 ——
 * 它是运行期门禁，非空即说明有脏数据绕过接口进了库。
 */
@ExtendWith(MockitoExtension.class)
class MenuApplicationServiceClassificationTest {

  @Mock private MenuRepository menuRepository;

  @Mock private TenantProvider tenantProvider;

  @InjectMocks private MenuApplicationService service;

  @BeforeEach
  void setUp() {
    lenient().when(tenantProvider.currentTenantIdOrNull()).thenReturn(null);
  }

  @Test
  void testLedgerCountsNavigationNodesOnlyAndKeepsAllFourLayers() {
    Menu platform = menu(1L, "平台治理", "iam", "L0", 0);
    Menu metadata = menu(2L, "数据治理", "metadata", "L1", 1);
    Menu claimA = menu(3L, "理赔运营", "claim", "L2", 1);
    Menu claimB = menu(4L, "理赔运营", "claim", "L2", 1);
    Menu claimButton = menu(5L, "理赔运营", "claim", "L2", 2);
    Menu procure = menu(6L, "采购运营", "procure", "L2", 1);
    // L3 为空：仍必须出现在 byLayer 里，前端画的是四层结构而不是「出现过哪些层」
    when(menuRepository.listAll())
        .thenReturn(List.of(platform, metadata, claimA, claimB, claimButton, procure));

    MenuClassificationDTO dto = service.classification(new MenuClassificationQuery());

    assertThat(dto.getTotal()).as("total 只算导航节点，type=2 的按钮必须被排除").isEqualTo(5);
    assertThat(dto.getByLayer())
        .extracting(
            MenuClassificationDTO.LayerCount::getLayer, MenuClassificationDTO.LayerCount::getCount)
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("L0", 1),
            org.assertj.core.groups.Tuple.tuple("L1", 1),
            org.assertj.core.groups.Tuple.tuple("L2", 3),
            org.assertj.core.groups.Tuple.tuple("L3", 0));
    assertThat(dto.getByWorkspace())
        .extracting(MenuClassificationDTO.WorkspaceCount::getWorkspace)
        .containsExactly("理赔运营", "平台治理", "数据治理", "采购运营");
    assertThat(dto.getUnclassified()).isEmpty();
  }

  @Test
  void testLedgerReportsUnclassifiedNavigationNodes() {
    Menu clean = menu(1L, "平台治理", "iam", "L0", 0);
    // 脏数据：缺 workspace 的导航项，必须被点名，而不是被统计成已归属
    Menu dirty = menu(2L, null, "claim", "L2", 1);
    when(menuRepository.listAll()).thenReturn(List.of(clean, dirty));

    MenuClassificationDTO dto = service.classification(new MenuClassificationQuery());

    assertThat(dto.getUnclassified())
        .extracting(MenuClassificationDTO.Unclassified::getId)
        .containsExactly("2");
  }

  /** 按钮（type=2）不计入台账：其 workspace 按设计可空，计入会让 unclassified 永久非空。 */
  @Test
  void testLedgerExcludesButtons() {
    Menu button = mock(Menu.class);
    lenient().when(button.getId()).thenReturn(9L);
    lenient().when(button.getType()).thenReturn(2);
    lenient().when(button.getName()).thenReturn("新增");
    lenient().when(button.getAppId()).thenReturn("claim");
    lenient().when(button.getLayer()).thenReturn("L2");
    lenient().when(button.getWorkspace()).thenReturn(null);

    Menu nav = menu(1L, "平台治理", "iam", "L0", 0);
    when(menuRepository.listAll()).thenReturn(List.of(nav, button));

    MenuClassificationDTO dto = service.classification(new MenuClassificationQuery());

    assertThat(dto.getTotal()).isEqualTo(1);
    assertThat(dto.getUnclassified()).isEmpty();
  }

  /** 归属维护只写五个归属字段，且必须走聚合更新（不是另开一条 UPDATE 语句）。 */
  @Test
  void testReclassifyUpdatesAggregateWithoutTouchingStructure() {
    Menu menu =
        Menu.create(
            "报案申请",
            9L,
            "/sclaim/claim/report",
            "icon",
            3,
            "claim:claims:create",
            1,
            MenuClassification.of("claim", "L2", "理赔运营", null, null),
            1L);
    when(menuRepository.findById(1L)).thenReturn(menu);

    UpdateMenuClassificationCommand cmd = new UpdateMenuClassificationCommand();
    cmd.setId(1L);
    cmd.setAppId("claim");
    cmd.setLayer("L2");
    cmd.setWorkspace("理赔运营");
    cmd.setIntentObject("Claim");
    cmd.setIntentAction("list");

    service.reclassify(cmd);

    assertThat(menu.getIntentObject()).isEqualTo("Claim");
    assertThat(menu.getIntentAction()).isEqualTo("list");
    assertThat(menu.getName()).isEqualTo("报案申请");
    assertThat(menu.getPath()).isEqualTo("/sclaim/claim/report");
    assertThat(menu.getPermission()).isEqualTo("claim:claims:create");
    verify(menuRepository).update(menu);
  }

  @Test
  void testReclassifyUnknownMenuIsRejected() {
    when(menuRepository.findById(404L)).thenReturn(null);

    UpdateMenuClassificationCommand cmd = new UpdateMenuClassificationCommand();
    cmd.setId(404L);
    cmd.setAppId("claim");
    cmd.setLayer("L2");
    cmd.setWorkspace("理赔运营");

    assertThatThrownBy(() -> service.reclassify(cmd))
        .isInstanceOf(BizException.class)
        .hasMessageContaining("404");
    verify(menuRepository, never()).update(any(Menu.class));
  }

  private static Menu menu(long id, String workspace, String appId, String layer, int type) {
    Menu menu = mock(Menu.class);
    lenient().when(menu.getId()).thenReturn(id);
    lenient().when(menu.getName()).thenReturn("菜单-" + id);
    lenient().when(menu.getPath()).thenReturn("/p/" + id);
    lenient().when(menu.getType()).thenReturn(type);
    lenient().when(menu.getWorkspace()).thenReturn(workspace);
    lenient().when(menu.getAppId()).thenReturn(appId);
    lenient().when(menu.getLayer()).thenReturn(layer);
    lenient().when(menu.getTenantId()).thenReturn(0L);
    return menu;
  }
}
