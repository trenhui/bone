import { useState, type ReactElement } from 'react';
import { Button, Modal, Select, Space, Typography } from 'antd';
import { DeleteOutlined, FileSearchOutlined, SendOutlined } from '@ant-design/icons';
import type { EvidenceResp } from '../services/types';
import {
  EVIDENCE_REASONS,
  REASON_OPTIONS,
  type EvidenceReasonCode,
} from '../services/evidenceWorkbench';

type BatchAction = 'delete' | 'push' | 'ocr';

const ACTION_CONFIG: Record<
  BatchAction,
  {
    label: string;
    okText: string;
    reasons: EvidenceReasonCode[];
    defaultReason: EvidenceReasonCode;
  }
> = {
  delete: {
    label: '批量删除',
    okText: '确认删除',
    reasons: [EVIDENCE_REASONS.DELETE_MISREGISTERED, EVIDENCE_REASONS.DELETE_REPLACED],
    defaultReason: EVIDENCE_REASONS.DELETE_MISREGISTERED,
  },
  push: {
    label: '批量推送',
    okText: '确认推送',
    reasons: [EVIDENCE_REASONS.PUSH_REVIEW],
    defaultReason: EVIDENCE_REASONS.PUSH_REVIEW,
  },
  ocr: {
    label: '批量 OCR',
    okText: '开始解析',
    reasons: [EVIDENCE_REASONS.OCR_RETRY],
    defaultReason: EVIDENCE_REASONS.OCR_RETRY,
  },
};

export interface EvidenceBatchActionsProps {
  rows: EvidenceResp[];
  selectedIds: string[];
  busy: { delete: boolean; push: boolean; ocr: boolean };
  onDelete: (reasonCode: string) => Promise<unknown>;
  onPush: (reasonCode: string) => Promise<unknown>;
  onOcr: (reasonCode: string) => Promise<unknown>;
}

/**
 * 批量操作薄壳：勾选 → 逐项确认 → 受控原因码 → 调用 composable。
 *
 * 不在组件里拼业务结果：删除/推送/OCR 的前置校验与事务语义全在后端，组件只呈现真实回执。
 */
export function EvidenceBatchActions({
  rows,
  selectedIds,
  busy,
  onDelete,
  onPush,
  onOcr,
}: EvidenceBatchActionsProps): ReactElement {
  const [action, setAction] = useState<BatchAction | null>(null);
  const [reasonCode, setReasonCode] = useState<EvidenceReasonCode>(
    EVIDENCE_REASONS.DELETE_MISREGISTERED,
  );

  const selectedRows = rows.filter((row) => selectedIds.includes(row.id));
  const hasLocked = selectedRows.some((row) => Boolean(row.locked));
  const hasUnclear = selectedRows.some((row) => row.clearType !== 'CLEAR');

  const open = (next: BatchAction) => {
    setAction(next);
    setReasonCode(ACTION_CONFIG[next].defaultReason);
  };

  const submit = async () => {
    if (!action) return;
    const handler =
      action === 'delete' ? onDelete : action === 'push' ? onPush : onOcr;
    const result = await handler(reasonCode);
    if (result) setAction(null);
  };

  const config = action ? ACTION_CONFIG[action] : null;

  return (
    <>
      <Space wrap align="center">
        <Button
          size="small"
          danger
          icon={<DeleteOutlined />}
          data-testid="evidence-batch-delete"
          disabled={selectedRows.length === 0 || hasLocked || busy.delete}
          title={hasLocked ? '已锁定材料禁止删除' : undefined}
          onClick={() => open('delete')}
        >
          批量删除
        </Button>
        <Button
          size="small"
          icon={<SendOutlined />}
          data-testid="evidence-batch-push"
          disabled={selectedRows.length === 0 || hasLocked || hasUnclear || busy.push}
          title={hasLocked ? '仅未锁定材料可推送' : hasUnclear ? '存在不清晰/不完整影像' : undefined}
          onClick={() => open('push')}
        >
          批量推送
        </Button>
        <Button
          size="small"
          icon={<FileSearchOutlined />}
          data-testid="evidence-batch-ocr"
          disabled={selectedRows.length === 0 || hasLocked || busy.ocr}
          title={hasLocked ? '已锁定材料禁止重跑 OCR' : undefined}
          onClick={() => open('ocr')}
        >
          批量 OCR
        </Button>
        <Typography.Text type="secondary">已选 {selectedRows.length} 份</Typography.Text>
      </Space>
      <Modal
        title={`${config?.label ?? ''} · 逐项确认`}
        open={action !== null}
        okText={config?.okText ?? '确认'}
        cancelText="取消"
        confirmLoading={action ? busy[action] : false}
        onCancel={() => setAction(null)}
        onOk={() => void submit()}
      >
        <Space direction="vertical" style={{ width: '100%' }}>
          <Typography.Text type="warning">
            本次只处理以下 {selectedRows.length} 份材料；服务端会整批校验，拒绝时不产生半批写入。
          </Typography.Text>
          <div
            data-testid="evidence-batch-items"
            style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid #f0f0f0', borderRadius: 6 }}
          >
            {selectedRows.map((row) => (
              <div
                key={row.id}
                data-testid={`evidence-batch-item-${row.id}`}
                style={{ padding: '6px 10px', borderBottom: '1px solid #f5f5f5' }}
              >
                <Typography.Text ellipsis style={{ maxWidth: 460 }}>
                  {row.fileRef ?? row.id}
                </Typography.Text>
              </div>
            ))}
          </div>
          <Select
            aria-label="操作原因码"
            data-testid="evidence-batch-reason"
            value={reasonCode}
            onChange={setReasonCode}
            options={(config?.reasons ?? []).map((code) =>
              REASON_OPTIONS.find((option) => option.value === code)!,
            )}
            style={{ width: '100%' }}
          />
        </Space>
      </Modal>
    </>
  );
}
