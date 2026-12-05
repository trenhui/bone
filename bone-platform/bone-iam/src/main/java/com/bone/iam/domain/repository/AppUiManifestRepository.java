package com.bone.iam.domain.repository;

import com.bone.iam.domain.model.app.AppUiManifest;
import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.dsl.QueryBuilder;
import java.util.List;

/**
 * 应用 UI 清单域仓储（P1 L1 注册）。
 *
 * <p>读模型仅涉及本聚合，按 ADR-0030 不另设 QueryPort：{@code listAll()} 由 SDK 提供，租户/状态/可见性过滤 在应用层完成（与
 * MenuApplicationService.current 同构，便于对齐可见性链）。
 */
public interface AppUiManifestRepository extends Repository<AppUiManifest, Long> {

  /** 全量清单（可见性过滤前取数，租户过滤在应用层完成）。 */
  default List<AppUiManifest> findAllActive() {
    return QueryBuilder.from(AppUiManifest.class).list();
  }
}
