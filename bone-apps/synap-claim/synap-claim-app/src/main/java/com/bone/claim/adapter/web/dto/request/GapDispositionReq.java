package com.bone.claim.adapter.web.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 缺口处置请求。
 *
 * <p>{@code expectedVersion} 是客户端加载时看到的最新处置记录 ID；非空且与库中最新不一致时返回 409，
 * 避免两个人同时改同一缺口时后写覆盖前写。重复提交同一结论且版本一致时幂等返回。
 */
@Schema(description = "审核缺口处置请求")
public record GapDispositionReq(
    @Schema(description = "缺口稳定标识（{claimId}:signal:{id} 或 {claimId}:check:{id}）")
        @NotBlank
        @Size(max = 128)
        String gapKey,
    @Schema(description = "缺口来源码（signal id / checklist id）") @NotBlank @Size(max = 64)
        String gapSource,
    @Schema(description = "处置结论：DEFERRED=稍后，DONE=已处理") @NotBlank @Size(max = 16) String disposition,
    @Schema(description = "处置说明/依据（可选）") @Size(max = 512) String note,
    @Schema(description = "客户端看到的最新处置记录 ID（乐观锁，可选）") Long expectedVersion) {}
