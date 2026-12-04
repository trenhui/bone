import { useCallback, useEffect, useState } from 'react';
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
import { fulfillmentApi } from '../services/fulfillmentApi';
import { useMessage } from '../App';
import type { PaymentRequestDTO } from '../types/contract';

const { Title, Text } = Typography;

/** 收货 / 退接收 / 付款请求：P2P 末端的采购侧作业台，付款状态以 Finance 回写为准。 */
export default function ReceivingPaymentsConsole(): JSX.Element {
  const message = useMessage();
  const tenantId = resolveTenant();
  const [payments, setPayments] = useState<PaymentRequestDTO[]>([]);
  const [errorText, setErrorText] = useState('');
  const [receiptForm] = Form.useForm();
  const [returnForm] = Form.useForm();

  const loadPayments = useCallback(async () => {
    try {
      const resp = await fulfillmentApi.listPaymentRequests(tenantId);
      setPayments(resp.data?.records ?? []);
      setErrorText('');
    } catch (err) {
      setErrorText(readError(err));
    }
  }, [tenantId]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const confirmReceipt = useCallback(async () => {
    try {
      const v = await receiptForm.validateFields();
      await fulfillmentApi.confirmReceipt({
        tenantId,
        receiptNo: v.receiptNo,
        poNo: v.poNo,
        receivedBy: v.receivedBy,
        receiptDate: v.receiptDate,
        lines: (v.lines ?? []).map((l: Record<string, unknown>) => ({
          poLineNo: Number(l.poLineNo),
          itemId: String(l.itemId),
          qty: String(l.qty),
        })),
      });
      receiptForm.resetFields();
      message.success('收货已确认，PO 状态已回写');
    } catch (err) {
      message.error(readError(err));
    }
  }, [message, receiptForm, tenantId]);

  const createReturn = useCallback(async () => {
    try {
      const v = await returnForm.validateFields();
      await fulfillmentApi.createReturn({
        tenantId,
        returnNo: v.returnNo,
        poNo: v.poNo,
        receiptNo: v.receiptNo,
        poLineNo: Number(v.poLineNo),
        itemId: v.itemId,
        qty: String(v.qty),
        reason: v.reason,
        returnedBy: v.returnedBy,
      });
      returnForm.resetFields();
      message.success('退货已登记，已收货数量已冲减');
    } catch (err) {
      message.error(readError(err));
    }
  }, [message, returnForm, tenantId]);

  const markPaid = useCallback(
    async (row: PaymentRequestDTO) => {
      if (!row.requestNo) return;
      try {
        await fulfillmentApi.markPaid(row.requestNo, tenantId);
        await loadPayments();
      } catch (err) {
        message.error(readError(err));
      }
    },
    [loadPayments, message, tenantId],
  );

  return (
    <Card>
      <Title level={4}>收货与付款</Title>
      {errorText && <Alert type="error" message={errorText} showIcon />}
      <Tabs
        items={[
          {
            key: 'receipt',
            label: '确认收货',
            children: (
              <Form form={receiptForm} layout="vertical">
                <Space>
                  <Form.Item label="收货单号" name="receiptNo" rules={[{ required: true }]}>
                    <Input placeholder="GR-2026-000001" />
                  </Form.Item>
                  <Form.Item label="订单号" name="poNo" rules={[{ required: true }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item label="收货人" name="receivedBy" rules={[{ required: true }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item label="收货日期" name="receiptDate">
                    <Input placeholder="yyyy-MM-dd" />
                  </Form.Item>
                </Space>
                <Form.List name="lines" initialValue={[{}]}>
                  {(fields, { add, remove }) => (
                    <>
                      {fields.map((field) => (
                        <Space key={field.key} align="start">
                          <Form.Item
                            label="PO 行号"
                            name={[field.name, 'poLineNo']}
                            rules={[{ required: true }]}
                          >
                            <InputNumber min={1} />
                          </Form.Item>
                          <Form.Item label="物料" name={[field.name, 'itemId']} rules={[{ required: true }]}>
                            <Input />
                          </Form.Item>
                          <Form.Item label="收货数量" name={[field.name, 'qty']} rules={[{ required: true }]}>
                            <Input />
                          </Form.Item>
                          <Button danger size="small" onClick={() => remove(field.name)}>
                            删除
                          </Button>
                        </Space>
                      ))}
                      <Button size="small" onClick={() => add({})}>
                        增加收货行
                      </Button>
                    </>
                  )}
                </Form.List>
                <Button type="primary" style={{ marginTop: 16 }} onClick={() => void confirmReceipt()}>
                  确认收货
                </Button>
              </Form>
            ),
          },
          {
            key: 'return',
            label: '退接收',
            children: (
              <Form form={returnForm} layout="vertical">
                <Space>
                  <Form.Item label="退货单号" name="returnNo" rules={[{ required: true }]}>
                    <Input placeholder="RT-2026-000001" />
                  </Form.Item>
                  <Form.Item label="订单号" name="poNo" rules={[{ required: true }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item label="原收货单号" name="receiptNo" rules={[{ required: true }]}>
                    <Input />
                  </Form.Item>
                </Space>
                <Space>
                  <Form.Item label="PO 行号" name="poLineNo" rules={[{ required: true }]}>
                    <InputNumber min={1} />
                  </Form.Item>
                  <Form.Item label="物料" name="itemId" rules={[{ required: true }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item label="退货数量" name="qty" rules={[{ required: true }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item label="发起人" name="returnedBy" rules={[{ required: true }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item label="原因" name="reason">
                    <Input />
                  </Form.Item>
                </Space>
                <Button type="primary" onClick={() => void createReturn()}>
                  登记退货
                </Button>
              </Form>
            ),
          },
          {
            key: 'payments',
            label: '付款请求',
            children: (
              <>
                <Space style={{ marginBottom: 12 }}>
                  <Text type="secondary">
                    付款请求仅在 Finance 发票匹配通过后生成；采购域不裁决付款。
                  </Text>
                  <Button size="small" onClick={() => void loadPayments()}>
                    刷新
                  </Button>
                </Space>
                <Table<PaymentRequestDTO>
                  rowKey="requestNo"
                  dataSource={payments}
                  size="small"
                  pagination={false}
                  columns={[
                    { title: '请求号', dataIndex: 'requestNo' },
                    { title: '发票号', dataIndex: 'invoiceNo' },
                    { title: '订单号', dataIndex: 'poNo' },
                    { title: '金额', dataIndex: 'amount' },
                    { title: '状态', dataIndex: 'status', render: (s) => <Tag>{s}</Tag> },
                    {
                      title: '操作',
                      key: 'actions',
                      render: (_, row) =>
                        row.status === 'REQUESTED' ? (
                          <Button size="small" onClick={() => void markPaid(row)}>
                            标记已付款
                          </Button>
                        ) : null,
                    },
                  ]}
                />
              </>
            ),
          },
        ]}
      />
    </Card>
  );
}

function readError(err: unknown): string {
  const e = err as { response?: { status?: number }; message?: string };
  if (e?.response?.status === 404) return '履约能力未启用（404）';
  if (e?.response?.status === 403) return '无履约权限（403）';
  return e?.message ?? '请求失败';
}

function resolveTenant(): number {
  const globalCtx = (typeof window !== 'undefined' ? window : undefined) as unknown as
    | { __BONE_GLOBAL_CONTEXT__?: { tenantId?: string | number } }
    | undefined;
  const n = Number(globalCtx?.__BONE_GLOBAL_CONTEXT__?.tenantId ?? 0);
  return Number.isFinite(n) ? n : 0;
}
