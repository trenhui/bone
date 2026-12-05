package com.bone.iam.adapter.web.controller;

import com.bone.core.model.ApiResponse;
import com.bone.iam.application.AppUiManifestApplicationService;
import com.bone.iam.application.query.dto.AppUiManifestDTO;
import com.bone.iam.application.query.qry.MenuCurrentQuery;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 应用 UI 装载清单端点（P1）。
 *
 * <p>{@code GET /api/v1/apps/ui-manifest}：只要求已认证（URL 层 anyRequest().authenticated()）， <b>不挂
 * iam:apps:read</b>——普通用户要能看到自己被授权的应用入口。经网关 {@code /api/v1/apps/**} 已放行到 IAM。
 *
 * <p>注意方法与路径顺序：Spring 对 {@code /apps/{id}} 与 {@code /apps/ui-manifest} 的映射， 静态路径 {@code
 * ui-manifest} 优先级高于路径变量，不会被当成 id 解析（此处 id 为 Long，即便误匹配也会 400，但静态优先）。
 */
@RestController
@RequestMapping("/api/v1/apps")
@RequiredArgsConstructor
public class AppUiManifestController {

  private final AppUiManifestApplicationService appUiManifestApplicationService;

  @GetMapping("/ui-manifest")
  public ApiResponse<AppUiManifestDTO.ManifestBundle> uiManifest(MenuCurrentQuery qry) {
    return ApiResponse.success(appUiManifestApplicationService.current(qry));
  }
}
