package com.bone.iam.application.query.qry;

import lombok.Data;

/**
 * 归属台账查询条件。
 *
 * <p>只有租户一个维度：台账是「当前这一份菜单模板归得对不对」的体检，按应用/层级切分由响应里的分布给出， 不需要在服务端做二次筛选（菜单总量是百级，前端拿到全量分布足够）。
 */
@Data
public class MenuClassificationQuery {
  private Long tenantId;
}
