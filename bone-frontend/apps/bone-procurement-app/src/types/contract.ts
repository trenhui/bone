/** 合同履行与 P2P 收付前端类型（白名单投影）。 */

export interface ContractPriceItemDTO {
  id?: string;
  itemId?: string;
  itemName?: string;
  unit?: string;
  unitPrice?: string;
  taxRate?: string;
  currency?: string;
  validFrom?: string;
  validTo?: string;
  minQty?: string;
}

export interface ContractDTO {
  id?: string;
  contractNo?: string;
  contractType?: string;
  vendorPartyId?: string;
  legalEntityId?: string;
  orgId?: string;
  currency?: string;
  totalAmount?: string;
  consumedAmount?: string;
  validFrom?: string;
  validTo?: string;
  sourceNo?: string;
  status?: string;
  version?: number;
}

export interface CreateContractPayload {
  tenantId: number;
  orgId: number;
  vendorPartyId: string;
  legalEntityId: number;
  contractType: 'FRAMEWORK' | 'SINGLE_PROJECT';
  currency: string;
  totalAmount: string;
  validFrom?: string;
  validTo?: string;
  sourceNo?: string;
  priceItems: Array<{
    itemId: string;
    itemName?: string;
    unit?: string;
    unitPrice: string;
    taxRate: string;
    validFrom?: string;
    validTo?: string;
    minQty?: string;
  }>;
}

export interface PaymentRequestDTO {
  id?: string;
  requestNo?: string;
  invoiceNo?: string;
  poNo?: string;
  amount?: string;
  currency?: string;
  status?: string;
  requestedAt?: string;
  paidAt?: string;
}

export interface ConfirmReceiptPayload {
  tenantId: number;
  receiptNo: string;
  poNo: string;
  receivedBy: string;
  receiptDate?: string;
  lines: Array<{ poLineNo: number; itemId: string; qty: string }>;
}

export interface CreateReturnPayload {
  tenantId: number;
  returnNo: string;
  poNo: string;
  receiptNo: string;
  poLineNo: number;
  itemId: string;
  qty: string;
  reason?: string;
  returnedBy: string;
}
