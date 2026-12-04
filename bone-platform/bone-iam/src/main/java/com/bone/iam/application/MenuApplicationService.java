package com.bone.iam.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.core.security.auth.CurrentAccountResolver;
import com.bone.iam.application.command.CreateMenuCommand;
import com.bone.iam.application.command.DeleteMenuCommand;
import com.bone.iam.application.command.UpdateMenuClassificationCommand;
import com.bone.iam.application.command.UpdateMenuCommand;
import com.bone.iam.application.query.dto.MenuClassificationDTO;
import com.bone.iam.application.query.dto.MenuNode;
import com.bone.iam.application.query.dto.MenuTreeDTO;
import com.bone.iam.application.query.qry.MenuClassificationQuery;
import com.bone.iam.application.query.qry.MenuCurrentQuery;
import com.bone.iam.application.query.qry.MenuTreeQuery;
import com.bone.iam.application.support.TenantScopeResolver;
import com.bone.iam.common.IamErrorCodes;
import com.bone.iam.common.IamErrors;
import com.bone.iam.domain.gateway.TenantProvider;
import com.bone.iam.domain.model.menu.Menu;
import com.bone.iam.domain.model.menu.valueobject.MenuClassification;
import com.bone.iam.domain.repository.MenuRepository;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 菜单应用层统一门面（Application Service First）——菜单类用例的唯一入口。
 *
 * <p>/*
 *
 * <p>原 {@code application.command.handler.*MenuCommandHandler} 与 {@code
 * application.query.handler.MenuTreeQueryHandler / MenuCurrentQueryHandler} 已全量内联进本类。适配器只依赖本类，HTTP
 * 契约保持不变。
 *
 * <p>/*
 *
 * <p>本类不出现读侧 DSL 与 {@code TenantContext}：取数下沉 {@link MenuRepository#listAll()}，租户取值走 {@link
 * TenantProvider} 端口（E-2 / E-4.2）。
 */
/*
 * <p><b>不发 DomainEvent 豁免（E-5.4）</b>：本服务管理的聚合（Menu）当前不发布领域事件，其创建/更新/删除均属内部状态迁移、下游无上下文需感知；若将来接入事件发布，须改为调用 publishFrom 并移除本豁免。
 */
@Service
@RequiredArgsConstructor
@NoDomainEvent
public class MenuApplicationService {

  /**
   * 菜单排序契约：<b>每一层</b>（不只顶层）按 {@code order_no} 升序，同序号按 id 升序保证稳定。
   *
   * <p>缺陷背景（2026-10-28 实测）：改造前只对**根节点**排序，子节点顺序完全取决于 {@code listAll()} 的返回顺序（实际 = 主键序）。于是「菜单管理」里改
   * order_no 对子菜单毫无效果 ——同一个 path 分支下的洗牌动作看起来被保存了，侧边栏却纹丝不动（典型「配了不生效」）。 该类问题在理赔菜单上直接可见：按作业链路排好的
   * order_no 1..9 下发后仍是 id 序 （报案申请 → 理赔进度 → 核赔工作台 …）。
   */
  private static final Comparator<MenuNode> MENU_NODE_ORDER =
      Comparator.comparingInt((MenuNode n) -> n.getOrder() == null ? 0 : n.getOrder())
          .thenComparing(MenuNode::getId, MenuApplicationService::compareSnowflakeId);

  private static final Comparator<MenuTreeDTO> MENU_TREE_ORDER =
      Comparator.comparingInt((MenuTreeDTO n) -> n.getOrderNo() == null ? 0 : n.getOrderNo())
          .thenComparing(MenuTreeDTO::getId, Comparator.nullsLast(Comparator.naturalOrder()));

  private final MenuRepository menuRepository;
  private final TenantProvider tenantProvider;

  @Transactional
  public Long create(CreateMenuCommand cmd) {
    Long tenantId = resolveTenantId(cmd.getTenantId());
    Menu menu =
        Menu.create(
            cmd.getName(),
            cmd.getParentId(),
            cmd.getPath(),
            cmd.getIcon(),
            cmd.getOrderNo(),
            cmd.getPermission(),
            cmd.getType(),
            classificationOf(
                cmd.getAppId(),
                cmd.getLayer(),
                cmd.getWorkspace(),
                cmd.getIntentObject(),
                cmd.getIntentAction()),
            tenantId);
    menuRepository.save(menu);
    return menu.getId();
  }

