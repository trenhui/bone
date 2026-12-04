package com.bone.iam.adapter.web.dto.request;

import lombok.Data;

@Data
public class CreateMenuReq {
  private String name;
  private Long parentId;
  private String path;
  private String icon;
  private Integer orderNo;
  private String permission;
  private Integer type;
  private Long tenantId;

  /** 归属域（十三值之一），必填。 */
  private String appId;

  /** 归属层级 L0/L1/L2/L3，必填。 */
  private String layer;

  /** 岗位工作区：目录与菜单必填，按钮可空。 */
  private String workspace;

  /** 语义导航对象，与 {@code intentAction} 同空或同非空。 */
  private String intentObject;

  /** 语义导航动作，与 {@code intentObject} 同空或同非空。 */
  private String intentAction;
}
