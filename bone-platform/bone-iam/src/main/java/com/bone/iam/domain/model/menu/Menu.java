package com.bone.iam.domain.model.menu;

import com.bone.core.annotation.Deleted;
import com.bone.core.annotation.Id;
import com.bone.core.domain.TenantAggregateRoot;
import com.bone.core.domain.id.GeneratedValue;
import com.bone.core.domain.id.GenerationStrategy;
import com.bone.core.exception.DomainException;
import com.bone.iam.domain.model.menu.valueobject.MenuClassification;
import com.bone.metadata.sdk.domain.annotation.Table;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PRIVATE)
@Table("iam_menu")
public class Menu extends TenantAggregateRoot<Long> {

  /**
   * 逻辑删除标记。
   *
   * <p><b>为何必须显式声明</b>：bone-metadata-sdk 的 {@code TableMetadata#isSoftDeletable()} 判据是 <b>实体内是否存在带
   * {@link com.bone.core.annotation.Deleted} 的字段</b>，与 DDL 有无 {@code deleted} 列无关。 {@code
   * TenantAggregateRoot} 只提供 {@code tenantId}，不像 {@code AbstractEntity} 那样自带该字段； 本类若不声明，{@code
   * Repository#deleteById} 会发出 {@code DELETE FROM} —— 删除即整行物理消失、不可审计不可恢复。
   *
   * <p>本表<b>无唯一索引</b>，故恢复软删不存在「同值无法重建」冲突（见soft-delete-declaration-baseline.json 的 {@code
   * _uk_conflict} 段）。
   */
  // 必须紧贴字段（与 Dept 同理）：门禁 DELETED_FIELD_RE 只看注解与字段相邻，
  // 中间夹注释块就会被判成「缺软删声明」。
  @Deleted private Boolean deleted = false;

  @Id
  @GeneratedValue(strategy = GenerationStrategy.DISTRIBUTED_ID)
  private Long id;

  private String name;
  private Long parentId;
  private String path;
  private String icon;
  private Integer orderNo;
  private String permission;

  /**
   * 归属域（iam / system / metadata / masterdata / integration / extension / generator / ai / claim /
   * procure / commerce / expense / infra），取值校验见 {@link MenuClassification#APP_IDS}。
   *
   * <p><b>注意</b>：这是<b>归属</b>不是<b>运行载体</b>。费用报销页面由元数据运行时渲染（path 落 {@code
   * /metadata#/entities/...}），但归属是 {@code expense}。前端路由仍由 {@code path} 决定， 不能拿 {@code appId} 当前缀去拼
   * URL，否则报销域菜单会指向不存在的路由。
   */
  private String appId;

  /** 归属层级 L0/L1/L2/L3；{@code personalizable} 由它推导，不单独存列。 */
  private String layer;

  /** 岗位工作区（SAP Fiori Space 语义）：外壳侧栏按它分组。按钮可为空。 */
  private String workspace;

  /** 语义导航对象（C2 Intent 契约解析键），与 {@link #intentAction} 同空或同非空。 */
  private String intentObject;

  /** 语义导航动作（display / list / create / approve / adjust）。 */
  private String intentAction;

  private Integer type;
  private LocalDateTime createdAt;
  private LocalDateTime updatedAt;

  /**
   * 校验菜单路由 path。
   *
   * <p><b>为何必须在域内校验</b>：菜单 path 的约定是 {@code /<微应用>#/<子路由>}（见菜单与路由一致性门禁）， 前端 shell 按 {@code BASE +
   * path} 直接导航。缺前导 {@code /} 时拼出来的 URL 形如 {@code http://localhost:3000E2Exxx-3}， 浏览器判定为非法 URL ⇒
   * 该菜单<b>永远点不开</b>，且在菜单树里看起来与正常菜单无异 —— 是典型的「配了不生效」： 2026-10-23 全模块 UI 巡检实测，历史 E2E 数据残留的 4 条 {@code
   * E2E<ts>-3} 菜单因此让 60 个菜单的巡检挂了 4 个， 且报错落在探针侧（{@code Cannot navigate to invalid
   * URL}），从前端根本看不出是数据问题。
   *
   * <p><b>为何只校验前导斜杠、不强求 {@code #}</b>：裸 {@code /<app>} 会落到微应用默认页（重复入口，由 menu-single-entry
   * 门禁另案拦截），属「能打开但不理想」；而缺 {@code /} 是「根本打不开」。先拦死不可用的那一类， 避免一次性收紧把既有数据全打成非法。
   *
   * <p><b>为何允许空</b>：目录型节点（{@code type != 1}）本身不可导航，path 留空是合法形态。
   */
  private static String requireReachablePath(String path) {
    if (path == null || path.isBlank()) {
      return path;
    }
    if (!path.startsWith("/")) {
      throw new DomainException("菜单路由必须以 / 开头，当前值: " + path);
    }
    return path;
  }

