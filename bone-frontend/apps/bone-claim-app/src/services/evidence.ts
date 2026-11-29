/**
 * synapClaim · 证据材料 + 附件上传（A2 Evidence 聚合 + bone-file 平台文件服务）。
 *
 * 影像本体走附件服务 STS 直传，本接口只登记 fileRef。
 */

import { createApiClient } from '@bone/shared-services';
import type { ApiResponse } from '@bone/shared-types';
import type {
  BatchEvidenceReq,
  BatchOcrReq,
  BindInvoiceReq,
  EvidenceBatchSummary,
  EvidenceOcrBatchResult,
  EvidenceParseOutcome,
  EvidenceResp,
  FileObjectResp,
  InvoiceVerificationResult,
  RegisterEvidenceReq,
  SaveEvidenceDiffReq,
} from './types';
import { newIdempotencyKey } from './claim';

const client = createApiClient('/api/v1/claims');

/** 平台文件服务（bone-file，端口 8107；PlatformApiPaths.FILE_V1 = /api/v1/file）。 */
const fileClient = createApiClient('/api/v1/file');

export const evidenceApi = {
  list(claimId: string): Promise<ApiResponse<EvidenceResp[]>> {
    return client.get<never, ApiResponse<EvidenceResp[]>>(`/${claimId}/evidences`);
  },
  /**
   * 登记材料，返回 evidenceId。
   *
   * 类型必须是 string 而非 number：后端返回 ApiResponse<Long>（雪花 ID），平台
   * Long→String 序列化后 JSON 里是字符串（ADR-0040：number 在 2^53 截断的真实事故）。
   */
  register(claimId: string, req: RegisterEvidenceReq, idempotencyKey = newIdempotencyKey()): Promise<ApiResponse<string>> {
    return client.post<RegisterEvidenceReq, ApiResponse<string>>(`/${claimId}/evidences`, req, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  },
  /** 锁定证据集（理算前置）。返回锁定的材料条数（小整数，number 无损）。 */
  lock(claimId: string): Promise<ApiResponse<number>> {
    return client.post<never, ApiResponse<number>>(`/${claimId}/evidences/lock`);
  },
  /**
   * 批量标注影像清晰度（CLEAR/UNCLEAR/INCOMPLETE）。
   *
   * 与 lock/markParsed 同走 claim 前缀的 client；请求体是 items 数组，
   * 单张标注也由调用方包成一项。返回实际更新条数（小整数，number 无损）。
   */
  updateClearType(
    claimId: string,
    items: { evidenceId: string; clearType: string }[],
  ): Promise<ApiResponse<number>> {
    return client.post<{ items: { evidenceId: string; clearType: string }[] }, ApiResponse<number>>(
      `/${claimId}/evidences/clarity`,
      { items },
    );
  },
  /**
   * 存量材料重新分类：传 originalName 时按文件名自动识别，也可显式传 docType 覆盖。
   * 返回实际更新条数；已锁定材料会被服务端拒绝。
   */
  reclassify(
    claimId: string,
    items: {
      evidenceId: string;
      originalName?: string;
      imageType?: string;
      imageSignals?: import('./types').DocTypeImageSignals;
      docType?: string;
    }[],
  ): Promise<ApiResponse<number>> {
    return client.post<{ items: typeof items }, ApiResponse<number>>(
      `/${claimId}/evidences/reclassify`,
      { items },
    );
  },
  /** 回填解析结果（OCR/LLM 回调或人工补录）。 */
  markParsed(
    claimId: string,
    evidenceId: string,
    req: { ocrStatus?: string; ocrConfidence?: number; extractedJson?: string; verifyValid?: string },
  ): Promise<ApiResponse<void>> {
    return client.post<unknown, ApiResponse<void>>(`/${claimId}/evidences/${evidenceId}/parse-result`, req);
  },
  /** 文本层解析（数电票原文）；文本层缺失/字段不齐由后端 fail-closed 转人工。 */
  parse(
    claimId: string,
    evidenceId: string,
    rawText: string,
  ): Promise<ApiResponse<EvidenceParseOutcome>> {
    return client.post<{ rawText: string }, ApiResponse<EvidenceParseOutcome>>(
      `/${claimId}/evidences/${evidenceId}/parse`,
      { rawText },
    );
  },
  /** 图像件解析；门控关闭/网关不可用时 available=false，绝不走文本层兜底冒充成功。 */
  parseImage(
    claimId: string,
    evidenceId: string,
  ): Promise<ApiResponse<EvidenceParseOutcome>> {
    return client.post<never, ApiResponse<EvidenceParseOutcome>>(
      `/${claimId}/evidences/${evidenceId}/parse-image`,
    );
  },
  /** 增量保存解析字段：只提交变化字段，版本过期由服务端返回 409。 */
  saveDiff(
    claimId: string,
    evidenceId: string,
    req: SaveEvidenceDiffReq,
  ): Promise<ApiResponse<EvidenceResp>> {
    return client.post<SaveEvidenceDiffReq, ApiResponse<EvidenceResp>>(
      `/${claimId}/evidences/${evidenceId}/diff`,
      req,
    );
  },
  /** 绑定同案发票：票号由服务端从目标发票解析结果读取。 */
  bindInvoice(
    claimId: string,
    evidenceId: string,
    req: BindInvoiceReq,
  ): Promise<ApiResponse<EvidenceResp>> {
    return client.post<BindInvoiceReq, ApiResponse<EvidenceResp>>(
      `/${claimId}/evidences/${evidenceId}/invoice-binding`,
      req,
    );
  },
  /** 批量删除：服务端整批校验后软删，已锁定材料不会部分删除。 */
  batchDelete(
    claimId: string,
    req: BatchEvidenceReq,
  ): Promise<ApiResponse<EvidenceBatchSummary>> {
    return client.post<BatchEvidenceReq, ApiResponse<EvidenceBatchSummary>>(
      `/${claimId}/evidences/batch/delete`,
      req,
    );
  },
  /** 批量推送：写发件箱事件，由既有中继投递；返回值不等于外部投递成功。 */
  batchPush(
    claimId: string,
    req: BatchEvidenceReq,
  ): Promise<ApiResponse<EvidenceBatchSummary>> {
    return client.post<BatchEvidenceReq, ApiResponse<EvidenceBatchSummary>>(
      `/${claimId}/evidences/batch/push`,
      req,
    );
  },
  /** 批量 OCR：逐条回执真实解析状态，失败项带受控原因码。 */
  batchOcr(
    claimId: string,
    req: BatchOcrReq,
  ): Promise<ApiResponse<EvidenceOcrBatchResult>> {
    return client.post<BatchOcrReq, ApiResponse<EvidenceOcrBatchResult>>(
      `/${claimId}/evidences/batch/ocr`,
      req,
    );
  },
  /** 发票验真；UNVERIFIABLE 表示无法判定，前端不得当作通过。 */
  verify(
    claimId: string,
    evidenceId: string,
  ): Promise<ApiResponse<InvoiceVerificationResult>> {
    return client.post<never, ApiResponse<InvoiceVerificationResult>>(
      `/${claimId}/evidences/${evidenceId}/verify`,
    );
  },
};

export const attachmentApi = {
  /**
   * 上传影像本体到平台附件服务（multipart）。返回 FileObjectResp.objectName 即证据材料登记的 fileRef。
   * 证据登记只需 fileRef + 内容哈希，影像本体不经 synap-claim 应用线程池（§7.2）。
   *
   * @param opts.onProgress 上传百分比（0–100）。理赔影像动辄数十 MB，没有进度条时页面在哈希+上传期间
   *     完全无反馈，用户会重复点"上传"——重复登记由 contentHash 去重兜底，但交互上仍是缺陷。
   */
  upload(
    file: File,
    opts?: { bucket?: string; onProgress?: (percent: number) => void },
  ): Promise<ApiResponse<FileObjectResp>> {
    const formData = new FormData();
    formData.append('file', file);
    if (opts?.bucket) formData.append('bucket', opts.bucket);
    return fileClient.post<FormData, ApiResponse<FileObjectResp>>('/files', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      // e.total 在部分浏览器首个事件里为 undefined ⇒ 只在已知总量时给百分比，否则报 0 而非 NaN
      onUploadProgress: opts?.onProgress
        ? (e) => opts.onProgress?.(e.total ? Math.round((e.loaded / e.total) * 100) : 0)
        : undefined,
    });
  },

  /**
   * 下载地址（fileRef → bone-file GET /files/{objectName}）。
   *
   * 与 upload 共用同一前缀（VITE_API_BASE_URL + /api/v1/file）。页面里裸写
   * /api/v1/file/files/... 会绕过 VITE_API_BASE_URL，在网关前缀变更、多环境或子应用独立部署时
   * 必然失配（上传走客户端、下载走硬编码，两边不同源）。所有文件下载地址都应经此方法生成。
   */
  downloadUrl(objectName: string): string {
    return `${import.meta.env.VITE_API_BASE_URL || ''}/api/v1/file/files/${encodeURIComponent(objectName)}`;
  },
};
