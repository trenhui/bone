package com.bone.claim.adapter.web.dto.response;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/** 案件当前生效任务的归属摘要（只读）。 */
@Schema(description = "案件任务归属摘要")
public record TaskSummaryResp(
    @Schema(description = "任务ID（字符串，避免 JS 精度丢失）") String taskId,
    @Schema(description = "任务号") String taskNo,
    @Schema(description = "任务类型") String taskType,
    @Schema(description = "任务状态") String status,
    @Schema(description = "处理人ID；为空表示在池中") String assigneeId,
    @Schema(description = "归属类型 USER/DEPT/ROLE") String assigneeType,
    @Schema(description = "是否在池中待领取") boolean pooled,
    @Schema(description = "指派时间") Instant assignedAt) {}
