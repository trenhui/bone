import { useEffect, useState, type ReactElement } from 'react';
import { Tag, Typography } from 'antd';
import { claimApi, type ClaimWithItemsProjection } from '../services/claimApi';
import { claimStatusMeta } from '../services/claimStatus';

/**
 * 影像作业台顶部的案件信息条（对齐 TPA claimImageDetail 的案件信息栏）。
 *
 * <p>审核员在影像与清单间来回切换时，需要一眼确认「我正在看谁的、哪个案子的影像」。
 * 字段只展示服务端已返回的投影值，缺失一律渲染「—」，不推测、不补占位假数据。
 *
 * <p><b>为什么单独取数而不是从 Case360Page 下传</b>：内嵌 Tab 的统一契约只有 claimId
 * （见 CaseSectionProps），给所有 Tab 加 head 参数会牵动六个作业页与注册表。这里用一次
 * 轻量 GET 换取消除这层耦合；取数失败静默降级为「案件 ID + 案件信息加载失败」，
 * 绝不阻断影像查阅——影像链路与案件头链路互相独立。
 */
export interface EvidenceCaseStripProps {
  claimId: string;
}

export function EvidenceCaseStrip({ claimId }: EvidenceCaseStripProps): ReactElement {
  const [head, setHead] = useState<ClaimWithItemsProjection | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    setHead(null);
    claimApi
      .detail(claimId)
      .then((resp) => {
        if (alive) setHead(resp?.data?.[0] ?? null);
      })
      .catch(() => {
        // 案件头失败不弹全局错误：影像作业本身可用，弹窗会遮挡缩略图且误导为「影像打不开」。
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [claimId]);

  const status = head ? claimStatusMeta(head.status) : null;
  const field = (label: string, value?: string | number | null) => (
    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 4, whiteSpace: 'nowrap' }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {label}
      </Typography.Text>
      <Typography.Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
        {value === undefined || value === null || value === '' ? '—' : value}
      </Typography.Text>
    </span>
  );

  return (
    <div
      data-testid="evidence-case-strip"
      aria-label="当前案件信息"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        flexWrap: 'wrap',
        padding: '8px 12px',
        marginBottom: 12,
        border: '1px solid #e6f4ff',
        borderRadius: 6,
        background: '#f6faff',
      }}
    >
      {field('案件 ID', claimId)}
      {field('赔案号', head?.claimNo)}
      {field('保单号', head?.policyNo)}
      {field('报案号', head?.reportNo)}
      {field('来源渠道', head?.sourceChannel)}
      {status ? <Tag color={status.color} style={{ margin: 0 }}>{status.label}</Tag> : null}
      {failed ? (
        <Typography.Text type="warning" style={{ fontSize: 12 }}>
          案件信息加载失败（影像查阅不受影响）
        </Typography.Text>
      ) : null}
    </div>
  );
}
