package com.bone.iam.adapter.web.dto.request;

import lombok.Data;

@Data
public class UpdateMenuReq {
  private String name;
  private Long parentId;
  private String path;
  private String icon;
  private Integer orderNo;
  private String permission;
  private Integer type;

  /** 归属五字段：编辑是全量语义，缺任一项都会被域内校验拒绝。 */
  private String appId;

  private String layer;
  private String workspace;
  private String intentObject;
  private String intentAction;
}
