package com.bone.iam.application.query.dto;

import java.util.List;
import java.util.Map;
import lombok.Data;

/**
 * 应用 UI 装载清单条目（P1）。字段语义见 design §3.2 的 manifest JSON。
 *
 * <p>{@code intents} / {@code capabilities} 由实体内的 JSON 串解析为结构化对象下发， Shell 只消费本 DTO，不重复解析 JSON。
 */
@Data
public class AppUiManifestDTO {
  private String appId;
  private String code;
  private String name;
  private String icon;
  private String entry;
  private String routeBase;
  private String router;
  private String contractVersion;
  private String themeTokenVersion;
  private List<IntentDTO> intents;
  private List<String> capabilities;
  private String healthCheck;
  private Integer order;

  @Data
  public static class IntentDTO {
    private String object;
    private String action;

    /** 参数正则白名单，如 claimId: "^[A-Za-z0-9_-]{1,64}$"。 */
    private Map<String, String> params;
  }

  /** 清单整体版本：所有可见条目关键字段的摘要，供 Shell 缓存协商。 */
  @Data
  public static class ManifestBundle {
    private String manifestVersion;
    private List<AppUiManifestDTO> apps;
  }
}
