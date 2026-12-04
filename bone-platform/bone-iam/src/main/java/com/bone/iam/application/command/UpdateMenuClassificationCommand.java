package com.bone.iam.application.command;

import lombok.Data;

/**
 * 只维护菜单归属的命令（{@code PUT /api/v1/iam/menus/{id}/classification}）。
 *
 * <p>与 {@link UpdateMenuCommand} 分开的理由：改归属的人通常不是改导航结构的人。若复用同一个命令， 应用负责人要调一个 {@code workspace} 也得把
 * name/path/permission 原样回传，任一回传了旧值就覆盖掉别人刚做的修改。
 */
@Data
public class UpdateMenuClassificationCommand {
  private Long id;
  private String appId;
  private String layer;
  private String workspace;
  private String intentObject;
  private String intentAction;
}
