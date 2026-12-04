package com.bone.iam.domain.model.menu;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.bone.core.exception.DomainException;
import com.bone.iam.domain.model.menu.valueobject.MenuClassification;
import org.junit.jupiter.api.Test;

/** {@link Menu} 纯单测：创建默认值、路径校验、归属校验与「归属维护不动结构字段」。 */
class MenuTest {

  /** 一条菜单的标准归属：平台治理域的内核菜单。 */
  private static MenuClassification cls() {
    return MenuClassification.of("system", "L0", "平台治理", null, null);
  }

  @Test
  void testCreateDefaultsTypeToMenuWithZeroSort() {
    Menu menu =
        Menu.create(
            "用户管理", 0L, "/system/user", "icon-user", null, "system:user:list", null, cls(), 1L);

    assertEquals("用户管理", menu.getName());
    assertEquals(0L, menu.getParentId());
    assertEquals("/system/user", menu.getPath());
    assertEquals(0, menu.getOrderNo());
    assertEquals(1, menu.getType());
    assertEquals(1L, menu.getTenantId());
    assertEquals("system", menu.getAppId());
    assertEquals("L0", menu.getLayer());
    assertEquals("平台治理", menu.getWorkspace());
  }

  @Test
  void testUpdateOverridesMenuProfile() {
    Menu menu =
        Menu.create("用户管理", 0L, "/system/user", "icon-user", 1, "system:user:list", 1, cls(), 1L);

    menu.update(
        "用户管理-改",
        1L,
        "/system/user/list",
        "icon-new",
        2,
        "system:user:add",
        2,
        MenuClassification.of("system", "L1", "平台治理", "User", "create"));

    assertEquals("用户管理-改", menu.getName());
    assertEquals(1L, menu.getParentId());
    assertEquals("/system/user/list", menu.getPath());
    assertEquals(2, menu.getOrderNo());
    assertEquals(2, menu.getType());
    assertEquals("L1", menu.getLayer());
    assertEquals("User", menu.getIntentObject());
    assertEquals("create", menu.getIntentAction());
  }

  /**
   * 缺前导 {@code /} 的 path 必须被拒。
   *
   * <p><b>判据来源</b>：2026-10-23 全模块 UI 巡检实测，菜单树里残留 4 条 {@code path} 形如 {@code E2E<ts>-3} 的 历史 E2E
   * 数据，shell 按 {@code BASE + path} 拼出 {@code http://localhost:3000E2E<ts>-3} ⇒ 浏览器判定非法
   * URL，菜单永远点不开；而菜单树里它与正常菜单毫无区别（典型的「配了不生效」）。 创建与更新两条路径都要拦，否则「先建后改」能绕过。
   */
  @Test
  void testPathWithoutLeadingSlashIsRejectedOnCreateAndUpdate() {
    DomainException createEx =
        assertThrows(
            DomainException.class,
            () -> Menu.create("坏菜单", 0L, "E2E123-3", null, null, null, 1, cls(), 1L),
            "缺前导 / 的 path 必须被拒：拼出的 URL 非法，菜单永远点不开");
    assertTrue(
        createEx.getMessage() != null && createEx.getMessage().contains("E2E123-3"),
        "拒绝原因应回显非法 path 值，便于运营定位: " + createEx.getMessage());

    Menu menu = Menu.create("好菜单", 0L, "/iam#/accounts", null, null, null, 1, cls(), 1L);
    assertThrows(
        DomainException.class,
        () -> menu.update("好菜单", 0L, "iam#/accounts", null, null, null, 1, cls()),
        "更新路径同样要拦，否则「先建合法再改成非法」可绕过");
  }

  /** 目录型节点 path 留空是合法形态（不可导航），不能被校验误伤。 */
  @Test
  void testBlankPathAllowedForDirectoryNode() {
    MenuClassification dir = MenuClassification.of("iam", "L0", "平台治理", null, null);
    assertDoesNotThrow(() -> Menu.create("分组", 0L, null, null, null, null, 0, dir, 1L));
    assertDoesNotThrow(() -> Menu.create("分组2", 0L, "   ", null, null, null, 0, dir, 1L));
  }

