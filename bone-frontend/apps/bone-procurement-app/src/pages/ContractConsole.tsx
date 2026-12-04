import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { contractApi } from '../services/contractApi';
import { useMessage } from '../App';
import type { ContractDTO, ContractPriceItemDTO } from '../types/contract';

const { Title, Text } = Typography;

/** 合同履行控制台：建合同（含价格清单）、生效、关闭、价格查询。 */
export default function ContractConsole(): JSX.Element {
  const message = useMessage();
  const tenantId = resolveTenant();
  const [items, setItems] = useState<ContractDTO[]>([]);
  const [errorText, setErrorText] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);
  const [priceItems, setPriceItems] = useState<ContractPriceItemDTO[]>([]);
  /** 同品多价：同一物料出现多条价格（含多版本）时高亮，供比价与异常价复核。 */
  const duplicateItemIds = new Set(
    Object.entries(
      priceItems.reduce<Record<string, number>>((acc, p) => {
        const key = p.itemId ?? '';
        if (key) acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {}),
    )
      .filter(([, count]) => count > 1)
      .map(([key]) => key),
  );
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    try {
      const resp = await contractApi.list(tenantId);
      setItems(resp.data?.records ?? []);
      setErrorText('');
    } catch (err) {
      setErrorText(readError(err));
    }
  }, [tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = useCallback(async () => {
    try {
      const v = await form.validateFields();
      await contractApi.create({
        tenantId,
        orgId: Number(v.orgId),
        vendorPartyId: v.vendorPartyId,
        legalEntityId: Number(v.legalEntityId),
        contractType: v.contractType,
        currency: v.currency,
        totalAmount: v.totalAmount,
        validFrom: v.validFrom,
        validTo: v.validTo,
        sourceNo: v.sourceNo,
        priceItems: (v.priceItems ?? []).map((p: Record<string, string>) => ({
          itemId: p.itemId,
          itemName: p.itemName,
          unit: p.unit,
          unitPrice: p.unitPrice,
          taxRate: p.taxRate ?? '0',
          validFrom: p.itemValidFrom,
          validTo: p.itemValidTo,
          minQty: p.minQty,
        })),
      });
      setCreateOpen(false);
      form.resetFields();
      await load();
      message.success('合同已创建（DRAFT），请生效后下单');
    } catch (err) {
      message.error(readError(err));
    }
  }, [form, load, message, tenantId]);

  const advance = useCallback(
    async (row: ContractDTO, action: 'activate' | 'close') => {
      if (!row.contractNo) return;
      try {
        if (action === 'activate') {
          await contractApi.activate(row.contractNo, tenantId);
        } else {
          await contractApi.close(row.contractNo, tenantId);
        }
        await load();
      } catch (err) {
        message.error(readError(err));
      }
    },
    [load, message, tenantId],
  );

  const showPrices = useCallback(
    async (row: ContractDTO) => {
      if (!row.contractNo) return;
      try {
        const resp = await contractApi.priceItems(row.contractNo, tenantId);
        setPriceItems(resp.data ?? []);
        setPriceOpen(true);
      } catch (err) {
        message.error(readError(err));
      }    },
    [message, tenantId],
  );

  return (
    <Card>
      <Title level={4}>合同履行</Title>
      {errorText && <Alert type="error" message={errorText} showIcon />}
      <Space style={{ marginBottom: 16 }}>
        <Button type="primary" onClick={() => setCreateOpen(true)}>
          新建合同
        </Button>
        <Text type="secondary">合同是订单价格的唯一来源；额度内可多次下单</Text>
      </Space>
      <Table<ContractDTO>
        rowKey="contractNo"
        dataSource={items}
        size="small"
        pagination={false}
        columns={[
          { title: '合同号', dataIndex: 'contractNo' },
          { title: '类型', dataIndex: 'contractType' },
          { title: '供应商', dataIndex: 'vendorPartyId' },
          { title: '总额', dataIndex: 'totalAmount' },
          { title: '已占用', dataIndex: 'consumedAmount' },
          { title: '状态', dataIndex: 'status', render: (s) => <Tag>{s}</Tag> },
          {
            title: '操作',
            key: 'actions',
            render: (_, row) => (
              <Space>
                <Button size="small" onClick={() => void showPrices(row)}>
                  价格清单
                </Button>
                {row.status === 'DRAFT' && (
                  <Button size="small" type="primary" onClick={() => void advance(row, 'activate')}>
                    生效
                  </Button>
                )}
                {row.status === 'ACTIVE' && (
                  <Button size="small" danger onClick={() => void advance(row, 'close')}>
                    关闭
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />

      <Modal
        title="新建合同"
        open={createOpen}
        width={860}
        onCancel={() => setCreateOpen(false)}
        onOk={() => void create()}
        okText="创建"
        cancelText="取消"
      >
        <Form form={form} layout="vertical" initialValues={{ contractType: 'FRAMEWORK', currency: 'CNY' }}>
          <Space>
            <Form.Item label="组织 ID" name="orgId" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item label="供应商 partyId" name="vendorPartyId" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item label="法人实体 ID" name="legalEntityId" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          </Space>
          <Space>
            <Form.Item label="合同类型" name="contractType" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item label="币种" name="currency" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item label="合同总额" name="totalAmount" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item label="来源单号（可选）" name="sourceNo">
              <Input />
            </Form.Item>
          </Space>
          <Space>
            <Form.Item label="生效日（yyyy-MM-dd）" name="validFrom">
              <Input />
            </Form.Item>
            <Form.Item label="失效日（yyyy-MM-dd）" name="validTo">
              <Input />
            </Form.Item>
          </Space>

          <Title level={5}>价格清单</Title>
          <Form.List name="priceItems" initialValue={[{}]}>
            {(fields, { add, remove }) => (
              <>
                {fields.map((field) => (
                  <div key={field.key}>
                    <Space align="start">
                      <Form.Item
                        label="物料"
                        name={[field.name, 'itemId']}
                        rules={[{ required: true }]}
                      >
                        <Input />
                      </Form.Item>
                      <Form.Item label="名称" name={[field.name, 'itemName']}>
                        <Input />
                      </Form.Item>
                      <Form.Item label="单位" name={[field.name, 'unit']}>
                        <Input />
                      </Form.Item>
                      <Form.Item
                        label="单价"
                        name={[field.name, 'unitPrice']}
                        rules={[{ required: true }]}
                      >
                        <Input />
                      </Form.Item>
                      <Form.Item label="税率" name={[field.name, 'taxRate']}>
                        <Input />
                      </Form.Item>
                      <Form.Item label="最小起订" name={[field.name, 'minQty']}>
                        <InputNumber style={{ width: 110 }} />
                      </Form.Item>
                      <Button danger size="small" onClick={() => remove(field.name)}>
                        删除
                      </Button>
                    </Space>
                  </div>
                ))}
                <Button onClick={() => add({})} size="small">
                  增加价格行
                </Button>
              </>
            )}
          </Form.List>
        </Form>
      </Modal>

      <Modal
        title="合同价格清单"
        open={priceOpen}
        footer={null}
        width={720}
        onCancel={() => setPriceOpen(false)}
      >
        <Table<ContractPriceItemDTO>
          rowKey={(r) => `${r.itemId}-${r.unitPrice}`}
          dataSource={priceItems}
          size="small"
          pagination={false}
          columns={[
            { title: '物料', dataIndex: 'itemId' },
            { title: '名称', dataIndex: 'itemName' },
            {
              title: '提示',
              key: 'duplicate',
              render: (_, r) =>
                duplicateItemIds.has(r.itemId ?? '') ? (
                  <Tag color="orange">同品多价</Tag>
                ) : null,
            },
            { title: '单价', dataIndex: 'unitPrice' },
            { title: '税率', dataIndex: 'taxRate' },
            { title: '最小起订', dataIndex: 'minQty' },
            { title: '生效', dataIndex: 'validFrom' },
            { title: '失效', dataIndex: 'validTo' },
          ]}
        />
      </Modal>
    </Card>
  );
}

function readError(err: unknown): string {
  const e = err as { response?: { status?: number }; message?: string };
  if (e?.response?.status === 404) return '合同能力未启用（404）';
  if (e?.response?.status === 403) return '无合同权限（403）';
  return e?.message ?? '请求失败';
}

function resolveTenant(): number {
  const globalCtx = (typeof window !== 'undefined' ? window : undefined) as unknown as
    | { __BONE_GLOBAL_CONTEXT__?: { tenantId?: string | number } }
    | undefined;
  const n = Number(globalCtx?.__BONE_GLOBAL_CONTEXT__?.tenantId ?? 0);
  return Number.isFinite(n) ? n : 0;
}
