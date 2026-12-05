package com.bone.iam.domain.model.app;

import com.bone.core.annotation.Deleted;
import com.bone.core.annotation.Id;
import com.bone.core.domain.TenantAggregateRoot;
import com.bone.core.domain.id.GeneratedValue;
import com.bone.core.domain.id.GenerationStrategy;
import com.bone.core.exception.DomainException;
import com.bone.metadata.sdk.domain.annotation.Table;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 应用 UI 装载清单（P1 L1 注册，业界依据见 design §3.2）。
 *
 * <p>Shell 启动时拉 {@code GET /api/v1/apps/ui-manifest}，据此动态生成 qiankun {@code microApps} 与 {@code
 * activeRule}，从而「新增一个应用 Shell 代码改动为 0」。本实体只存**平台如何装载应用**的元数据 （entry / routeBase / 契约版本 / 意图），不改
 * {@link BoneApplication} 的任何业务字段——业务应用信息与 UI 装载信息分离，避免影响既有权限模型。
 *
 * <p><b>可见性链</b>：{@code visibleRoles} / {@code visibleTenants}（null 或空＝不限制）决定「是否显示入口」；
 * 真正的「能否执行」由后端各业务 {@code @PreAuthorize} 决定。隐藏入口 ≠ 撤销授权（Salesforce 教训）。
 * 本实体不承载权限码，故删除本行只是隐藏入口，不影响业务授权。
 *
 * <p><b>为何显式声明 {@link Deleted}</b>：与 {@code Menu} 同理，{@code TenantAggregateRoot} 不带软删字段； 不声明则 SDK
 * 走物理删除，清单变更不可审计、不可回滚。
 */
@Getter
@NoArgsConstructor(access = AccessLevel.PRIVATE)
@Table("iam_app_ui_manifest")
public class AppUiManifest extends TenantAggregateRoot<Long> {

  @Deleted private Boolean deleted = false;

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  /** 归属域 / 应用 id（iam / system / claim / procure ...），与 iam_menu.app_id 同一枚举。 */
  private String appId;

  /** 关联 bone_application.code（如 SCLAIM）；可为空表示仅前端清单、未建业务应用记录。 */
  private String code;

  private String name;
  private String icon;

  /** 微应用入口（dev 为 //localhost:3013；prod 为静态 URL）。Shell 直接交给 qiankun。 */
  private String entry;

  /** 微应用路由前缀（如 /sclaim/claim、/iam），Shell 用作 activeRule。 */
  private String routeBase;

  /** 路由类型：browser / hash。新应用统一 browser；存量 hash 应用过渡期保留。 */
  private String router;

  /** 装载契约版本（C1）与主题 Token 版本，供 Shell 缓存协商与兼容校验。 */
  private String contractVersion;

  private String themeTokenVersion;

  /**
   * 意图列表 JSON（C2）：[{object, action, paramsRegex}]，Shell 解析 bone.navigate 用。逗号/大括号在 JSON 内，列用 TEXT。
   */
  private String intentsJson;

  /** 能力列表 JSON：["nav.intent","notification.sink","ai.tool"]，供启动器/Agent 展示。 */
  private String capabilitiesJson;

  /** 可见租户白名单 JSON（null / [] 表示不限）；角色白名单 JSON（null / [] 表示不限）。 */
  private String visibleTenantsJson;

  private String visibleRolesJson;

  private String healthCheck;

  /** 0-启用 1-停用；停用行下发时过滤，直达 URL 仍由后端业务权限拦截。 */
  private Integer status;

  private Integer orderNo;
  private LocalDateTime createdAt;
  private LocalDateTime updatedAt;

  public static AppUiManifest create(
      String appId,
      String code,
      String name,
      String icon,
      String entry,
      String routeBase,
      String router,
      String contractVersion,
      String themeTokenVersion,
      String intentsJson,
      String capabilitiesJson,
      String visibleTenantsJson,
      String visibleRolesJson,
      String healthCheck,
      Integer orderNo,
      Long tenantId) {
    if (appId == null || appId.isBlank()) {
      throw new DomainException("应用 UI 清单 appId 不能为空");
    }
    if (routeBase == null || !routeBase.startsWith("/")) {
      throw new DomainException("应用 UI 清单 routeBase 必须以 / 开头: " + routeBase);
    }
    if (router != null && !"browser".equals(router) && !"hash".equals(router)) {
      throw new DomainException("应用 UI 清单 router 只能是 browser / hash: " + router);
    }
    AppUiManifest m = new AppUiManifest();
    m.appId = appId;
    m.code = code;
    m.name = name;
    m.icon = icon;
    m.entry = entry;
    m.routeBase = routeBase;
    m.router = router == null ? "hash" : router;
    m.contractVersion = contractVersion == null ? "1.0" : contractVersion;
    m.themeTokenVersion = themeTokenVersion == null ? "1.0.0" : themeTokenVersion;
    m.intentsJson = intentsJson;
    m.capabilitiesJson = capabilitiesJson;
    m.visibleTenantsJson = visibleTenantsJson;
    m.visibleRolesJson = visibleRolesJson;
    m.healthCheck = healthCheck;
    m.status = 0;
    m.orderNo = orderNo == null ? 0 : orderNo;
    m.setTenantId(tenantId == null ? 0L : tenantId);
    m.createdAt = LocalDateTime.now();
    m.updatedAt = LocalDateTime.now();
    return m;
  }
}