  /**
   * 目录/菜单缺工作区必须被拒：侧栏按 {@code workspace} 分组，缺它的导航项只能落进「未分组」兜底区。
   *
   * <p>兜底区是给迁移窗口和历史数据用的降级通道，写入口若允许它，等于主动制造待清理数据。
   */
  @Test
  void testNavigationNodeWithoutWorkspaceIsRejected() {
    DomainException ex =
        assertThrows(
            DomainException.class,
            () ->
                Menu.create(
                    "无归属菜单",
                    0L,
                    "/x/y",
                    null,
                    null,
                    null,
                    1,
                    MenuClassification.of("claim", "L2", null, null, null),
                    1L),
            "菜单缺 workspace 必须被拒，否则会落成侧栏里的未分组项");
    assertTrue(
        ex.getMessage() != null && ex.getMessage().contains("岗位工作区"),
        "拒绝原因需点明缺的是工作区: " + ex.getMessage());
  }

  /** 按钮是操作级权限点，不进导航，故 workspace 允许为空。 */
  @Test
  void testButtonAllowsBlankWorkspace() {
    assertDoesNotThrow(
        () ->
            Menu.create(
                "新增",
                9L,
                null,
                null,
                null,
                "claim:claims:create",
                2,
                MenuClassification.of("claim", "L2", null, null, null),
                1L),
        "按钮不要求 workspace，否则存量 131 条按钮权限点全部非法");
  }

  /**
   * 按钮改菜单时，缺 workspace 必须按<b>新</b>类型判定被拒。
   *
   * <p>这是最容易漏的一条：若先按旧 type 校验，按钮（type=2，workspace 可空）通过校验后改成菜单， 就落成一条无分组导航项。
   */
  @Test
  void testButtonToMenuConversionRequiresWorkspace() {
    Menu button =
        Menu.create(
            "新增",
            9L,
            null,
            null,
            null,
            "claim:claims:create",
            2,
            MenuClassification.of("claim", "L2", null, null, null),
            1L);

    assertThrows(
        DomainException.class,
        () ->
            button.update(
                "新增页",
                9L,
                "/claim/create",
                null,
                null,
                null,
                1,
                MenuClassification.of("claim", "L2", null, null, null)),
        "按钮改成菜单后 workspace 变必填，必须按新 type 校验");

    assertDoesNotThrow(
        () ->
            button.update(
                "新增页",
                9L,
                "/claim/create",
                null,
                null,
                null,
                1,
                MenuClassification.of("claim", "L2", "理赔运营", null, null)));
  }

  /** 归属维护只动五个归属字段，名称/父子/路由/权限必须原样保留。 */
  @Test
  void testReclassifyDoesNotTouchStructuralFields() {
    Menu menu =
        Menu.create(
            "报案申请",
            9L,
            "/sclaim/claim/report",
            "icon",
            3,
            "claim:claims:create",
            1,
            MenuClassification.of("claim", "L2", "理赔运营", "Claim", "create"),
            1L);

    menu.reclassify(MenuClassification.of("claim", "L2", "理赔运营", "Claim", "list"));

    assertEquals("报案申请", menu.getName());
    assertEquals(9L, menu.getParentId());
    assertEquals("/sclaim/claim/report", menu.getPath());
    assertEquals(3, menu.getOrderNo());
    assertEquals("claim:claims:create", menu.getPermission());
    assertEquals(1, menu.getType());
    assertEquals("list", menu.getIntentAction());
  }

  /** personalizable 由 layer 推导：L0/L1 为管理员基线，L2/L3 允许个性化。 */
  @Test
  void testPersonalizableIsDerivedFromLayer() {
    Menu kernel =
        Menu.create(
            "租户管理",
            0L,
            "/iam#/tenants",
            null,
            null,
            null,
            1,
            MenuClassification.of("iam", "L0", "平台治理", null, null),
            1L);
    Menu business =
        Menu.create(
            "理赔进度",
            9L,
            "/sclaim/claim/progress",
            null,
            null,
            null,
            1,
            MenuClassification.of("claim", "L2", "理赔运营", null, null),
            1L);

    assertFalse(kernel.personalizable(), "L0 内核菜单不可隐藏，否则用户会以为系统坏了");
    assertTrue(business.personalizable(), "L2 业务菜单允许个性化");
  }
}
