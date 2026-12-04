package com.bone.iam.domain.model.menu.valueobject;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.bone.core.exception.DomainException;
import org.junit.jupiter.api.Test;

/** {@link MenuClassification} 纯单测：枚举取值、Intent 配对、空白归一与个性化推导。 */
class MenuClassificationTest {

  @Test
  void testAcceptsEveryDeclaredAppIdAndLayer() {
    for (String appId : MenuClassification.APP_IDS) {
      for (String layer : MenuClassification.LAYERS) {
        assertDoesNotThrow(
            () -> MenuClassification.of(appId, layer, "平台治理", null, null),
            "声明过的 appId/layer 组合必须全部合法: " + appId + "/" + layer);
      }
    }
  }

  /**
   * 未登记的归属域必须被拒。
   *
   * <p>这条判据的意义在于挡住「手滑写进一个新域名」：`app_id` 是前端应用启动器与后端台账的分组键，
   * 多一个库内不存在的取值，前端就会多出一个渲染不出任何磁贴的空分组，而管理员在菜单管理页看不出异常。
   */
  @Test
  void testRejectsUnknownAppId() {
    DomainException ex =
        assertThrows(
            DomainException.class,
            () -> MenuClassification.of("claimx", "L2", "理赔运营", null, null),
            "未登记的 appId 必须被拒，否则前端会多出空分组");
    assertTrue(
        ex.getMessage() != null && ex.getMessage().contains("claimx"),
        "拒绝原因需回显非法取值: " + ex.getMessage());
  }

  @Test
  void testRejectsUnknownLayer() {
    DomainException ex =
        assertThrows(
            DomainException.class,
            () -> MenuClassification.of("claim", "LX", "理赔运营", null, null),
            "层级只有 L0–L3 四值");
    assertTrue(ex.getMessage() != null && ex.getMessage().contains("LX"));
  }

  @Test
  void testRequiresAppIdAndLayer() {
    assertThrows(
        DomainException.class, () -> MenuClassification.of(null, "L2", "理赔运营", null, null));
    assertThrows(
        DomainException.class, () -> MenuClassification.of("claim", null, "理赔运营", null, null));
    assertThrows(
        DomainException.class, () -> MenuClassification.of("  ", "L2", "理赔运营", null, null));
  }

  /** Intent 两字段必须同空或同非空：只填一半的 Intent 契约解析不出来，等于配了不生效。 */
  @Test
  void testIntentObjectAndActionMustBeBothPresentOrBothAbsent() {
    assertDoesNotThrow(() -> MenuClassification.of("claim", "L2", "理赔运营", null, null));
    assertDoesNotThrow(() -> MenuClassification.of("claim", "L2", "理赔运营", "Claim", "list"));

    assertThrows(
        DomainException.class,
        () -> MenuClassification.of("claim", "L2", "理赔运营", "Claim", null),
        "只填 intent_object 不合法");
    assertThrows(
        DomainException.class,
        () -> MenuClassification.of("claim", "L2", "理赔运营", null, "list"),
        "只填 intent_action 不合法");
  }

  /**
   * 空白字符串归一成 null。
   *
   * <p>若不当归一，校验里 {@code isBlank} 过了、写库时却存了空格，后续按 {@code IS NULL} 统计未归属永远数不到它 ——
   * 台账会显示「全部已归属」，而侧栏里它落在未分组区。
   */
  @Test
  void testBlankValuesAreNormalizedToNull() {
    MenuClassification classification = MenuClassification.of("claim", "L2", "  ", "   ", "");

    assertNull(classification.getWorkspace());
    assertNull(classification.getIntentObject());
    assertNull(classification.getIntentAction());
  }

  /** 缺工作区的判定按节点类型分级：按钮放行，目录与菜单拒绝。 */
  @Test
  void testWorkspaceRequirementDependsOnNodeType() {
    MenuClassification noWorkspace = MenuClassification.of("claim", "L2", null, null, null);

    assertDoesNotThrow(() -> noWorkspace.validateFor(2), "按钮不要求 workspace");
    assertThrows(DomainException.class, () -> noWorkspace.validateFor(0), "目录必须有 workspace");
    assertThrows(DomainException.class, () -> noWorkspace.validateFor(1), "菜单必须有 workspace");
    assertThrows(DomainException.class, () -> noWorkspace.validateFor(null), "类型缺失按导航项从严判定");
  }

  @Test
  void testPersonalizableOnlyForBusinessLayers() {
    assertFalse(MenuClassification.personalizable("L0"), "L0 平台内核不可个性化");
    assertFalse(MenuClassification.personalizable("L1"), "L1 平台能力不可个性化");
    assertTrue(MenuClassification.personalizable("L2"), "L2 业务应用可个性化");
    assertTrue(MenuClassification.personalizable("L3"), "L3 应用私有可个性化");
    assertFalse(MenuClassification.personalizable(null), "未归属默认不可个性化");
  }

  @Test
  void testTrimmedValuesAreStored() {
    MenuClassification classification =
        MenuClassification.of(" claim ", " L2 ", " 理赔运营 ", " Claim ", " list ");

    assertEquals("claim", classification.getAppId());
    assertEquals("L2", classification.getLayer());
    assertEquals("理赔运营", classification.getWorkspace());
    assertEquals("Claim", classification.getIntentObject());
    assertEquals("list", classification.getIntentAction());
  }
}