  @Transactional
  public Long update(UpdateMenuCommand cmd) {
    Menu menu = requireMenu(cmd.getId());
    menu.update(
        cmd.getName(),
        cmd.getParentId(),
        cmd.getPath(),
        cmd.getIcon(),
        cmd.getOrderNo(),
        cmd.getPermission(),
        cmd.getType(),
        classificationOf(
            cmd.getAppId(),
            cmd.getLayer(),
            cmd.getWorkspace(),
            cmd.getIntentObject(),
            cmd.getIntentAction()));
    menuRepository.update(menu);
    return menu.getId();
  }

  /**
   * 只维护归属（{@code PUT /menus/{id}/classification}）。
   *
   * <p>不碰 name/path/permission/type，所以两个接口同时被不同角色使用也不会互相覆盖；归属规则只有 {@link Menu#reclassify} 一份实现。
   */
  @Transactional
  public Long reclassify(UpdateMenuClassificationCommand cmd) {
    Menu menu = requireMenu(cmd.getId());
    menu.reclassify(
        classificationOf(
            cmd.getAppId(),
            cmd.getLayer(),
            cmd.getWorkspace(),
            cmd.getIntentObject(),
            cmd.getIntentAction()));
    menuRepository.update(menu);
    return menu.getId();
  }

  private Menu requireMenu(Long id) {
    Menu menu = menuRepository.findById(id);
    if (menu == null) {
      throw IamErrors.of(IamErrorCodes.MENU_NOT_FOUND, id);
    }
    return menu;
  }

  private static MenuClassification classificationOf(
      String appId, String layer, String workspace, String intentObject, String intentAction) {
    return MenuClassification.of(appId, layer, workspace, intentObject, intentAction);
  }

  /**
   * 归属台账：按层级 / 工作区 / 归属域汇总导航节点，并列出未归属项。
   *
   * <p>只统计 {@code type ∈ (0,1)}：按钮是操作级权限点，其 workspace 按设计可为空（跟随父级）， 若一并计入会永久产生「未归属」噪音，把真正的导航缺陷淹掉。
   *
   * <p>{@code byLayer} 固定输出 L0–L3 四行（缺失补 0）：前端拿它画的是四层归属结构，不是「出现过哪些层」。
   * 若按数据动态出行，某一层恰好为空时图例就消失了，看起来像层级定义变了。
   */
  @Transactional(readOnly = true)
  public MenuClassificationDTO classification(MenuClassificationQuery qry) {
    Long effectiveTenant = TenantScopeResolver.resolve(tenantProvider, qry.getTenantId());
    List<Menu> navRows =
        menuRepository.listAll().stream()
            .filter(m -> effectiveTenant == null || effectiveTenant.equals(m.getTenantId()))
            .filter(m -> m.getType() == null || m.getType() != 2)
            .toList();

    MenuClassificationDTO dto = new MenuClassificationDTO();
    dto.setTotal(navRows.size());

    Map<String, Long> layerCounts =
        navRows.stream()
            .filter(m -> m.getLayer() != null)
            .collect(Collectors.groupingBy(Menu::getLayer, Collectors.counting()));
    for (String layer : List.of("L0", "L1", "L2", "L3")) {
      dto.getByLayer()
          .add(
              new MenuClassificationDTO.LayerCount(
                  layer, layerCounts.getOrDefault(layer, 0L).intValue()));
    }

    // 计数降序 + 名称升序兜底：groupingBy 的底层是 HashMap，只按计数排序时并列项的顺序逐次运行都不同，
    // 台账响应就无法在冒烟/回归里做逐字断言（曾让「同一份数据两次请求结果不同」被当成缓存问题排查）。
    navRows.stream()
        .filter(m -> m.getWorkspace() != null)
        .collect(Collectors.groupingBy(Menu::getWorkspace, Collectors.counting()))
        .entrySet()
        .stream()
        .sorted(
            Map.Entry.<String, Long>comparingByValue()
                .reversed()
                .thenComparing(Map.Entry.comparingByKey()))
        .forEach(
            e ->
                dto.getByWorkspace()
                    .add(
                        new MenuClassificationDTO.WorkspaceCount(
                            e.getKey(), e.getValue().intValue())));

    navRows.stream()
        .filter(m -> m.getAppId() != null)
        .collect(Collectors.groupingBy(Menu::getAppId, Collectors.counting()))
        .entrySet()
        .stream()
        .sorted(
            Map.Entry.<String, Long>comparingByValue()
                .reversed()
                .thenComparing(Map.Entry.comparingByKey()))
        .forEach(
            e ->
                dto.getByApp()
                    .add(new MenuClassificationDTO.AppCount(e.getKey(), e.getValue().intValue())));

    navRows.stream()
        .filter(m -> m.getAppId() == null || m.getLayer() == null || m.getWorkspace() == null)
        .sorted(Comparator.comparing(Menu::getId, Comparator.nullsLast(Comparator.naturalOrder())))
        .forEach(
            m ->
                dto.getUnclassified()
                    .add(
                        new MenuClassificationDTO.Unclassified(
                            String.valueOf(m.getId()), m.getName(), m.getPath(), m.getType())));

    return dto;
  }

