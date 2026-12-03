import type { ReactElement } from 'react';
import { Tag, Typography } from 'antd';
import { FileTextOutlined } from '@ant-design/icons';
import type { EvidenceResp } from '../services/claimApi';
import { docTypeLabel } from '../services/docTypes';
import { EvidenceImage, isPreviewableImage } from './EvidenceImage';

/**
 * 影像缩略图卡片（对齐 TPA 影像详情页的左栏缩略图列表）。
 *
 * <p>设计要点:
 * <ol>
 *   <li>序号给出「第几张 / 共几张」的作业定位，审核员按序号沟通不会指代错；</li>
 *   <li>清晰度角标用绿/红/橙区分 CLEAR / UNCLEAR / INCOMPLETE，与清单表格同口径，
 *       不清晰材料是锁定证据集的硬阻断项，必须在缩略图这一层就可见；</li>
 *   <li>预览复用 {@link EvidenceImage} 的带 JWT blob 加载——缩略图同样不能裸 &lt;img src&gt;；</li>
 *   <li>PDF 等非图片材料显示文档占位而不是空框，避免「看起来没加载出来」的误判。</li>
 * </ol>
 */
export interface EvidenceThumbnailProps {
  row: EvidenceResp;
  index: number;
  selected: boolean;
  onSelect: (id: string) => void;
  /** 清晰度三态的展示口径，与 EvidenceUploadPage 的 CLEAR_TYPE 表彻底同源。 */
  clearTypeMeta: (v?: string) => { color: string; label: string };
}

export function EvidenceThumbnail({
  row,
  index,
  selected,
  onSelect,
  clearTypeMeta,
}: EvidenceThumbnailProps): ReactElement {
  const clear = clearTypeMeta(row.clearType);
  const previewable = isPreviewableImage(row.fileRef);
  return (
    <button
      type="button"
      data-testid={`evidence-thumb-${row.id}`}
      aria-label={`第 ${index + 1} 张影像，${docTypeLabel(row.docType)}，${clear.label}`}
      aria-pressed={selected}
      onClick={() => onSelect(row.id)}
      style={{
        display: 'block',
        width: '100%',
        textAlign: 'left',
        border: selected ? '2px solid #1677ff' : '1px solid #f0f0f0',
        borderRadius: 6,
        background: selected ? '#e6f4ff' : '#fff',
        padding: 6,
        cursor: 'pointer',
        marginBottom: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12, minWidth: 14 }}>
          {index + 1}
        </Typography.Text>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            height: 72,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            background: '#fafafa',
            borderRadius: 4,
          }}
        >
          {previewable ? (
            <EvidenceImage
              fileRef={row.fileRef}
              alt={`第 ${index + 1} 张影像`}
              testId={`evidence-thumb-image-${row.id}`}
              style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }}
            />
          ) : (
            <FileTextOutlined style={{ fontSize: 28, color: '#bfbfbf' }} />
          )}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
        <Tag color="blue" style={{ margin: 0, fontSize: 11 }}>
          {docTypeLabel(row.docType)}
        </Tag>
        <Tag color={clear.color} style={{ margin: 0, fontSize: 11 }}>
          {clear.label}
        </Tag>
        {row.locked ? (
          <Tag color="red" style={{ margin: 0, fontSize: 11 }}>
            已锁定
          </Tag>
        ) : null}
      </div>
    </button>
  );
}
