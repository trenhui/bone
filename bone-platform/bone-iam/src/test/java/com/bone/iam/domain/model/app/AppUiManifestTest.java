package com.bone.iam.domain.model.app;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.bone.core.exception.DomainException;
import org.junit.jupiter.api.Test;

/** {@link AppUiManifest} 纯单测：清单创建的必填校验（无容器）。 */
class AppUiManifestTest {

  private static AppUiManifest create(String appId, String routeBase, String router) {
    return AppUiManifest.create(
        appId,
        "SCLAIM",
        "智能理赔",
        "insurance",
        "//localhost:3013",
        routeBase,
        router,
        "1.0",
        "1.0.0",
        "[]",
        "[]",
        null,
        null,
        "/api/v1/claims/health",
        90,
        0L);
  }

  @Test
  void testCreateBindsIdentityAndDefaults() {
    AppUiManifest m = create("claim", "/sclaim/claim", "browser");
    assertEquals("claim", m.getAppId());
    assertEquals("SCLAIM", m.getCode());
    assertEquals("/sclaim/claim", m.getRouteBase());
    assertEquals("browser", m.getRouter());
    assertEquals("1.0", m.getContractVersion());
    assertEquals(0, m.getStatus());
    assertEquals(0L, m.getTenantId());
    assertNotNull(m.getCreatedAt());
    assertNotNull(m.getUpdatedAt());
  }

  @Test
  void testCreateRejectsBlankAppId() {
    assertThrows(DomainException.class, () -> create("", "/iam", "hash"));
    assertThrows(DomainException.class, () -> create(null, "/iam", "hash"));
  }

  @Test
  void testCreateRejectsRouteBaseWithoutLeadingSlash() {
    assertThrows(DomainException.class, () -> create("claim", "sclaim/claim", "browser"));
    assertThrows(DomainException.class, () -> create("claim", null, "browser"));
  }

  @Test
  void testCreateRejectsUnknownRouter() {
    assertThrows(DomainException.class, () -> create("claim", "/sclaim/claim", "memory"));
  }

  @Test
  void testRouterDefaultsToHashWhenNull() {
    AppUiManifest m = create("claim", "/claim", null);
    assertEquals("hash", m.getRouter());
  }
}
