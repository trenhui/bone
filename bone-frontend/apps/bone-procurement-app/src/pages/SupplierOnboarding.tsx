import { PageScaffold } from '@bone/ui';
import React, { useState } from 'react';
import { Alert, Button, Card, Input, Space, Tag, message } from 'antd';
import { supplierRiskApi } from '../services/supplierRiskApi';

/**
 * 供应商准入工作台：证照 OCR 人工复核与准入终决入口。
 * 身份只由后端登录态裁决，请求体不含 tenantId/operator/reviewer（fail-closed）。
 */
interface SupplierOnboardingProps {
  /** 证照是否已过期：过期证书不得进入人工复核终决链路。 */
  certExpired?: boolean;
}

const SupplierOnboarding: React.FC<SupplierOnboardingProps> = ({ certExpired = true }) => {
  /** 复核对象由用户录入：不预置示例资质号，避免点一下就对着不存在的资质发复核请求。 */
  const [qualificationId, setQualificationId] = useState('');

  const onReview = async () => {
    const id = qualificationId.trim();
    if (!id) return;
    const r = await supplierRiskApi.reviewOcr({
      qualificationId: id,
      accurate: true,
      reason: '人工复核无误',
    });
    if (!r.success) message.error(r.degradedReason ?? '无法确认');
    else message.success('复核已记录');
  };

  return (

    <PageScaffold
      title="供应商准入"
      subtitle="证照 OCR 人工复核与准入终决；过期证照不进入终决链路。"
    >
      <div>
        <Space direction="vertical" style={{ width: '100%' }}>
          <Card title="证照 OCR 复核">
            {certExpired ? (
              <Alert
                type="warning"
                message="证照已过期"
                description="过期证照不进入人工复核终决，需供应商更新后重新提交"
              />
            ) : (
              <Tag color="green">证照有效</Tag>
            )}
            <Space style={{ marginTop: 12 }} wrap>
              <Input
                placeholder="资质编号"
                style={{ width: 220 }}
                value={qualificationId}
                onChange={(e) => setQualificationId(e.target.value)}
                allowClear
              />
              <Button
                type="primary"
                onClick={onReview}
                disabled={certExpired || !qualificationId.trim()}
              >
              复核通过
              </Button>
            </Space>
          </Card>
        </Space>
      </div>
    </PageScaffold>
  
  );
};

export default SupplierOnboarding;
