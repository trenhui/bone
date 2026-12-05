package com.bone.iam.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

import com.bone.core.security.jwt.JwtPrincipal;
import com.bone.iam.application.query.dto.AppUiManifestDTO;
import com.bone.iam.application.query.qry.MenuCurrentQuery;
import com.bone.iam.domain.gateway.TenantProvider;
import com.bone.iam.domain.model.app.AppUiManifest;
import com.bone.iam.domain.repository.AppUiManifestRepository;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

/**
 * 应用 UI 清单可见性契约（P1）。
 *
 * <p>核心判据：① 清单只做「入口可见性」，role/tenant 白名单为空即不限制；② 租户自有清单非空时不继承平台模板； ③ manifestVersion
 * 对相同清单稳定、对不同清单变化（Shell 缓存协商依赖此性质）；④ 脏 JSON fail-open 到不限制 （写入侧校验拦截，读取侧不让整个入口消失）。
 */
@ExtendWith(MockitoExtension.class)
class AppUiManifestApplicationServiceTest {

  @Mock private AppUiManifestRepository repository;
  @Mock private TenantProvider tenantProvider;
  @InjectMocks private AppUiManifestApplicationService service;

  @BeforeEach
  void setUp() {
    lenient().when(tenantProvider.currentTenantIdOrNull()).thenReturn(0L);
    setPrincipal(Set.of("claim_user"));
  }

  @AfterEach
  void tearDown() {
    SecurityContextHolder.clearContext();
  }

  private static void setPrincipal(Set<String> roles) {
    SecurityContextHolder.getContext()
        .setAuthentication(
            new UsernamePasswordAuthenticationToken(
                new JwtPrincipal("1", "admin", "0", List.of(), List.copyOf(roles)),
                null,
                List.of()));
  }

  private AppUiManifest manifest(
      String appId, Long tenantId, String routeBase, String visibleRoles, Integer status) {
    AppUiManifest m =
        AppUiManifest.create(
            appId,
            null,
            appId,
            "appstore",
            "//localhost:3000",
            routeBase,
            "hash",
            "1.0",
            "1.0.0",
            "[]",
            "[]",
            null,
            visibleRoles == null ? null : "[\"" + visibleRoles + "\"]",
            null,
            0,
            tenantId);
    if (status != null) {
      try {
        var f = AppUiManifest.class.getDeclaredField("status");
        f.setAccessible(true);
        f.set(m, status);
      } catch (Exception e) {
        throw new RuntimeException(e);
      }
    }
    return m;
  }

  @Test
  void visibleToAllWhenWhitelistsEmpty() {
    when(repository.findAllActive()).thenReturn(List.of(manifest("iam", 0L, "/iam", null, null)));

    AppUiManifestDTO.ManifestBundle bundle = service.current(new MenuCurrentQuery());

    assertThat(bundle.getApps()).hasSize(1);
    assertThat(bundle.getApps().get(0).getAppId()).isEqualTo("iam");
  }

  @Test
  void filtersByRoleAndStatus() {
    when(repository.findAllActive())
        .thenReturn(
            List.of(
                manifest("claim", 0L, "/sclaim/claim", "claim_user", null),
                manifest("procure", 0L, "/procurement", "procure_admin", null),
                manifest("system", 0L, "/system", null, 1)));

    AppUiManifestDTO.ManifestBundle bundle = service.current(new MenuCurrentQuery());

    assertThat(bundle.getApps()).extracting(AppUiManifestDTO::getAppId).containsExactly("claim");
  }

  @Test
  void tenantOwnManifestDoesNotInheritPlatformTemplate() {
    lenient().when(tenantProvider.currentTenantIdOrNull()).thenReturn(1001L);
    when(repository.findAllActive())
        .thenReturn(
            List.of(
                manifest("iam", 0L, "/iam", null, null),
                manifest("claim", 1001L, "/sclaim/claim", "claim_user", null)));

    AppUiManifestDTO.ManifestBundle bundle = service.current(new MenuCurrentQuery());

    assertThat(bundle.getApps()).extracting(AppUiManifestDTO::getAppId).containsExactly("claim");
  }

  @Test
  void versionStableForSameBundleAndChangesForDifferentBundle() {
    when(repository.findAllActive()).thenReturn(List.of(manifest("iam", 0L, "/iam", null, null)));
    String v1 = service.current(new MenuCurrentQuery()).getManifestVersion();
    String v2 = service.current(new MenuCurrentQuery()).getManifestVersion();
    assertThat(v1).isEqualTo(v2).hasSize(16);

    when(repository.findAllActive())
        .thenReturn(
            List.of(
                manifest("iam", 0L, "/iam", null, null),
                manifest("claim", 0L, "/sclaim/claim", null, null)));
    String v3 = service.current(new MenuCurrentQuery()).getManifestVersion();
    assertThat(v3).isNotEqualTo(v1);
  }

  @Test
  void malformedJsonFailsOpenToUnrestricted() {
    AppUiManifest bad =
        AppUiManifest.create(
            "claim",
            null,
            "claim",
            "appstore",
            "//localhost:3013",
            "/sclaim/claim",
            "browser",
            "1.0",
            "1.0.0",
            "not-json",
            "not-json",
            "not-json",
            null,
            null,
            0,
            0L);
    when(repository.findAllActive()).thenReturn(List.of(bad));

    AppUiManifestDTO.ManifestBundle bundle = service.current(new MenuCurrentQuery());

    assertThat(bundle.getApps()).hasSize(1);
    assertThat(bundle.getApps().get(0).getIntents()).isEmpty();
    assertThat(bundle.getApps().get(0).getCapabilities()).isEmpty();
  }
}
