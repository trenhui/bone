package com.bone.iam.application.command;

import lombok.Data;

@Data
public class UpdateMenuCommand {
  private Long id;
  private String name;
  private Long parentId;
  private String path;
  private String icon;
  private Integer orderNo;
  private String permission;
  private Integer type;

  /** 归属五字段：编辑是全量语义，缺任一项都会被域内校验拒绝，故随请求一并提交。 */
  private String appId;

  private String layer;
  private String workspace;
  private String intentObject;
  private String intentAction;
}
