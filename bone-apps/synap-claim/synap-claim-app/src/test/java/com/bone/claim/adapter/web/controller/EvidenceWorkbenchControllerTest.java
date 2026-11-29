package com.bone.claim.adapter.web.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.bone.claim.application.EvidenceApplicationService;
import com.bone.claim.application.EvidenceWorkbenchApplicationService;
import com.bone.claim.common.EvidenceWorkbenchReasonCodes;
import com.bone.claim.domain.model.evidence.Evidence;
import com.bone.core.model.ApiResponse;
import java.lang.reflect.Method;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.slf4j.MDC;
import org.springframework.security.access.prepost.PreAuthorize;

/** 影像作业台端点契约：服务端取操作人、写权限、请求体正确委托给应用服务。 */
class EvidenceWorkbenchControllerTest {

  private static final long CLAIM_ID = 1001L;
  private static final long EVIDENCE_ID = 7L;

  private EvidenceWorkbenchApplicationService workbenchService;
  private EvidenceController controller;

  @BeforeEach
  void setUp() {
    MDC.put("userId", "op-http");
    workbenchService = mock(EvidenceWorkbenchApplicationService.class);
    controller = new EvidenceController(mock(EvidenceApplicationService.class), workbenchService);
  }

  @AfterEach
  void tearDown() {
    MDC.clear();
  }

  @Test
  @DisplayName("批量端点复用写权限，未新增权限点")
  void batchEndpointsUseWriteAuthority() throws NoSuchMethodException {
    for (String method :
        List.of("batchDelete", "batchPush", "batchOcr", "saveDiff", "bindInvoice")) {
      Method target =
          switch (method) {
            case "batchDelete", "batchPush" -> EvidenceController.class.getMethod(
                method, long.class, EvidenceController.BatchEvidenceReq.class);
            case "batchOcr" -> EvidenceController.class.getMethod(
                method, long.class, EvidenceController.BatchOcrReq.class);
            case "saveDiff" -> EvidenceController.class.getMethod(
                method, long.class, long.class, EvidenceController.SaveDiffReq.class);
            default -> EvidenceController.class.getMethod(
                method, long.class, long.class, EvidenceController.BindInvoiceReq.class);
          };
      PreAuthorize annotation = target.getAnnotation(PreAuthorize.class);
      assertThat(annotation).isNotNull();
      assertThat(annotation.value()).contains("claim:claims:write");
    }
  }

  @Test
  @DisplayName("增量 diff：操作人由登录上下文取，返回统一 ApiResponse 与作业台视图")
  void saveDiffUsesServerOperator() {
    Evidence evidence = mock(Evidence.class);
    when(evidence.getId()).thenReturn(EVIDENCE_ID);
    when(evidence.getClaimId()).thenReturn(CLAIM_ID);
    when(evidence.getExtractedJson()).thenReturn("{\"fields\":[],\"workbench\":{\"lastDiff\":{}}}");
    when(workbenchService.saveDiff(any())).thenReturn(evidence);

    ApiResponse<?> response =
        controller.saveDiff(
            CLAIM_ID,
            EVIDENCE_ID,
            new EvidenceController.SaveDiffReq(
                3L,
                EvidenceWorkbenchReasonCodes.DIFF_CORRECTION,
                Map.of("invoice_no", "87654321")));

    ArgumentCaptor<EvidenceWorkbenchApplicationService.SaveDiff> command =
        ArgumentCaptor.forClass(EvidenceWorkbenchApplicationService.SaveDiff.class);
    verify(workbenchService).saveDiff(command.capture());
    assertThat(command.getValue().operatorId()).isEqualTo("op-http");
    assertThat(command.getValue().changes()).containsEntry("invoice_no", "87654321");
    assertThat(response.getData())
        .isInstanceOf(com.bone.claim.adapter.web.dto.response.EvidenceResp.class);
  }

  @Test
  @DisplayName("批量 OCR：请求项原样转成应用命令，原因码与操作人不由客户端声明")
  void batchOcrDelegates() {
    when(workbenchService.batchOcr(any()))
        .thenReturn(new EvidenceWorkbenchApplicationService.OcrBatchResult("b-1", 1, 1, List.of()));

    controller.batchOcr(
        CLAIM_ID,
        new EvidenceController.BatchOcrReq(
            List.of(new EvidenceController.BatchOcrReq.OcrItem(EVIDENCE_ID, null)),
            EvidenceWorkbenchReasonCodes.OCR_RETRY));

    ArgumentCaptor<EvidenceWorkbenchApplicationService.OcrCommand> command =
        ArgumentCaptor.forClass(EvidenceWorkbenchApplicationService.OcrCommand.class);
    verify(workbenchService).batchOcr(command.capture());
    assertThat(command.getValue().items()).hasSize(1);
    assertThat(command.getValue().operatorId()).isEqualTo("op-http");
  }
}