  @Transactional
  public Long delete(DeleteMenuCommand cmd) {
    if (menuRepository.findById(cmd.getId()) == null) {
      throw IamErrors.of(IamErrorCodes.MENU_NOT_FOUND, cmd.getId());
    }
    menuRepository.deleteById(cmd.getId());
    return cmd.getId();
  }

  @Transactional(readOnly = true)
  public List<MenuTreeDTO> tree(MenuTreeQuery qry) {
    Long effectiveTenant = TenantScopeResolver.resolve(tenantProvider, qry.getTenantId());
    List<Menu> scoped =
        menuRepository.listAll().stream()
            .filter(m -> effectiveTenant == null || effectiveTenant.equals(m.getTenantId()))
            .toList();

    List<MenuTreeDTO> dtoList =
        new ArrayList<>(scoped.stream().map(MenuApplicationService::toTreeDto).toList());
    retainMenuKeywordMatches(dtoList, qry.getKeyword());

    Map<Long, List<MenuTreeDTO>> childrenMap =
        dtoList.stream()
            .filter(d -> d.getParentId() != null)
            .collect(Collectors.groupingBy(MenuTreeDTO::getParentId));

    dtoList.forEach(d -> d.setChildren(childrenMap.getOrDefault(d.getId(), new ArrayList<>())));
    // 每一层都排序（childrenMap 的每个 value 即一层的兄弟节点集合，原地排序即可生效）
    childrenMap.values().forEach(list -> list.sort(MENU_TREE_ORDER));

    return dtoList.stream().filter(d -> d.getParentId() == null).sorted(MENU_TREE_ORDER).toList();
  }

  /** keyword 过滤（名称 / 路由路径 / 权限码包含命中）：保留命中节点、其祖先链与其子树，保持树结构完整；keyword 为空时原样保留全部节点，无命中时返回空树。 */
  private static void retainMenuKeywordMatches(List<MenuTreeDTO> dtoList, String keyword) {
    if (keyword == null || keyword.isBlank()) {
      return;
    }
    String kw = keyword.trim();
    Set<Long> matched =
        dtoList.stream()
            .filter(
                m ->
                    contains(m.getName(), kw)
                        || contains(m.getPath(), kw)
                        || contains(m.getPermission(), kw))
            .map(MenuTreeDTO::getId)
            .collect(Collectors.toSet());
    if (matched.isEmpty()) {
      dtoList.clear();
      return;
    }
    Map<Long, Long> parentOf =
        dtoList.stream()
            .filter(d -> d.getParentId() != null)
            .collect(Collectors.toMap(MenuTreeDTO::getId, MenuTreeDTO::getParentId));
    Map<Long, List<Long>> childrenOf =
        dtoList.stream()
            .filter(d -> d.getParentId() != null)
            .collect(
                Collectors.groupingBy(
                    MenuTreeDTO::getParentId,
                    Collectors.mapping(MenuTreeDTO::getId, Collectors.toList())));
    Set<Long> keep = new HashSet<>();
    for (Long id : matched) {
      keep.add(id);
      Long parent = parentOf.get(id);
      while (parent != null && keep.add(parent)) {
        parent = parentOf.get(parent);
      }
      Deque<Long> stack = new ArrayDeque<>(childrenOf.getOrDefault(id, List.of()));
      while (!stack.isEmpty()) {
        Long child = stack.pop();
        if (keep.add(child)) {
          stack.addAll(childrenOf.getOrDefault(child, List.of()));
        }
      }
    }
    dtoList.removeIf(d -> !keep.contains(d.getId()));
  }

  private static boolean contains(String value, String keyword) {
    return value != null && value.contains(keyword);
  }

