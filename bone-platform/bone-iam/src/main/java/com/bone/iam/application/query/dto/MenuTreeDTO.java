package com.bone.iam.application.query.dto;

import java.util.ArrayList;
import java.util.List;
import lombok.Data;

@Data
public class MenuTreeDTO {
  private Long id;
  private String name;
  private Long parentId;
  private String path;
  private String icon;
  private Integer orderNo;
  private String permission;
  private Integer type;

  /** 归属域（十三值之一）；菜单管理页据此维护归属，前端不用它拼路由前缀。 */
  private String appId;

  /** 归属层级 L0/L1/L2/L3。 */
  private String layer;

  /** 岗位工作区；为空表示未归属，前端归入「未分组」而不得丢弃。 */
  private String workspace;

  /** 语义导航对象。 */
  private String intentObject;

  /** 语义导航动作。 */
  private String intentAction;

  /** 是否允许用户个性化：由 {@code layer} 推导（L2/L3 为 true），不落库。 */
  private Boolean personalizable;

  private List<MenuTreeDTO> children = new ArrayList<>();
}
