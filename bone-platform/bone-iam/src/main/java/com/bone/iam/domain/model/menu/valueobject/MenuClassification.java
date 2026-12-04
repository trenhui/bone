package com.bone.iam.domain.model.menu.valueobject;

import com.bone.core.exception.DomainException;
import java.util.Set;
import java.util.TreeSet;

/**
 * 菜单归属：一条菜单属于<b>哪个应用</b>、<b>哪一层</b>、<b>哪个岗位工作区</b>，以及语义导航的 Intent 契约。
 *
 * <p><b>为什么要有这个值对象</b>：这五个字段在业务上永远同进同退 —— 一条菜单「属于采购应用、L2、采购运营工作区」 是一个不可拆的事实。此前它们根本不存在于 {@code
 * iam_menu}，只能由 path 前缀 + 权限码在代码里推断， 于是同一事实被推断了三遍（后端过滤 / 前端路由前缀白名单 / 理赔四空间 hash
 * 表），任一处漏改就表现为「接口有数据、侧边栏没有」的无声故障。
 *
 * <p><b>为什么校验放在这里而不是应用层</b>：与 {@code Menu#requireReachablePath} 同层同理 —— 写入入口不止一个（HTTP
 * 创建、归属维护接口，未来还有批量导入），域内是唯一收敛点。校验若散在应用层， 新增一个入口就漏一次。
 *
 * <p><b>{@code personalizable} 为什么不在这里存</b>：它由 {@code layer} 完全决定（L2/L3 可个性化，L0/L1 是管理员基线）。
 * 存成第六个字段必然出现「layer=L0 却 personalizable=true」这种没有任何机制能阻止的矛盾组合， 故只保留推导方法 {@link
 * #personalizable(String)}。
 */
public final class MenuClassification {

  /**
   * 平台归属域（十三值）。
   *
   * <p>与 {@code iam_menu.app_id} 列注释、{@code Bone-错误码登记} 的域划分、前端应用启动器共用同一套命名。
   * <b>新增域必须同步三处</b>：本集合、迁移列注释、前端应用注册表；漏一处的后果是管理员能存进去但前端渲染不出来。
   *
   * <p>注意 {@code app_id} 表达的是<b>归属域</b>而非<b>运行载体</b>：费用报销由元数据运行时渲染页面，但它的归属仍是 {@code expense} ——
   * 前端路由依旧由 {@code path} 决定，不能拿 {@code app_id} 当前缀。
   */
  public static final Set<String> APP_IDS =
      Set.of(
          "iam",
          "system",
          "metadata",
          "masterdata",
          "integration",
          "extension",
          "generator",
          "ai",
          "claim",
          "procure",
          "commerce",
          "expense",
          "infra");

  /** 归属层级：L0 平台内核 / L1 平台能力 / L2 业务应用 / L3 应用私有。 */
  public static final Set<String> LAYERS = Set.of("L0", "L1", "L2", "L3");

  /** 节点类型：按钮。按钮不进导航，故不要求 workspace。 */
  private static final int TYPE_BUTTON = 2;

  private final String appId;
  private final String layer;
  private final String workspace;
  private final String intentObject;
  private final String intentAction;

  private MenuClassification(
      String appId, String layer, String workspace, String intentObject, String intentAction) {
    this.appId = appId;
    this.layer = layer;
    this.workspace = workspace;
    this.intentObject = intentObject;
    this.intentAction = intentAction;
  }

  /**
   * 构造并校验<b>与节点类型无关</b>的那部分归属：应用、层级必填且取值合法，Intent 两字段必须同空或同填。
   *
   * <p>{@code workspace} 是否必填取决于 {@code type}（按钮不要求），故那一条留给 {@link #validateFor(Integer)}。
   * 分开的理由：从库内已有行还原归属时 type 已知但 workspace 可能为 NULL（按钮），构造期就拦会把历史数据判成非法。
   *
   * <p>空白字符串一律归一成 {@code null}：{@code " "} 与 {@code null} 在业务上同义，若不当归一， 校验里 {@code isBlank}
   * 过了、写库时却存了空格，后续按 {@code IS NULL} 统计未归属永远数不到它。
   */
  public static MenuClassification of(
      String appId, String layer, String workspace, String intentObject, String intentAction) {
    MenuClassification classification =
        new MenuClassification(
            trimToNull(appId),
            trimToNull(layer),
            trimToNull(workspace),
            trimToNull(intentObject),
            trimToNull(intentAction));
    classification.requireWellFormed();
    return classification;
  }

  /**
   * 按节点类型补齐剩余校验：目录与菜单必须有工作区。
   *
   * <p><b>为什么目录/菜单必须有工作区</b>：外壳侧栏按 {@code workspace} 分组渲染。缺工作区的导航项只能落进「未分组」兜底区 ——
   * 这是为迁移窗口和历史数据准备的降级通道，不是正常形态。写入口若允许它，等于主动制造待清理数据。
   *
   * <p><b>为什么按钮不要求</b>：按钮是操作级权限点，不进导航、不进侧栏分组，{@code workspace} 对它的唯一意义是「跟着父菜单一起被检索到」，由父级继承即可。
   */
  public void validateFor(Integer type) {
    if (type != null && type == TYPE_BUTTON) {
      return;
    }
    if (workspace == null) {
      throw new DomainException(
          "目录与菜单必须归属岗位工作区，当前 type=" + type + "、appId=" + appId + "；" + "缺工作区的导航项会落进侧栏「未分组」兜底区");
    }
  }

  /**
   * 是否允许用户个性化（隐藏 / 置顶）。
   *
   * <p>L0 平台内核与 L1 平台能力是管理员基线，用户只能置顶不能隐藏 —— 隐藏掉「租户管理」不会让人少看一个页面， 只会让人以为系统坏了； L2/L3
   * 是业务应用与私有功能，岗位间关注度差异大，允许个性化。
   */
  public static boolean personalizable(String layer) {
    return "L2".equals(layer) || "L3".equals(layer);
  }

  public boolean personalizable() {
    return personalizable(layer);
  }

  private void requireWellFormed() {
    if (appId == null || layer == null) {
      throw new DomainException("菜单必须归属应用与层级，当前 appId=" + appId + ", layer=" + layer);
    }
    if (!APP_IDS.contains(appId)) {
      throw new DomainException("无效的归属应用 appId=" + appId + "；只能是 " + new TreeSet<>(APP_IDS));
    }
    if (!LAYERS.contains(layer)) {
      throw new DomainException("菜单层级只能是 L0/L1/L2/L3，当前值: " + layer);
    }
    if ((intentObject == null) != (intentAction == null)) {
      throw new DomainException(
          "intent_object 与 intent_action 必须同为空或同非空，当前 object="
              + intentObject
              + ", action="
              + intentAction);
    }
  }

  private static String trimToNull(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  public String getAppId() {
    return appId;
  }

  public String getLayer() {
    return layer;
  }

  public String getWorkspace() {
    return workspace;
  }

  public String getIntentObject() {
    return intentObject;
  }

  public String getIntentAction() {
    return intentAction;
  }
}
