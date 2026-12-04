import { PageScaffold } from '@bone/ui';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { purchaseApi } from '../services/purchaseApi';
import { degradeMessage, formatMoney, fromApiError, resolveTenant } from './purchaseView';
import {
  addToBasket,
  basketTotal,
  formatValidity,
  isValidQuantity,
  previewAmount,
  toOrderLines,
  type CatalogBasketLine,
} from './catalogView';
import { useMessage } from '../App';
import type { CatalogBundleDTO, CatalogItemDTO } from '../types/purchase';

const { Title, Text } = Typography;

type AccessLevel = 'readwrite' | 'readonly' | 'unavailable';

/** 目录化自助采购：从协议价目录选品入篮，提交时价格由后端按目录价注入。 */
export default function CatalogConsole(): JSX.Element {
  const message = useMessage();
  const tenantId = resolveTenant();
  const [items, setItems] = useState<CatalogItemDTO[]>([]);
  const [bundles, setBundles] = useState<CatalogBundleDTO[]>([]);
  const [basket, setBasket] = useState<CatalogBasketLine[]>([]);
  const [access, setAccess] = useState<AccessLevel>('readwrite');
  const [errorText, setErrorText] = useState('');
  const [keyword, setKeyword] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [target, setTarget] = useState<CatalogItemDTO | null>(null);
  const [quantity, setQuantity] = useState<number>(1);
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderForm] = Form.useForm();
  const [bundleTarget, setBundleTarget] = useState<CatalogBundleDTO | null>(null);
  const [bundleQuantity, setBundleQuantity] = useState<number>(1);
  const [bundleOrderOpen, setBundleOrderOpen] = useState(false);
  const [bundleForm] = Form.useForm();
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeForm] = Form.useForm();

  const load = useCallback(
    async (search?: string, category?: string) => {
      try {
        const [itemResp, bundleResp] = await Promise.all([
          purchaseApi.listCatalogItems(
            {
              page: 1,
              size: 50,
              keyword: search?.trim() || undefined,
              categoryId: category?.trim() || undefined,
            },
            tenantId,
          ),
          purchaseApi.listCatalogBundles(
            {
              page: 1,
              size: 50,
              keyword: search?.trim() || undefined,
              categoryId: category?.trim() || undefined,
            },
            tenantId,
          ),
        ]);
        setItems(itemResp.data?.records ?? []);
        setBundles(bundleResp.data?.records ?? []);
        setAccess('readwrite');
        setErrorText('');
      } catch (err) {
        const code = fromApiError(err);
        if (code === '404') {
          setAccess('unavailable');
          setItems([]);
          setBundles([]);
        } else if (code === '403') {
          setAccess('readonly');
          setErrorText(degradeMessage('403'));
        } else {
          setErrorText(degradeMessage(code));
        }
      }
    },
    [tenantId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const confirmAdd = useCallback(() => {
    if (!target) return;
    if (!isValidQuantity(quantity)) {
      message.error('数量必须大于 0');
      return;
    }
    setBasket((prev) => addToBasket(prev, target, quantity));
    setTarget(null);
    setQuantity(1);
  }, [message, quantity, target]);

  const submitOrder = useCallback(async () => {
    let values: {
      orgId: string;
      requesterId: string;
      legalEntityId?: string;
      purpose?: string;
      deliveryAddress?: string;
    };
    try {
      values = await orderForm.validateFields();
    } catch {
      return;
    }
    const lines = toOrderLines(basket);
    if (lines.length === 0) {
      message.error('申请篮为空');
      return;
    }
    try {
      const resp = await purchaseApi.createCatalogRequisition({
        tenantId,
        orgId: Number(values.orgId),
        legalEntityId: values.legalEntityId ? Number(values.legalEntityId) : undefined,
        requesterId: Number(values.requesterId),
        purpose: values.purpose,
        deliveryAddress: values.deliveryAddress,
        currency: basket[0]?.currency,
        lines,
      });
      message.success(resp.data?.prNo ? `已生成请购单 ${resp.data.prNo}` : '已生成请购单');
      setBasket([]);
      setOrderOpen(false);
      orderForm.resetFields();
    } catch (err) {
      const code = fromApiError(err);
      if (code === '403') setAccess('readonly');
      message.error(`自助请购失败：${degradeMessage(code)}`);
    }
  }, [basket, message, orderForm, tenantId]);

  const submitBundleOrder = useCallback(async () => {
    if (!bundleTarget?.bundleId) return;
    let values: {
      orgId: string;
      requesterId: string;
      legalEntityId?: string;
      purpose?: string;
      deliveryAddress?: string;
    };
    try {
      values = await bundleForm.validateFields();
    } catch {
      return;
    }
    if (!isValidQuantity(bundleQuantity)) {
      message.error('套数必须大于 0');
      return;
    }
    try {
      const resp = await purchaseApi.createCatalogBundleRequisition({
        tenantId,
        orgId: Number(values.orgId),
        legalEntityId: values.legalEntityId ? Number(values.legalEntityId) : undefined,
        requesterId: Number(values.requesterId),
        purpose: values.purpose,
        deliveryAddress: values.deliveryAddress,
        bundleId: bundleTarget.bundleId,
        quantity: String(bundleQuantity),
      });
      message.success(resp.data?.prNo ? `已生成请购单 ${resp.data.prNo}` : '已生成请购单');
      setBundleOrderOpen(false);
      setBundleTarget(null);
      setBundleQuantity(1);
      bundleForm.resetFields();
    } catch (err) {
      const code = fromApiError(err);
      if (code === '403') setAccess('readonly');
      message.error(`套餐请购失败：${degradeMessage(code)}`);
    }
  }, [bundleForm, bundleQuantity, bundleTarget, message, tenantId]);

  if (access === 'unavailable') {
    return (
      <PageScaffold title="目录自助采购">
        <Card>
          <Empty description="能力未启用" />
        </Card>
      </PageScaffold>
    );
  }

  /**
   * 合并下单提交。刻意不用 useCallback：本函数在 `access === 'unavailable'` 早退之后，
   * 用 hook 会让两种渲染路径的 hook 数量不同（eslint rules-of-hooks 直接报错）。
   */
  const submitMerge = async () => {
    let values: {
      orgId: string;
      requesterId: string;
      legalEntityId?: string;
      purpose?: string;
      deliveryAddress?: string;
      currency?: string;
      bundleId?: string;
      bundleSets?: number;
      manualLines?: Array<{
        itemId?: string;
        itemName?: string;
        quantity?: number;
        unit?: string;
        netPrice?: number;
        taxRate?: number;
      }>;
    };
    try {
      values = await mergeForm.validateFields();
    } catch {
      return;
    }
    const catalogLines = toOrderLines(basket);
    const bundles =
      values.bundleId != null && values.bundleId !== ''
        ? [{ bundleId: values.bundleId, quantity: String(values.bundleSets ?? 1) }]
        : undefined;
    const manualLines = (values.manualLines ?? [])
      .filter((l) => l?.itemId)
      .map((l) => ({
        itemId: l.itemId as string,
        itemName: l.itemName,
        quantity: String(l.quantity ?? 1),
        unit: l.unit,
        netPrice: String(l.netPrice ?? 0),
        taxRate: String(l.taxRate ?? 0),
      }));
    if (catalogLines.length === 0 && manualLines.length === 0 && bundles == null) {
      message.error('合并提交至少包含一条目录行、套餐或人工行');
      return;
    }
    try {
      const resp = await purchaseApi.createMergedRequisition({
        tenantId,
        orgId: Number(values.orgId),
        legalEntityId: values.legalEntityId ? Number(values.legalEntityId) : undefined,
        requesterId: Number(values.requesterId),
        purpose: values.purpose,
        deliveryAddress: values.deliveryAddress,
        currency: values.currency ?? basket[0]?.currency,
        catalogLines,
        bundles,
        manualLines,
      });
      message.success(resp.data?.prNo ? `已生成合并请购单 ${resp.data.prNo}` : '已生成合并请购单');
      setBasket([]);
      setMergeOpen(false);
      mergeForm.resetFields();
    } catch (err) {
      const code = fromApiError(err);
      if (code === '403') setAccess('readonly');
      message.error(`合并请购失败：${degradeMessage(code)}`);
    }
  };

  const total = basketTotal(basket);
  const currency = basket[0]?.currency;

  return (

    <PageScaffold
      title="目录自助采购"
    >
      <Card>
        {errorText && <Alert type="error" message={errorText} showIcon />}
        <Space style={{ marginBottom: 16 }}>
          <Input
            placeholder="搜索物料名称"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={() => void load(keyword, categoryId)}
            style={{ width: 260 }}
            allowClear
          />
          <Input
            placeholder="按品类筛选（品类ID）"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            onPressEnter={() => void load(keyword, categoryId)}
            style={{ width: 200 }}
            allowClear
          />
          <Button onClick={() => void load(keyword, categoryId)}>查询</Button>
          <Text type="secondary">目录价由服务端计价，前端不提交价格</Text>
        </Space>

        <Table<CatalogItemDTO>
          rowKey={(r) => `${r.catalogId ?? ''}/${r.itemId ?? ''}`}
          dataSource={items}
          pagination={false}
          size="small"
          columns={[
            {
              title: '物料',
              key: 'item',
              render: (_, r) => (
                <Space direction="vertical" size={0}>
                  <Text>{r.itemName ?? r.itemId}</Text>
                  <Text type="secondary">{r.itemId}</Text>
                </Space>
              ),
            },
            { title: '目录', dataIndex: 'catalogId' },
            {
              title: '目录价',
              key: 'price',
              render: (_, r) => formatMoney(r.unitPrice, r.currency),
            },
            { title: '单位', dataIndex: 'unit' },
            { title: '协议供应商', dataIndex: 'vendorPartyId' },
            {
              title: '有效期',
              key: 'validity',
              render: (_, r) => formatValidity(r.effectiveFrom, r.effectiveTo),
            },
            {
              title: '操作',
              key: 'action',
              render: (_, r) => (
                <Button
                  size="small"
                  disabled={access !== 'readwrite'}
                  onClick={() => {
                    setTarget(r);
                    setQuantity(1);
                  }}
                >
                加入申请篮
                </Button>
              ),
            },
          ]}
        />

        <Title level={5} style={{ marginTop: 24 }}>
        申请篮
        </Title>
        <Table<CatalogBasketLine>
          rowKey={(r) => `${r.catalogId}/${r.itemId}`}
          dataSource={basket}
          pagination={false}
          size="small"
          columns={[
            { title: '物料', key: 'name', render: (_, r) => r.itemName ?? r.itemId },
            { title: '目录', dataIndex: 'catalogId' },
            { title: '数量', dataIndex: 'quantity' },
            { title: '单位', dataIndex: 'unit' },
            { title: '目录价', key: 'price', render: (_, r) => formatMoney(r.unitPrice, r.currency) },
            {
              title: '小计',
              key: 'amount',
              render: (_, r) => {
                const amount = previewAmount(r.unitPrice, r.quantity);
                return amount == null ? '无法确认' : formatMoney(amount.toFixed(4), r.currency);
              },
            },
            {
              title: '操作',
              key: 'remove',
              render: (_, r) => (
                <Button
                  size="small"
                  danger
                  onClick={() =>
                    setBasket((prev) =>
                      prev.filter((l) => !(l.catalogId === r.catalogId && l.itemId === r.itemId)),
                    )
                  }
                >
                移除
                </Button>
              ),
            },
          ]}
        />
        <Space style={{ marginTop: 12 }}>
          <Text>合计：{total == null ? '无法确认' : formatMoney(total.toFixed(4), currency)}</Text>
          <Button
            type="primary"
            disabled={access !== 'readwrite' || basket.length === 0}
            onClick={() => setOrderOpen(true)}
          >
          提交请购
          </Button>
          <Button disabled={access !== 'readwrite'} onClick={() => setMergeOpen(true)}>
          合并提交（目录+套餐+人工）
          </Button>
        </Space>

        <Title level={5} style={{ marginTop: 24 }}>
        场景套餐
        </Title>
        <Text type="secondary">套餐不持有价格，下单时按套数展开并逐项取目录价</Text>
        <Table<CatalogBundleDTO>
          rowKey={(r) => r.bundleId ?? ''}
          dataSource={bundles}
          pagination={false}
          size="small"
          columns={[
            {
              title: '套餐',
              key: 'bundle',
              render: (_, r) => (
                <Space direction="vertical" size={0}>
                  <Text>{r.bundleName ?? r.bundleId}</Text>
                  <Text type="secondary">{r.bundleId}</Text>
                </Space>
              ),
            },
            { title: '品类', dataIndex: 'categoryId' },
            {
              title: '有效期',
              key: 'validity',
              render: (_, r) => formatValidity(r.effectiveFrom, r.effectiveTo),
            },
            {
              title: '操作',
              key: 'action',
              render: (_, r) => (
                <Button
                  size="small"
                  disabled={access !== 'readwrite'}
                  onClick={() => {
                    setBundleTarget(r);
                    setBundleQuantity(1);
                    setBundleOrderOpen(true);
                  }}
                >
                按套餐请购
                </Button>
              ),
            },
          ]}
        />

        <Modal
          title="加入申请篮"
          open={target != null}
          onCancel={() => setTarget(null)}
          onOk={confirmAdd}
          okText="加入"
          cancelText="取消"
        >
          {target && (
            <Space direction="vertical">
              <Text>
                {target.itemName ?? target.itemId}（{formatMoney(target.unitPrice, target.currency)} /{' '}
                {target.unit ?? '单位'}）
              </Text>
              <InputNumber
                min={1}
                value={quantity}
                onChange={(v) => setQuantity(Number(v ?? 0))}
                addonAfter={target.unit ?? '数量'}
              />
              <Text type="secondary">
              预览小计：
                {previewAmount(target.unitPrice, quantity) == null
                  ? '无法确认'
                  : formatMoney(
                    (previewAmount(target.unitPrice, quantity) as number).toFixed(4),
                    target.currency,
                  )}
              </Text>
            </Space>
          )}
        </Modal>

        <Modal
          title="提交自助请购"
          open={orderOpen}
          onCancel={() => setOrderOpen(false)}
          onOk={() => void submitOrder()}
          okText="提交"
          cancelText="取消"
        >
          <Form form={orderForm} layout="vertical">
            <Space>
              <Form.Item label="组织 ID" name="orgId" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item label="法人实体 ID" name="legalEntityId">
                <Input />
              </Form.Item>
              <Form.Item label="申请人 ID" name="requesterId" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
            </Space>
            <Form.Item label="用途" name="purpose">
              <Input />
            </Form.Item>
            <Form.Item label="收货地址" name="deliveryAddress">
              <Input />
            </Form.Item>
            <Tag>本单价格以目录价为准，提交后由后端逐行计算总额</Tag>
          </Form>
        </Modal>

        <Modal
          title="按套餐请购"
          open={bundleOrderOpen}
          onCancel={() => setBundleOrderOpen(false)}
          onOk={() => void submitBundleOrder()}
          okText="提交"
          cancelText="取消"
        >
          <Form form={bundleForm} layout="vertical">
            <Text>
            套餐：{bundleTarget?.bundleName ?? bundleTarget?.bundleId ?? '未选择'}
            </Text>
            <Form.Item label="套数" required style={{ marginTop: 12 }}>
              <InputNumber
                min={1}
                value={bundleQuantity}
                onChange={(v) => setBundleQuantity(Number(v ?? 0))}
              />
            </Form.Item>
            <Space>
              <Form.Item label="组织 ID" name="orgId" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item label="法人实体 ID" name="legalEntityId">
                <Input />
              </Form.Item>
              <Form.Item label="申请人 ID" name="requesterId" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
            </Space>
            <Form.Item label="用途" name="purpose">
              <Input />
            </Form.Item>
            <Form.Item label="收货地址" name="deliveryAddress">
              <Input />
            </Form.Item>
            <Tag>套餐内每一项按提交时目录价计价，前端不提交价格</Tag>
          </Form>
        </Modal>

        <Modal
          title="多方式合并提交"
          open={mergeOpen}
          onOk={() => void submitMerge()}
          onCancel={() => setMergeOpen(false)}
          okText="合并提交"
          cancelText="取消"
          width={860}
          destroyOnHidden
        >
          <Alert
            type="info"
            showIcon
            message="申请篮中的目录行会自动带入；目录与套餐行由服务端按目录价计价，人工行需显式填写净价。"
          />
          <Form form={mergeForm} layout="vertical" style={{ marginTop: 12 }}>
            <Space>
              <Form.Item label="组织 ID" name="orgId" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item label="法人实体 ID" name="legalEntityId">
                <Input />
              </Form.Item>
              <Form.Item label="申请人 ID" name="requesterId" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item label="币种（纯人工行必填）" name="currency">
                <Input placeholder={basket[0]?.currency ?? 'CNY'} />
              </Form.Item>
            </Space>
            <Space>
              <Form.Item label="用途" name="purpose">
                <Input style={{ width: 260 }} />
              </Form.Item>
              <Form.Item label="收货地址" name="deliveryAddress">
                <Input style={{ width: 260 }} />
              </Form.Item>
            </Space>
            <Space>
              <Form.Item label="追加套餐（可选）" name="bundleId">
                <Select
                  allowClear
                  placeholder="选择套餐"
                  style={{ width: 240 }}
                  options={bundles.map((b) => ({
                    value: b.bundleId ?? '',
                    label: `${b.bundleName ?? b.bundleId ?? ''}`,
                  }))}
                />
              </Form.Item>
              <Form.Item label="套数" name="bundleSets" initialValue={1}>
                <InputNumber min={1} />
              </Form.Item>
            </Space>
            <Form.List name="manualLines">
              {(fields, { add, remove }) => (
                <>
                  {fields.map((field) => (
                    <Space key={field.key} align="start">
                      <Form.Item
                        label="人工物料"
                        name={[field.name, 'itemId']}
                        rules={[{ required: true, message: '必填' }]}
                      >
                        <Input />
                      </Form.Item>
                      <Form.Item label="名称" name={[field.name, 'itemName']}>
                        <Input />
                      </Form.Item>
                      <Form.Item label="数量" name={[field.name, 'quantity']} initialValue={1}>
                        <InputNumber min={1} />
                      </Form.Item>
                      <Form.Item label="单位" name={[field.name, 'unit']}>
                        <Input style={{ width: 80 }} />
                      </Form.Item>
                      <Form.Item
                        label="净价"
                        name={[field.name, 'netPrice']}
                        rules={[{ required: true, message: '人工行必须填写净价' }]}
                      >
                        <InputNumber min={0} />
                      </Form.Item>
                      <Form.Item label="税率" name={[field.name, 'taxRate']} initialValue={0}>
                        <InputNumber min={0} />
                      </Form.Item>
                      <Button danger size="small" onClick={() => remove(field.name)}>
                      删除
                      </Button>
                    </Space>
                  ))}
                  <Button size="small" onClick={() => add({})}>
                  增加人工行
                  </Button>
                </>
              )}
            </Form.List>
          </Form>
        </Modal>
      </Card>
    </PageScaffold>
  
  );
}
