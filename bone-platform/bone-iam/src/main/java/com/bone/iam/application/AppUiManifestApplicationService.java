package com.bone.iam.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.core.security.auth.CurrentAccountResolver;
import com.bone.iam.application.query.dto.AppUiManifestDTO;
import com.bone.iam.application.query.qry.MenuCurrentQuery;
import com.bone.iam.application.support.TenantScopeResolver;
import com.bone.iam.domain.gateway.TenantProvider;
import com.bone.iam.domain.model.app.AppUiManifest;
import com.bone.iam.domain.repository.AppUiManifestRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 应用 UI 清单查询门面（Application Service First）。
 *
 * <p><b>为何不挂 {@code iam:apps:read}</b>（与 {@link MenuApplicationService#current} 同构）： {@code
 * iam:apps:read} 是进入「应用管理页」的管理码，普通角色没有。清单是「让普通用户看到自己被授权的应用入口」， 挂管理码会让除管理员外所有人 403 ——
 * 前端只能回退硬编码，注册中心形同虚设。主体取自 JWT， 返回内容按该主体的租户 + 角色收敛，可见性链不依赖管理码。
 *
 * <p><b>可见性双链</b>：本服务只做「入口可见性」（visibleTenants / visibleRoles / status）， 「能否执行」由各业务
 * {@code @PreAuthorize} 决定。撤销应用授权后本清单隐藏入口，但已打开页面的请求仍被 后端 403 —— 隐藏入口 ≠ 撤销授权。
 */
@Service
@RequiredArgsConstructor
@NoDomainEvent
public class AppUiManifestApplicationService {

  /** 静态工具：清单 JSON 解析无外部依赖，避免构造器注入在单测/异常路径上变 null。 */
  private static final ObjectMapper MAPPER = new ObjectMapper();

  private final AppUiManifestRepository repository;
  private final TenantProvider tenantProvider;

  @Transactional(readOnly = true)
  public AppUiManifestDTO.ManifestBundle current(MenuCurrentQuery qry) {
    Long tenantId = TenantScopeResolver.resolve(tenantProvider, qry.getTenantId());

    var principal = CurrentAccountResolver.currentPrincipal().orElse(null);
    Set<String> roleCodes =
        principal != null && principal.roleCodes() != null
            ? new HashSet<>(principal.roleCodes())
            : Set.of();

    List<AppUiManifest> all = repository.findAllActive();
    // 与菜单一致：租户自有清单为空时继承平台租户(0)模板，避免新租户登录后无任何入口。
    List<AppUiManifest> scoped = filterByTenant(all, tenantId);

    List<AppUiManifestDTO> apps = new ArrayList<>();
    for (AppUiManifest m : scoped) {
      if (m.getStatus() != null && m.getStatus() == 1) continue;
      if (!visibleToTenant(m, tenantId)) continue;
      if (!visibleToRole(m, roleCodes)) continue;
      apps.add(toDto(m));
    }
    apps.sort(Comparator.comparingInt(a -> a.getOrder() == null ? 0 : a.getOrder()));

    AppUiManifestDTO.ManifestBundle bundle = new AppUiManifestDTO.ManifestBundle();
    bundle.setApps(apps);
    bundle.setManifestVersion(versionOf(apps));
    return bundle;
  }

  private List<AppUiManifest> filterByTenant(List<AppUiManifest> all, Long tenantId) {
    Long tid = tenantId == null ? 0L : tenantId;
    List<AppUiManifest> own = all.stream().filter(m -> tid.equals(m.getTenantId())).toList();
    if (own.isEmpty() && tid != 0L) {
      return all.stream().filter(m -> Long.valueOf(0L).equals(m.getTenantId())).toList();
    }
    return own;
  }

  private boolean visibleToTenant(AppUiManifest m, Long tenantId) {
    Set<String> allowed = parseStringSet(m.getVisibleTenantsJson());
    if (allowed.isEmpty()) return true;
    return allowed.contains(String.valueOf(tenantId == null ? 0L : tenantId));
  }

  private boolean visibleToRole(AppUiManifest m, Set<String> roleCodes) {
    Set<String> allowed = parseStringSet(m.getVisibleRolesJson());
    if (allowed.isEmpty()) return true;
    for (String role : allowed) {
      if (roleCodes.contains(role)) return true;
    }
    return false;
  }

  private Set<String> parseStringSet(String json) {
    if (json == null || json.isBlank()) return Set.of();
    try {
      List<String> list = MAPPER.readValue(json, new TypeReference<List<String>>() {});
      return new HashSet<>(list);
    } catch (Exception e) {
      // 清单配错不应让整个入口消失（fail-open 到「不限制」），但由写入侧校验拦截脏 JSON。
      return Set.of();
    }
  }

  private AppUiManifestDTO toDto(AppUiManifest m) {
    AppUiManifestDTO dto = new AppUiManifestDTO();
    dto.setAppId(m.getAppId());
    dto.setCode(m.getCode());
    dto.setName(m.getName());
    dto.setIcon(m.getIcon());
    dto.setEntry(m.getEntry());
    dto.setRouteBase(m.getRouteBase());
    dto.setRouter(m.getRouter());
    dto.setContractVersion(m.getContractVersion());
    dto.setThemeTokenVersion(m.getThemeTokenVersion());
    dto.setHealthCheck(m.getHealthCheck());
    dto.setOrder(m.getOrderNo());
    try {
      if (m.getIntentsJson() != null && !m.getIntentsJson().isBlank()) {
        dto.setIntents(
            MAPPER.readValue(
                m.getIntentsJson(), new TypeReference<List<AppUiManifestDTO.IntentDTO>>() {}));
      } else {
        dto.setIntents(List.of());
      }
      if (m.getCapabilitiesJson() != null && !m.getCapabilitiesJson().isBlank()) {
        dto.setCapabilities(
            MAPPER.readValue(m.getCapabilitiesJson(), new TypeReference<List<String>>() {}));
      } else {
        dto.setCapabilities(List.of());
      }
    } catch (Exception e) {
      dto.setIntents(List.of());
      dto.setCapabilities(List.of());
    }
    return dto;
  }

  /** 版本 = 可见清单关键字段（appId|entry|routeBase|router|contract）拼接的 SHA-256 前 16 位。 */
  private String versionOf(List<AppUiManifestDTO> apps) {
    StringBuilder seed = new StringBuilder();
    for (AppUiManifestDTO a : apps) {
      seed.append(a.getAppId())
          .append('|')
          .append(a.getEntry())
          .append('|')
          .append(a.getRouteBase())
          .append('|')
          .append(a.getRouter())
          .append('|')
          .append(a.getContractVersion())
          .append(';');
    }
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256")
              .digest(seed.toString().getBytes(StandardCharsets.UTF_8));
      StringBuilder hex = new StringBuilder();
      for (int i = 0; i < 8; i++) hex.append(String.format("%02x", digest[i]));
      return hex.toString();
    } catch (NoSuchAlgorithmException e) {
      return Integer.toHexString(seed.toString().hashCode());
    }
  }
}
