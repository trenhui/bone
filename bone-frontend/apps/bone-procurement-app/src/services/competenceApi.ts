import { createApiClient } from '@bone/shared-services';
import type { ApiEnvelope } from '../types/purchase';

export const COMPETENCE_BASE = '/api/v1/procurement';

const apiClient = createApiClient('');

export interface PermissionExamDTO {
  // 后端 PermissionExam extends AbstractEntity<Long>，Long 经骨核全局序列化为 JSON string；
  // 响应 DTO 必须声明 string，否则雪花 ID 超 2^53 会被静默截断（前端 ID 类型门禁 R1）。
  id?: string;
  tenantId?: string;
  examNo: string;
  roleKey: string;
  categoryId?: string | null;
  title: string;
  questionsJson: string;
  passScore: number;
  status: string;
}

export interface ExamAttemptDTO {
  attemptNo: string;
  examNo: string;
  userId: number;
  answersJson: string;
  score: number;
  passed: boolean;
  attemptedAt?: string;
}

export interface SupplierCategoryCertDTO {
  supplierId: string;
  categoryId: string;
  certNo?: string | null;
  issuedAt?: string | null;
  expiresAt?: string | null;
  status: string;
}

/** 角色权限考试 + 供应商跨品类供货认证。 */
export const competenceApi = {
  createExam: (payload: {
    tenantId: number;
    examNo: string;
    roleKey: string;
    categoryId?: string;
    title: string;
    questionsJson: string;
    passScore: number;
  }): Promise<ApiEnvelope<number>> => apiClient.post(`${COMPETENCE_BASE}/permission-exams`, payload),

  publishExam: (examNo: string, tenantId: number): Promise<ApiEnvelope<PermissionExamDTO>> =>
    apiClient.post(
      `${COMPETENCE_BASE}/permission-exams/${encodeURIComponent(examNo)}/publish`,
      { tenantId },
    ),

  listPublishedExams: (
    tenantId: number,
    roleKey: string,
    categoryId?: string,
  ): Promise<ApiEnvelope<PermissionExamDTO[]>> =>
    apiClient.get(`${COMPETENCE_BASE}/permission-exams/published`, {
      params: { tenantId, roleKey, categoryId },
    }),

  submitAttempt: (payload: {
    tenantId: number;
    attemptNo: string;
    examNo: string;
    userId: number;
    answersJson: string;
  }): Promise<ApiEnvelope<ExamAttemptDTO>> =>
    apiClient.post(`${COMPETENCE_BASE}/exam-attempts`, payload),

  isQualified: (
    tenantId: number,
    userId: number,
    roleKey: string,
    categoryId?: string,
  ): Promise<ApiEnvelope<boolean>> =>
    apiClient.get(`${COMPETENCE_BASE}/competence/qualified`, {
      params: { tenantId, userId, roleKey, categoryId },
    }),

  issueCert: (payload: {
    tenantId: number;
    supplierId: string;
    categoryId: string;
    certNo?: string;
    issuedAt?: string;
    expiresAt?: string;
  }): Promise<ApiEnvelope<number>> =>
    apiClient.post(`${COMPETENCE_BASE}/supplier-category-certs`, payload),

  renewCert: (payload: {
    tenantId: number;
    supplierId: string;
    categoryId: string;
    expiresAt: string;
  }): Promise<ApiEnvelope<SupplierCategoryCertDTO>> =>
    apiClient.post(`${COMPETENCE_BASE}/supplier-category-certs/renew`, payload),

  listCerts: (
    tenantId: number,
    supplierId: string,
  ): Promise<ApiEnvelope<SupplierCategoryCertDTO[]>> =>
    apiClient.get(`${COMPETENCE_BASE}/supplier-category-certs`, {
      params: { tenantId, supplierId },
    }),

  checkCert: (
    tenantId: number,
    supplierId: string,
    categoryId: string,
  ): Promise<ApiEnvelope<boolean>> =>
    apiClient.get(`${COMPETENCE_BASE}/supplier-category-certs/check`, {
      params: { tenantId, supplierId, categoryId },
    }),
};
