package com.bone.iam.application.query.dto;

import java.util.ArrayList;
import java.util.List;
import lombok.Data;

/**
 * 菜单归属台账（{@code GET /api/v1/iam/menus/classification}）。
 *
 * <p><b>为什么需要这个接口</b>：归属落库之后，「到底有多少菜单没归属」必须有一个随时可查的答案。 迁移时的自校验只在那一刻有效；此后若有人绕过 API 直写数据库、或新增了菜单模板漏填，
 * 没有台账就只能等前端表现为「侧边栏少了几个菜单」才被发现 —— 而那时已无法判断少了什么。
 *
 * <p>{@link #unclassified} <b>恒为空是本次交付的验收点之一</b>，它同时是运行期的门禁：任何时刻非空都说明有脏数据进了库。
 */
@Data
public class MenuClassificationDTO {

  /** 纳入台账的导航节点总数（type ∈ (0,1)）；按钮不计入。 */
  private int total;

  /** 按层级的分布，L0 → L3 升序，缺失的层级补 0（便于前端画固定四行）。 */
  private List<LayerCount> byLayer = new ArrayList<>();

  /** 按岗位工作区的分布，数量降序。 */
  private List<WorkspaceCount> byWorkspace = new ArrayList<>();

  /** 按归属域的分布，数量降序。 */
  private List<AppCount> byApp = new ArrayList<>();

  /** 未归属导航节点清单；正常状态下为空，非空即数据缺陷。 */
  private List<Unclassified> unclassified = new ArrayList<>();

  @Data
  public static class LayerCount {
    private String layer;
    private int count;

    public LayerCount() {}

    public LayerCount(String layer, int count) {
      this.layer = layer;
      this.count = count;
    }
  }

  @Data
  public static class WorkspaceCount {
    private String workspace;
    private int count;

    public WorkspaceCount() {}

    public WorkspaceCount(String workspace, int count) {
      this.workspace = workspace;
      this.count = count;
    }
  }

  @Data
  public static class AppCount {
    private String appId;
    private int count;

    public AppCount() {}

    public AppCount(String appId, int count) {
      this.appId = appId;
      this.count = count;
    }
  }

  @Data
  public static class Unclassified {
    private String id;
    private String name;
    private String path;
    private Integer type;

    public Unclassified() {}

    public Unclassified(String id, String name, String path, Integer type) {
      this.id = id;
      this.name = name;
      this.path = path;
      this.type = type;
    }
  }
}
