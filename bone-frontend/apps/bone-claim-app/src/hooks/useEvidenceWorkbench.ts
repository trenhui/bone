import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { message } from 'antd';
import { resolveErrorCode, resolveErrorMessage } from '@bone/shared-utils';
import { evidenceApi } from '../services/evidence';
import type {
  BatchEvidenceReq,
  BatchOcrReq,
  BindInvoiceReq,
  EvidenceBatchSummary,
  EvidenceOcrBatchResult,
  EvidenceResp,
  SaveEvidenceDiffReq,
} from '../services/types';

type BusyKey = 'diff' | 'bind' | 'delete' | 'push' | 'ocr';

/** 作业台 composable 的公开契约；两个薄壳只依赖这一个对象。 */
export interface EvidenceWorkbenchController {
  rows: EvidenceResp[];
  loading: boolean;
  /** 至少有一次成功应答；区分「还没问过后端」与「问过，确实为空」。 */
  loaded: boolean;
  loadError: string | null;
  load: () => Promise<void>;
  selectedIds: string[];
  setSelectedIds: Dispatch<SetStateAction<string[]>>;
  busy: Record<BusyKey, boolean>;
  saveDiff: (evidenceId: string, req: SaveEvidenceDiffReq) => Promise<EvidenceResp | null>;
  bindInvoice: (evidenceId: string, req: BindInvoiceReq) => Promise<EvidenceResp | null>;
  batchDelete: (req: BatchEvidenceReq) => Promise<EvidenceBatchSummary | null>;
  batchPush: (req: BatchEvidenceReq) => Promise<EvidenceBatchSummary | null>;
  batchOcr: (req: BatchOcrReq) => Promise<EvidenceOcrBatchResult | null>;
}

const INITIAL_BUSY: Record<BusyKey, boolean> = {
  diff: false,
  bind: false,
  delete: false,
  push: false,
  ocr: false,
};

/**
 * 影像专家作业台 composable（React hooks）。
 *
 * <p>两个薄壳（材料上传页 / 影像抽屉）共用同一份服务端清单、勾选集与写操作，
 * 不复制 legacy 的 1900 行 SFC。所有写操作都走后端契约：服务端取操作人、校验版本与批次前置，
 * 前端只负责收集参数、逐项确认与呈现真实结果。
 */
export function useEvidenceWorkbench(
  claimId?: string | null,
  enabled = true,
): EvidenceWorkbenchController {
  const [rows, setRows] = useState<EvidenceResp[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState<Record<BusyKey, boolean>>(INITIAL_BUSY);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!enabled || !claimId) {
      if (mounted.current) {
        setRows([]);
        setLoaded(false);
        setLoadError(null);
      }
      return;
    }
    setLoading(true);
    setLoaded(false);
    setLoadError(null);
    try {
      const resp = await evidenceApi.list(claimId);
      if (mounted.current) {
        setRows(resp?.data ?? []);
        setLoaded(true);
        setSelectedIds((prev) => prev.filter((id) => (resp?.data ?? []).some((r) => r.id === id)));
      }
    } catch (err) {
      if (mounted.current) setLoadError(resolveErrorMessage(err, '材料列表加载失败'));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [claimId, enabled]);

  useEffect(() => {
    void load();
  }, [load]);

  const runOperation = useCallback(
    async <T,>(
      key: BusyKey,
      action: () => Promise<{ data: T }>,
      successMessage: (data: T) => string,
    ): Promise<T | null> => {
      if (!claimId) {
        message.warning('请先选择案件');
        return null;
      }
      setBusy((prev) => ({ ...prev, [key]: true }));
      try {
        const resp = await action();
        message.success({ content: successMessage(resp.data), key: `evidence-${key}` });
        await load();
        return resp.data;
      } catch (err) {
        if (resolveErrorCode(err) === 'SC_CLAIM_EVIDENCE_VERSION_CONFLICT') {
          // 版本冲突必须刷新：让用户看到他人已保存的版本，而不是拿旧版本反复提交。
          await load();
        }
        message.error({
          content: resolveErrorMessage(err, '影像作业台操作失败'),
          key: `evidence-${key}`,
        });
        return null;
      } finally {
        if (mounted.current) setBusy((prev) => ({ ...prev, [key]: false }));
      }
    },
    [claimId, load],
  );

  const saveDiff = useCallback(
    (evidenceId: string, req: SaveEvidenceDiffReq) =>
      runOperation(
        'diff',
        () => evidenceApi.saveDiff(claimId as string, evidenceId, req),
        () => '增量字段已保存',
      ),
    [claimId, runOperation],
  );

  const bindInvoice = useCallback(
    (evidenceId: string, req: BindInvoiceReq) =>
      runOperation(
        'bind',
        () => evidenceApi.bindInvoice(claimId as string, evidenceId, req),
        () => '发票关联已保存',
      ),
    [claimId, runOperation],
  );

  const batchDelete = useCallback(
    (req: BatchEvidenceReq) =>
      runOperation(
        'delete',
        () => evidenceApi.batchDelete(claimId as string, req),
        (data: EvidenceBatchSummary) =>
          `已删除 ${data.count} 份材料（批次 ${data.batchId}）`,
      ),
    [claimId, runOperation],
  );

  const batchPush = useCallback(
    (req: BatchEvidenceReq) =>
      runOperation(
        'push',
        () => evidenceApi.batchPush(claimId as string, req),
        (data: EvidenceBatchSummary) =>
          `已登记 ${data.count} 份材料推送（批次 ${data.batchId}，由中继投递）`,
      ),
    [claimId, runOperation],
  );

  const batchOcr = useCallback(
    (req: BatchOcrReq) =>
      runOperation(
        'ocr',
        () => evidenceApi.batchOcr(claimId as string, req),
        (data: EvidenceOcrBatchResult) =>
          `OCR 完成 ${data.succeeded}/${data.total}；失败项逐条回执`,
      ),
    [claimId, runOperation],
  );

  return {
    rows,
    loading,
    loaded,
    loadError,
    load,
    selectedIds,
    setSelectedIds,
    busy,
    saveDiff,
    bindInvoice,
    batchDelete,
    batchPush,
    batchOcr,
  };
}
