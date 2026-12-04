import { createApiClient } from '@bone/shared-services';
import { normalizeTotal } from '@bone/shared-utils';
import type {
  ContractDTO,
  ContractPriceItemDTO,
  CreateContractPayload,
} from '../types/contract';
import type { NormalizedPage } from '../types/purchase';

export const CONTRACTS_BASE = '/api/v1/procurement/contracts';

const apiClient = createApiClient('');

interface Envelope<T> {
  success?: boolean;
  code?: number;
  message?: string;
  data?: T;
}

export const contractApi = {
  create: (cmd: CreateContractPayload): Promise<Envelope<ContractDTO>> =>
    apiClient.post(CONTRACTS_BASE, cmd),

  list: async (
    tenantId: number,
    page = 1,
    size = 20,
    status?: string,
  ): Promise<Envelope<NormalizedPage<ContractDTO>>> => {
    const resp = (await apiClient.get(CONTRACTS_BASE, {
      params: { tenantId, page, size, status },
    })) as unknown as Envelope<{
      records?: ContractDTO[];
      total?: string | number;
      page?: number;
      size?: number;
    } | null>;
    const data = resp.data ?? {};
    return {
      ...resp,
      data: {
        records: Array.isArray(data.records) ? data.records : [],
        total: normalizeTotal(data.total),
        page: data.page ?? 1,
        size: data.size ?? 20,
      },
    };
  },

  priceItems: (no: string, tenantId: number): Promise<Envelope<ContractPriceItemDTO[]>> =>
    apiClient.get(`${CONTRACTS_BASE}/${encodeURIComponent(no)}/price-items`, {
      params: { tenantId },
    }),

  activate: (no: string, tenantId: number): Promise<Envelope<ContractDTO>> =>
    apiClient.post(`${CONTRACTS_BASE}/${encodeURIComponent(no)}/activate`, null, {
      params: { tenantId },
    }),

  close: (no: string, tenantId: number): Promise<Envelope<ContractDTO>> =>
    apiClient.post(`${CONTRACTS_BASE}/${encodeURIComponent(no)}/close`, null, {
      params: { tenantId },
    }),
};
