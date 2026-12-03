package com.bone.claim.adapter.web.dto.response;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/**
 * 缺口处置的当前状态（每个 gapKey 一条最新记录）。
 *
 * <p>{@code version} 是记录 ID（字符串），前端下次提交时回传做乐观锁；{@code handledAt} 是处置时间， 保留秒级即可，前端按需格式化。
 */
@Schema(description = "审核缺口处置状态")
public record GapDispositionResp(
    @Schema(description = "缺口稳定标识") String gapKey,
    @Schema(description = "缺口来源码") String gapSource,
    @Schema(description = "处置结论：DEFERRED/DONE") String disposition,
    @Schema(description = "处置人ID") String handlerId,
    @Schema(description = "处置时责任岗位快照") String handlerRole,
    @Schema(description = "处置说明") String note,
    @Schema(description = "处置时间") Instant handledAt,
    @Schema(description = "记录ID（乐观锁版本）") String version) {}
