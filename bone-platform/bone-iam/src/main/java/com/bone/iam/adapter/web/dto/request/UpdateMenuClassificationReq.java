package com.bone.iam.adapter.web.dto.request;

import lombok.Data;

/** 归属维护请求体：只含五个归属字段，语义见 {@code PUT /api/v1/iam/menus/{id}/classification}。 */
@Data
public class UpdateMenuClassificationReq {
  private String appId;
  private String layer;
  private String workspace;
  private String intentObject;
  private String intentAction;
}