  @Transactional(readOnly = true)
  public List<MenuNode> current(MenuCurrentQuery qry) {
    Long tenantId = resolveTenantId(qry.getTenantId());

    Set<String> scopes =
        CurrentAccountResolver.currentPrincipal()
            .map(p -> new HashSet<>(p.scopes()))
            .orElseThrow(() -> IamErrors.of(IamErrorCodes.PROFILE_OWNERSHIP_DENIED, "未登录"));

    List<Menu> all = menuRepository.listAll();

    // 租户自有菜单为空 ⇒ 继承平台租户（0）的菜单模板。
    // 不继承的话，新建租户（无菜单数据）的所有成员登录后会看到空侧边栏，整个平台不可用；
    // 而菜单是"导航目录"不是业务数据，继承平台模板不泄漏任何租户数据——真正的门禁在下一行的
    // 权限码过滤：租户成员拿不到平台域权限码（且平台域码本身就禁止授予租户角色），
    // 对应的菜单项照样不会下发。
    List<Menu> scoped = all.stream().filter(m -> tenantId.equals(m.getTenantId())).toList();
    if (scoped.isEmpty() && tenantId != 0L) {
      scoped = all.stream().filter(m -> Long.valueOf(0L).equals(m.getTenantId())).toList();
    }

    List<Menu> visible =
        scoped.stream()
            .filter(
                m ->
                    m.getPermission() == null
                        || m.getPermission().isBlank()
                        || scopes.contains(m.getPermission()))
            .toList();

    List<MenuNode> nodes = visible.stream().map(MenuApplicationService::toNode).toList();

    Map<String, List<MenuNode>> childrenMap =
        nodes.stream()
            .filter(n -> n.getParentId() != null)
            .collect(Collectors.groupingBy(MenuNode::getParentId));

    nodes.forEach(n -> n.setChildren(childrenMap.getOrDefault(n.getId(), new ArrayList<>())));
    // 每一层都排序——否则侧边栏子菜单顺序 = 主键序，菜单管理里的 order_no 形同虚设
    childrenMap.values().forEach(list -> list.sort(MENU_NODE_ORDER));

    return nodes.stream().filter(n -> n.getParentId() == null).sorted(MENU_NODE_ORDER).toList();
  }

  /** 雪花 id 的字符串比较：能解析就按数值比，异常则退化为字符串比较（不因单条脏数据整棵树下发失败）。 */
  private static int compareSnowflakeId(String a, String b) {
    if (a == null || b == null) {
      return a == null ? (b == null ? 0 : 1) : -1;
    }
    try {
      return Long.compare(Long.parseLong(a), Long.parseLong(b));
    } catch (NumberFormatException ignore) {
      return a.compareTo(b);
    }
  }

  /**
   * 写侧租户归属解析：租户上下文 &gt; 0 时<b>强制</b>用上下文租户（租户管理员在命令里传其他 tenantId 视为越权企图，直接忽略，详设
   * §2.7/§2.9）；平台租户（0）/无上下文（平台管理员代操作）才接受命令传入值， 均缺省落平台租户 0。
   */
  private Long resolveTenantId(Long fromQuery) {
    Long fromContext = tenantProvider.currentTenantIdOrNull();
    if (fromContext != null && fromContext != 0L) {
      return fromContext;
    }
    if (fromQuery != null) {
      return fromQuery;
    }
    return fromContext != null ? fromContext : 0L;
  }

  /** 非平台租户（&gt; 0）强制按其过滤；平台租户（0）/无上下文回退到查询参数（详设 §3.4 / §4.8）。 */
  private static MenuTreeDTO toTreeDto(Menu m) {
    MenuTreeDTO dto = new MenuTreeDTO();
    dto.setId(m.getId());
    dto.setName(m.getName());
    dto.setParentId(m.getParentId());
    dto.setPath(m.getPath());
    dto.setIcon(m.getIcon());
    dto.setOrderNo(m.getOrderNo());
    dto.setPermission(m.getPermission());
    dto.setType(m.getType());
    dto.setAppId(m.getAppId());
    dto.setLayer(m.getLayer());
    dto.setWorkspace(m.getWorkspace());
    dto.setIntentObject(m.getIntentObject());
    dto.setIntentAction(m.getIntentAction());
    dto.setPersonalizable(MenuClassification.personalizable(m.getLayer()));
    dto.setChildren(new ArrayList<>());
    return dto;
  }

  private static MenuNode toNode(Menu m) {
    MenuNode node = new MenuNode();
    node.setId(String.valueOf(m.getId()));
    node.setParentId(m.getParentId() == null ? null : String.valueOf(m.getParentId()));
    node.setName(m.getName());
    node.setPath(m.getPath());
    node.setIcon(m.getIcon());
    node.setOrder(m.getOrderNo());
    node.setPermission(m.getPermission());
    node.setType(m.getType());
    node.setAppId(m.getAppId());
    node.setLayer(m.getLayer());
    node.setWorkspace(m.getWorkspace());
    node.setIntentObject(m.getIntentObject());
    node.setIntentAction(m.getIntentAction());
    node.setPersonalizable(MenuClassification.personalizable(m.getLayer()));
    node.setChildren(new ArrayList<>());
    return node;
  }
}