  public static Menu create(
      String name,
      Long parentId,
      String path,
      String icon,
      Integer orderNo,
      String permission,
      Integer type,
      MenuClassification classification,
      Long tenantId) {
    Menu menu = new Menu();
    menu.name = name;
    menu.parentId = parentId;
    menu.path = requireReachablePath(path);
    menu.icon = icon;
    menu.orderNo = orderNo == null ? 0 : orderNo;
    menu.permission = permission;
    menu.type = type == null ? 1 : type;
    if (classification == null) {
      throw new DomainException("菜单归属不能为空");
    }
    classification.validateFor(menu.type);
    menu.applyClassification(classification);
    menu.setTenantId(tenantId);
    menu.createdAt = LocalDateTime.now();
    menu.updatedAt = LocalDateTime.now();
    return menu;
  }

  public void update(
      String name,
      Long parentId,
      String path,
      String icon,
      Integer orderNo,
      String permission,
      Integer type,
      MenuClassification classification) {
    // 先确定新 type 再校验归属：workspace 是否必填取决于 type，
    // 若先校验旧 type，「按钮改成菜单」这条转换会把 null workspace 放过去，落成一条无分组的导航项。
    Integer effectiveType = type == null ? this.type : type;
    if (classification == null) {
      throw new DomainException("菜单归属不能为空");
    }
    classification.validateFor(effectiveType);

    this.name = name;
    this.parentId = parentId;
    this.path = requireReachablePath(path);
    this.icon = icon;
    this.orderNo = orderNo;
    this.permission = permission;
    this.type = effectiveType;
    applyClassification(classification);
    this.updatedAt = LocalDateTime.now();
  }

  /**
   * 只改归属，不动名称/父子/路由/权限 —— 归属维护接口（{@code PUT /menus/{id}/classification}）的唯一入口。
   *
   * <p><b>为什么单独开一个方法</b>：菜单的「结构性字段」与「归属」由不同角色维护（前者是 IAM 管理员改导航结构， 后者是应用负责人归属自己的功能）。 若共用 {@link
   * #update}，调用方为了改一个 {@code workspace} 必须把 name/path/permission 一并回传， 任何一个字段回传旧值都可能覆盖掉别人刚做的修改。
   */
  public void reclassify(MenuClassification classification) {
    if (classification == null) {
      throw new DomainException("菜单归属不能为空");
    }
    classification.validateFor(this.type);
    applyClassification(classification);
    this.updatedAt = LocalDateTime.now();
  }

  /** 归属快照：读侧装配 DTO 与「是否可个性化」推导的唯一取值点。 */
  public MenuClassification classification() {
    return MenuClassification.of(appId, layer, workspace, intentObject, intentAction);
  }

  /** 是否允许用户个性化（隐藏 / 置顶）：由 {@code layer} 推导，不落库。 */
  public boolean personalizable() {
    return MenuClassification.personalizable(layer);
  }

  /**
   * 写入五个归属字段。校验<b>不</b>在这里做：{@code create} 的 type 已定型后才好判 workspace 是否必填， 由调用方在 type 就绪后调 {@link
   * MenuClassification#validateFor(Integer)}，避免同一规则两处实现。
   */
  private void applyClassification(MenuClassification classification) {
    this.appId = classification.getAppId();
    this.layer = classification.getLayer();
    this.workspace = classification.getWorkspace();
    this.intentObject = classification.getIntentObject();
    this.intentAction = classification.getIntentAction();
  }
}
