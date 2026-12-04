package com.bone.iam.application.query.dto;

import java.time.LocalDateTime;
import lombok.Data;

@Data
public class MenuDTO {
  private Long id;
  private String name;
  private Long parentId;
  private String path;
  private String icon;
  private Integer orderNo;
  private String permission;
  private Integer type;
  private Long tenantId;

  /** 归属五字段 + 由 layer 推导的个性化开关，语义同 {@link MenuNode}。 */
  private String appId;

  private String layer;
  private String workspace;
  private String intentObject;
  private String intentAction;
  private Boolean personalizable;

  private LocalDateTime createdAt;
  private LocalDateTime updatedAt;
}
