package com.bone.iam.application.query.dto;

import java.util.ArrayList;
import java.util.List;
import lombok.Data;

@Data
public class MenuNode {
  private String id;
  private String parentId;
  private String name;
  private String path;
  private String icon;
  private Integer order;
  private String permission;

  /**
   * 节点类型（与 {@code iam_menu.type} 一致）：0-目录 / 1-菜单 / 2-按钮。
   *
   * <p>2026-10-08 补齐：此前 {@code GET /menus/current} 不下发 type，前端无法区分「导航项」与 「按钮级权限点」，导致 IAM
   * 里维护好的按钮权限到不了浏览器 ⇒ 按钮要么全露给所有人、要么只能写死。 现在 type=2 的节点随菜单一起下发，前端据此构建按钮权限清单。
   */
  private Integer type;

  /**
   * 归属域（十三值之一）。前端据此组织应用启动器，<b>不用来判断路由前缀</b> —— 费用报销由元数据运行时渲染， path 在 {@code
   * /metadata#/entities/...} 但归属是 {@code expense}；拿 appId 拼前缀会让这些菜单指向不存在的路由。
   */
  private String appId;

  /** 归属层级 L0/L1/L2/L3：外壳据此显示层级标识，并决定能否个性化。 */
  private String layer;

  /**
   * 岗位工作区：外壳侧栏<b>按它分组</b>渲染。
   *
   * <p>为空表示未归属（迁移窗口或历史数据），前端必须归入「未分组」区并保持可点击 —— 早前版本用路由前缀白名单直接丢弃未登记节点， 表现为「接口有数据、侧边栏没有」的无声故障。
   * 按钮（type=2）不进导航，故该字段为空是正常形态。
   */
  private String workspace;

  /** 语义导航对象（C2 Intent 契约解析键）。 */
  private String intentObject;

  /** 语义导航动作（display / list / create / approve / adjust）。 */
  private String intentAction;

  /**
   * 是否允许用户个性化（隐藏 / 置顶）：由 {@code layer} 推导，不落库、不设第二配置源。
   *
   * <p>L0/L1 是管理员基线，隐藏掉「租户管理」不会让人少看一个页面，只会让人以为系统坏了；L2/L3 允许个性化。 本字段与 {@code iam_menu} 无关，是读侧计算结果。
   */
  private Boolean personalizable;

  private List<MenuNode> children = new ArrayList<>();
}
