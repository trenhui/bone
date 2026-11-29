import { useState, type ReactElement } from 'react';
import { Button, Drawer, Empty, Modal, Space, Tag, Typography, message } from 'antd';
import { DownloadOutlined, FileSearchOutlined } from '@ant-design/icons';
import { resolveErrorMessage } from '@bone/shared-utils';
import { useEvidenceWorkbench } from '../hooks/useEvidenceWorkbench';
import type { EvidenceResp } from '../services/types';
import { EvidenceBatchActions } from './EvidenceBatchActions';
import { EvidenceImage, downloadEvidenceFile, isPreviewableImage } from './EvidenceImage';
import { docTypeLabel } from '../services/docTypes';

export interface EvidenceGalleryProps {
  claimId: string | null;
  open: boolean;
  onClose: () => void;
}

/** 工作台内嵌的影像件抽屉：服务端清单为准，缩略图点击放大，不做前端假数据。 */
export function EvidenceGallery({ claimId, open, onClose }: EvidenceGalleryProps): ReactElement {
  const {
    rows,
    loading,
    loadError,
    selectedIds,
    setSelectedIds,
    busy,
    batchDelete,
    batchPush,
    batchOcr,
  } = useEvidenceWorkbench(claimId, open);
  const [selected, setSelected] = useState<EvidenceResp | null>(null);

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        width={760}
        title={<span>影像件 · {claimId}</span>}
        destroyOnHidden
        data-testid="evidence-gallery"
      >
        <Typography.Text type="secondary">
          共 {rows.length} 份材料（来源：服务端证据清单）。缩略图点击放大，PDF 等材料可下载查看。
        </Typography.Text>
        {loadError ? (
          <Typography.Text type="danger" style={{ display: 'block', marginTop: 8 }}>
            {loadError}
          </Typography.Text>
        ) : null}
        <div style={{ marginTop: 12 }}>
          <EvidenceBatchActions
            rows={rows}
            selectedIds={selectedIds}
            busy={{ delete: busy.delete, push: busy.push, ocr: busy.ocr }}
            onDelete={(reasonCode) => batchDelete({ evidenceIds: selectedIds, reasonCode })}
            onPush={(reasonCode) => batchPush({ evidenceIds: selectedIds, reasonCode })}
            onOcr={(reasonCode) =>
              batchOcr({ items: selectedIds.map((evidenceId) => ({ evidenceId })), reasonCode })
            }
          />
        </div>
        <div style={{ marginTop: 16 }}>
          {rows.length === 0 && !loading ? (
            <Empty description="该案件暂无已登记影像件" />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: 12 }}>
              {rows.map((row) => (
                <div
                  key={row.id}
                  role="button"
                  tabIndex={0}
                  data-testid={`evidence-gallery-item-${row.id}`}
                  onClick={() => setSelected(row)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelected(row);
                  }}
                  style={{ border: '1px solid #f0f0f0', borderRadius: 6, padding: 8, cursor: 'pointer', background: '#fff' }}
                >
                  <div style={{ height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fafafa', overflow: 'hidden' }}>
                    {isPreviewableImage(row.fileRef) ? (
                      <EvidenceImage fileRef={row.fileRef} style={{ maxHeight: '100%', maxWidth: '100%' }} />
                    ) : (
                      <FileSearchOutlined style={{ fontSize: 32, color: '#bfbfbf' }} />
                    )}
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <input
                      type="checkbox"
                      aria-label={`选择影像 ${row.fileRef ?? row.id}`}
                      data-testid={`evidence-gallery-select-${row.id}`}
                      checked={selectedIds.includes(row.id)}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) => {
                        setSelectedIds((prev) =>
                          event.target.checked
                            ? [...prev, row.id]
                            : prev.filter((id) => id !== row.id),
                        );
                      }}
                    />
                    <Tag color="blue" style={{ marginLeft: 6 }}>{docTypeLabel(row.docType)}</Tag>
                    <Typography.Text type="secondary" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                      {row.fileRef ?? row.id}
                    </Typography.Text>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Drawer>
      <Modal
        open={Boolean(selected)}
        onCancel={() => setSelected(null)}
        footer={null}
        width={820}
        title={selected ? `${docTypeLabel(selected.docType)} · ${selected.fileRef}` : '影像预览'}
      >
        {selected && (
          <Space direction="vertical" style={{ width: '100%' }}>
            <div style={{ minHeight: 260, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fafafa' }}>
              <EvidenceImage
                fileRef={selected.fileRef}
                style={{ maxWidth: '100%', maxHeight: '65vh' }}
                testId="evidence-gallery-preview"
              />
            </div>
            {selected.fileRef && (
              <Button
                icon={<DownloadOutlined />}
                onClick={() => void downloadEvidenceFile(selected.fileRef as string).catch((err) => message.error(resolveErrorMessage(err, '下载失败')))}
              >
                下载原件
              </Button>
            )}
          </Space>
        )}
      </Modal>
    </>
  );
}
