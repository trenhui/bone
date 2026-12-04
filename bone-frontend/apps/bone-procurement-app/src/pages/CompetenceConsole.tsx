import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { competenceApi, type PermissionExamDTO, type SupplierCategoryCertDTO } from '../services/competenceApi';
import { degradeMessage, fromApiError, resolveTenant } from './purchaseView';
import { useMessage } from '../App';

const { Title, Text, Paragraph } = Typography;

const EXAM_STATUS_COLOR: Record<string, string> = {
  DRAFT: 'default',
  PUBLISHED: 'green',
  ARCHIVED: 'orange',
};

/**
 * 平台通用能力：角色权限考试 + 供应商跨品类供货认证。
 *
 * 判卷在后端（correctIndex 只存服务端），页面只提交选项序号；到期/过期一律 fail-closed 拒绝供货。
 */
const CompetenceConsole: React.FC = (): JSX.Element => {
  const message = useMessage();
  const tenantId = resolveTenant();
  const [examForm] = Form.useForm();
  const [answerForm] = Form.useForm();
  const [checkForm] = Form.useForm();
  const [certForm] = Form.useForm();
  const [exams, setExams] = useState<PermissionExamDTO[]>([]);
  const [certs, setCerts] = useState<SupplierCategoryCertDTO[]>([]);
  const [qualification, setQualification] = useState<boolean | null>(null);
  const [lastAttempt, setLastAttempt] = useState<{ score: number; passed: boolean } | null>(null);
  const [errorText, setErrorText] = useState('');

  const showError = useCallback(
    (err: unknown) => {
      const text = degradeMessage(fromApiError(err));
      setErrorText(text);
      message.error(text);
    },
    [message],
  );

  const loadExams = useCallback(
    async (roleKey: string, categoryId?: string) => {
      try {
        const resp = await competenceApi.listPublishedExams(tenantId, roleKey, categoryId);
        setExams(resp.data ?? []);
      } catch (err) {
        showError(err);
      }
    },
    [showError, tenantId],
  );

  useEffect(() => {
    void loadExams('buyer');
  }, [loadExams]);

  const createExam = useCallback(async () => {
    try {
      const v = await examForm.validateFields();
      await competenceApi.createExam({
        tenantId,
        examNo: v.examNo,
        roleKey: v.roleKey,
        categoryId: v.categoryId || undefined,
        title: v.title,
        questionsJson: v.questionsJson,
        passScore: Number(v.passScore ?? 60),
      });
      message.success('考试已创建（DRAFT），发布后才可答题');
      examForm.resetFields();
    } catch (err) {
      showError(err);
    }
  }, [examForm, message, showError, tenantId]);

  const publishExam = useCallback(async () => {
    try {
      const v = await examForm.validateFields(['examNo']);
      await competenceApi.publishExam(v.examNo, tenantId);
      message.success('考试已发布，题目冻结');
      await loadExams(examForm.getFieldValue('roleKey') ?? 'buyer');
    } catch (err) {
      showError(err);
    }
  }, [examForm, loadExams, message, showError, tenantId]);

  const submitAttempt = useCallback(async () => {
    try {
      const v = await answerForm.validateFields();
      const resp = await competenceApi.submitAttempt({
        tenantId,
        attemptNo: v.attemptNo,
        examNo: v.examNo,
        userId: Number(v.userId),
        answersJson: v.answersJson,
      });
      const result = resp.data;
      setLastAttempt(result ? { score: result.score, passed: result.passed } : null);
      message.success(
        result ? `得分 ${result.score}，${result.passed ? '已通过' : '未通过'}` : '答卷已提交',
      );
    } catch (err) {
      showError(err);
    }
  }, [answerForm, message, showError, tenantId]);

  const checkQualification = useCallback(async () => {
    try {
      const v = await checkForm.validateFields();
      const resp = await competenceApi.isQualified(
        tenantId,
        Number(v.userId),
        v.roleKey,
        v.categoryId || undefined,
      );
      setQualification(Boolean(resp.data));
    } catch (err) {
      setQualification(null);
      showError(err);
    }
  }, [checkForm, showError, tenantId]);

  const issueCert = useCallback(async () => {
    try {
      const v = await certForm.validateFields();
      await competenceApi.issueCert({
        tenantId,
        supplierId: v.supplierId,
        categoryId: v.categoryId,
        certNo: v.certNo,
        expiresAt: v.expiresAt ? new Date(v.expiresAt).toISOString() : undefined,
      });
      message.success('品类认证已发证');
      certForm.resetFields();
    } catch (err) {
      showError(err);
    }
  }, [certForm, message, showError, tenantId]);

  const renewCert = useCallback(async () => {
    try {
      const v = await certForm.validateFields(['supplierId', 'categoryId', 'expiresAt']);
      await competenceApi.renewCert({
        tenantId,
        supplierId: v.supplierId,
        categoryId: v.categoryId,
        expiresAt: new Date(v.expiresAt).toISOString(),
      });
      message.success('认证已续期');
    } catch (err) {
      showError(err);
    }
  }, [certForm, message, showError, tenantId]);

  const loadCerts = useCallback(async () => {
    try {
      const v = await certForm.validateFields(['supplierId']);
      const resp = await competenceApi.listCerts(tenantId, v.supplierId);
      setCerts(resp.data ?? []);
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      showError(err);
    }
  }, [certForm, showError, tenantId]);

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      <Title level={3}>能力认证</Title>
      <Paragraph type="secondary">
        承担采购员/财务/法务角色或某品类职责前，须通过对应权限考试；供应商须持有有效品类认证才可供货。
        判卷与准入裁决均在后端，页面不代答、不代判。
      </Paragraph>
      {errorText ? <Alert type="error" showIcon message={errorText} style={{ marginBottom: 16 }} /> : null}

      <Tabs
        items={[
          {
            key: 'exam',
            label: '角色权限考试',
            children: (
              <Space direction="vertical" style={{ width: '100%' }} size="middle">
                <Card title="建卷与发布" size="small">
                  <Form form={examForm} layout="inline" initialValues={{ roleKey: 'buyer', passScore: 60 }}>
                    <Form.Item name="examNo" label="考试编号" rules={[{ required: true }]}>
                      <Input style={{ width: 140 }} />
                    </Form.Item>
                    <Form.Item name="roleKey" label="角色" rules={[{ required: true }]}>
                      <Input style={{ width: 100 }} />
                    </Form.Item>
                    <Form.Item name="categoryId" label="品类">
                      <Input style={{ width: 100 }} />
                    </Form.Item>
                    <Form.Item name="title" label="标题" rules={[{ required: true }]}>
                      <Input style={{ width: 180 }} />
                    </Form.Item>
                    <Form.Item name="passScore" label="及格分">
                      <InputNumber min={0} max={100} />
                    </Form.Item>
                    <Form.Item
                      name="questionsJson"
                      label="题目 JSON"
                      rules={[{ required: true, message: '至少一道题' }]}
                    >
                      <Input.TextArea
                        rows={2}
                        style={{ width: 360 }}
                        placeholder='[{"question":"","options":["a","b"],"correctIndex":0}]'
                      />
                    </Form.Item>
                    <Space>
                      <Button type="primary" onClick={() => void createExam()}>
                        保存草稿
                      </Button>
                      <Button onClick={() => void publishExam()}>发布</Button>
                    </Space>
                  </Form>
                </Card>

                <Card title="答题与资格" size="small">
                  <Form form={answerForm} layout="inline">
                    <Form.Item name="examNo" label="考试编号" rules={[{ required: true }]}>
                      <Input style={{ width: 140 }} />
                    </Form.Item>
                    <Form.Item name="attemptNo" label="答卷号" rules={[{ required: true }]}>
                      <Input style={{ width: 140 }} />
                    </Form.Item>
                    <Form.Item name="userId" label="答题人" rules={[{ required: true }]}>
                      <Input style={{ width: 100 }} />
                    </Form.Item>
                    <Form.Item name="answersJson" label="选项序号" rules={[{ required: true }]}>
                      <Input style={{ width: 140 }} placeholder="[0,1]" />
                    </Form.Item>
                    <Button type="primary" onClick={() => void submitAttempt()}>
                      提交答卷
                    </Button>
                  </Form>
                  {lastAttempt ? (
                    <Alert
                      style={{ marginTop: 12 }}
                      type={lastAttempt.passed ? 'success' : 'warning'}
                      showIcon
                      message={`得分 ${lastAttempt.score}，${lastAttempt.passed ? '已通过' : '未通过'}`}
                    />
                  ) : null}
                  <Form form={checkForm} layout="inline" style={{ marginTop: 12 }}>
                    <Form.Item name="userId" label="用户" rules={[{ required: true }]}>
                      <Input style={{ width: 100 }} />
                    </Form.Item>
                    <Form.Item name="roleKey" label="角色" rules={[{ required: true }]}>
                      <Input style={{ width: 100 }} />
                    </Form.Item>
                    <Form.Item name="categoryId" label="品类">
                      <Input style={{ width: 100 }} />
                    </Form.Item>
                    <Button onClick={() => void checkQualification()}>查询资格</Button>
                    {qualification !== null ? (
                      <Tag color={qualification ? 'green' : 'red'}>
                        {qualification ? '已具备资格' : '未具备资格'}
                      </Tag>
                    ) : null}
                  </Form>
                </Card>

                <Card title="已发布考试" size="small">
                  <Table
                    size="small"
                    rowKey="examNo"
                    dataSource={exams}
                    pagination={false}
                    columns={[
                      { title: '考试编号', dataIndex: 'examNo' },
                      { title: '角色', dataIndex: 'roleKey' },
                      { title: '品类', dataIndex: 'categoryId', render: (v) => v ?? '通用' },
                      { title: '标题', dataIndex: 'title' },
                      { title: '及格分', dataIndex: 'passScore' },
                      {
                        title: '状态',
                        dataIndex: 'status',
                        render: (v: string) => (
                          <Tag color={EXAM_STATUS_COLOR[v] ?? 'default'}>{v}</Tag>
                        ),
                      },
                    ]}
                  />
                </Card>
              </Space>
            ),
          },
          {
            key: 'cert',
            label: '供应商品类认证',
            children: (
              <Space direction="vertical" style={{ width: '100%' }} size="middle">
                <Card title="发证与续期" size="small">
                  <Form form={certForm} layout="inline">
                    <Form.Item name="supplierId" label="供应商" rules={[{ required: true }]}>
                      <Input style={{ width: 140 }} />
                    </Form.Item>
                    <Form.Item name="categoryId" label="品类" rules={[{ required: true }]}>
                      <Input style={{ width: 120 }} />
                    </Form.Item>
                    <Form.Item name="certNo" label="证书号">
                      <Input style={{ width: 140 }} />
                    </Form.Item>
                    <Form.Item name="expiresAt" label="到期日" rules={[{ required: true }]}>
                      <Input style={{ width: 140 }} placeholder="2027-12-31" />
                    </Form.Item>
                    <Space>
                      <Button type="primary" onClick={() => void issueCert()}>
                        发证
                      </Button>
                      <Button onClick={() => void renewCert()}>续期</Button>
                      <Button onClick={() => void loadCerts()}>查看该供应商</Button>
                    </Space>
                  </Form>
                  <Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
                    到期后认证自动转为 EXPIRED，供货准入校验直接拒绝；续期后恢复。
                  </Text>
                </Card>

                <Card title="该供应商品类认证" size="small">
                  <Table
                    size="small"
                    rowKey={(r) => `${r.supplierId}:${r.categoryId}`}
                    dataSource={certs}
                    pagination={false}
                    columns={[
                      { title: '供应商', dataIndex: 'supplierId' },
                      { title: '品类', dataIndex: 'categoryId' },
                      { title: '证书号', dataIndex: 'certNo', render: (v) => v ?? '—' },
                      {
                        title: '状态',
                        dataIndex: 'status',
                        render: (v: string) => (
                          <Tag color={v === 'ACTIVE' ? 'green' : 'red'}>{v}</Tag>
                        ),
                      },
                      { title: '到期日', dataIndex: 'expiresAt', render: (v) => v ?? '—' },
                    ]}
                  />
                </Card>
              </Space>
            ),
          },
        ]}
      />
    </div>
  );
};

export default CompetenceConsole;
