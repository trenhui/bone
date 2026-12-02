/**
 * 干系人扩展信息补录弹窗（关系三视角 / 受益份额 / 对公主体）。
 *
 * 只补登记，不改实名/角色/账户——实名是签收链路的业务事实，允许覆盖等于允许把 A 的份额挂到 B 身上。
 * 份额在这里只是合同权利记录，界面明确标注「不参与分账」，避免审核员误以为系统已按份额拆好出金金额。
 */

import { useEffect, useState, type ReactElement } from 'react';
import { Alert, Form, Input, InputNumber, Modal, Select, Space, Typography } from 'antd';
import { claimApi } from '../services/claimApi';
import { PERMISSIONS } from '../constants/permissions';
import { AuthButton } from '@bone/ui';
import type { ClaimStakeholder, StakeholderProfileReq } from '../services/types';

interface Props {
  claimId: string;
  row: ClaimStakeholder;
  /**
   * 触发按钮上的人名标识（由父层按同案重名加证件尾号后传入）。
   *
   * <p>真实案件里存在两个同名「受益人二」，若所有按钮都只写「补录」，
   * 审核员无法判断点开的是谁——这不是文案偏好，是把错份额挂到错人身上的操作风险。
   */
  buttonLabel?: string;
  /** 成功后用服务端返回清单替换本地缓存：不复用旧行，避免乐观锁版本滞后。 */
  onUpdated: (rows: ClaimStakeholder[]) => void;
}

const RELATION_OPTIONS = [
  { value: '', label: '未登记' },
  { value: 'spouse', label: '配偶' },
  { value: 'parent', label: '父母' },
  { value: 'child', label: '子女' },
  { value: 'sibling', label: '兄弟姐妹' },
  { value: 'self', label: '本人' },
  { value: 'other', label: '其他' },
];

function initialValues(row: ClaimStakeholder): StakeholderProfileReq {
  return {
    relationToInsured: row.relationToInsured || undefined,
    relationToApplicant: row.relationToApplicant || undefined,
    relationToBeneficiary: row.relationToBeneficiary || undefined,
    benefitPercentage: row.benefitPercentage ? Number.parseFloat(row.benefitPercentage) : null,
    relatedBenefitId: row.relatedBenefitId ?? null,
    businessType: row.businessType || undefined,
    businessName: row.businessName || undefined,
    businessLicenseNo: undefined, // 信用代码不随响应下发，避免非必要暴露；未改则留空由后端保留原值
    businessLegalPerson: row.businessLegalPerson || undefined,
  };
}

export function StakeholderProfileModal({ claimId, row, buttonLabel, onUpdated }: Props): ReactElement {
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [form] = Form.useForm<StakeholderProfileReq>();

  useEffect(() => {
    if (open) {
      form.setFieldsValue(initialValues(row));
      setError('');
    }
  }, [open, row, form]);

  const submit = async (): Promise<void> => {
    setSubmitting(true);
    setError('');
    try {
      const values = await form.validateFields();
      const res = await claimApi.stakeholderApi.updateProfile(
        claimId,
        row.stakeholderId,
        row.version,
        values,
      );
      if (res.code !== 200 || !Array.isArray(res.data)) {
        setError(res.message || '补录失败，请稍后重试');
        return;
      }
      onUpdated(res.data);
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : '补录失败，请刷新后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <AuthButton
        code={PERMISSIONS.CLAIMS_WRITE}
        type="link"
        size="small"
        onClick={() => setOpen(true)}
        data-testid="stakeholder-profile-edit"
        aria-label={`补录 ${buttonLabel || row.name || '干系人'} 的扩展信息`}
      >
        补录 {buttonLabel || row.name || '干系人'}
      </AuthButton>
      <Modal
        open={open}
        title={`补录干系人信息 · ${row.name || '—'}`}
        okText="保存"
        cancelText="取消"
        confirmLoading={submitting}
        onCancel={() => setOpen(false)}
        onOk={submit}
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="只补登记，不改实名/角色/账户"
          description="受益份额仅记录合同权利，不参与分账或出金；金额仍由理算与核赔决定。"
        />
        {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} /> : null}
        <Form form={form} layout="vertical">
          <Form.Item label="与出险人关系" name="relationToInsured">
            <Select options={RELATION_OPTIONS} allowClear />
          </Form.Item>
          <Form.Item label="与主被保人/申请人关系" name="relationToApplicant">
            <Select options={RELATION_OPTIONS} allowClear />
          </Form.Item>
          <Form.Item label="与受益人关系" name="relationToBeneficiary">
            <Select options={RELATION_OPTIONS} allowClear />
          </Form.Item>
          <Form.Item
            label="受益份额（%）"
            name="benefitPercentage"
            rules={[
              () => ({
                validator: (_, value) =>
                  value == null || (value >= 0 && value <= 100)
                    ? Promise.resolve()
                    : Promise.reject(new Error('份额须在 0..100 之间')),
              }),
            ]}
            extra="留空=未登记（与 0% 不同）；所有受益人合计不得超过 100%。"
          >
            <InputNumber min={0} max={100} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="关联受益行ID（同案）" name="relatedBenefitId">
            <Input placeholder="留空=不关联" />
          </Form.Item>
          <Form.Item label="主体类型" name="businessType">
            <Select
              options={[
                { value: '', label: '未登记' },
                { value: 'person', label: '个人' },
                { value: 'company', label: '公司' },
              ]}
              allowClear
            />
          </Form.Item>
          <Form.Item label="企业名称" name="businessName">
            <Input placeholder="对公必填" />
          </Form.Item>
          <Form.Item label="统一社会信用代码" name="businessLicenseNo">
            <Input placeholder="对公必填；留空表示不修改原登记值" />
          </Form.Item>
          <Form.Item label="法定代表人" name="businessLegalPerson">
            <Input placeholder="对公可空（公开工商登记信息）" />
          </Form.Item>
        </Form>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          <Space direction="vertical" size={0}>
            <span>版本 {row.version}；若他人已更新，保存会返回冲突，请刷新后重试。</span>
          </Space>
        </Typography.Text>
      </Modal>
    </>
  );
}
