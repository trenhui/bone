import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { PageScaffold } from '@bone/ui';
import { purchaseApi } from '../services/purchaseApi';
import {
  allowedPoEvents,
  allowedPrEvents,
  degradeMessage,
  formatMoney,
  fromApiError,
  resolveTenant,
  safeStateProjection,
} from './purchaseView';
import { useMessage } from '../App';
import type { PurchaseOrderDTO, RequisitionDTO } from '../types/purchase';

const { Title, Text } = Typography;

type AccessLevel = 'readwrite' | 'readonly' | 'unavailable';

/** 采购交易控制台：请购（行项目）→ 采购订单（行项目/合同下单）→ 状态推进。 */
export default function PurchaseConsole(): JSX.Element {
  const message = useMessage();
  const [orders, setOrders] = useState<PurchaseOrderDTO[]>([]);
  const [requisitions, setRequisitions] = useState<RequisitionDTO[]>([]);
  const [access, setAccess] = useState<AccessLevel>('readwrite');
  const [errorText, setErrorText] = useState<string>('');
  const [poOpen, setPoOpen] = useState(false);
  const [prOpen, setPrOpen] = useState(false);
  const [contractOpen, setContractOpen] = useState(false);
  const [convertTarget, setConvertTarget] = useState<RequisitionDTO | null>(null);
  const [sourcingTarget, setSourcingTarget] = useState<RequisitionDTO | null>(null);
  const [amendTarget, setAmendTarget] = useState<PurchaseOrderDTO | null>(null);
  const [amendHistory, setAmendHistory] = useState<{
    poNo: string;
    rows: Array<Record<string, unknown>>;
  } | null>(null);
  const [poolForm] = Form.useForm();
  const [approvalView, setApprovalView] = useState<'pending' | 'mine' | 'handled'>('pending');
  const [approvalRows, setApprovalRows] = useState<RequisitionDTO[]>([]);
  const [approvalLoading, setApprovalLoading] = useState(false);
  const [poForm] = Form.useForm();
  const [amendForm] = Form.useForm();
  const [prForm] = Form.useForm();
  const [contractForm] = Form.useForm();
  const [convertForm] = Form.useForm();
  const [sourcingForm] = Form.useForm();
  const tenantId = resolveTenant();

  const load = useCallback(async () => {
    try {
      const [poResp, prResp] = await Promise.all([
        purchaseApi.listPurchaseOrders({ page: 1, size: 20 }, tenantId),
        purchaseApi.listRequisitions({ page: 1, size: 20 }, tenantId),
      ]);
      setOrders(poResp.data?.records ?? []);
      setRequisitions(prResp.data?.records ?? []);
      setAccess('readwrite');
      setErrorText('');
    } catch (err) {
      const code = fromApiError(err);
      if (code === '404') {
        setAccess('unavailable');
        setOrders([]);
        setRequisitions([]);
      } else if (code === '403') {
        setAccess('readonly');
        setErrorText(degradeMessage('403'));
      } else {
        setErrorText(degradeMessage(code));
      }
    }
  }, [tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadApproval = useCallback(
    async (view: 'pending' | 'mine' | 'handled') => {
      setApprovalLoading(true);
      try {
        const resp =
          view === 'pending'
            ? await purchaseApi.listPendingApprovals({ page: 1, size: 20 }, tenantId)
            : view === 'mine'
              ? await purchaseApi.listMyRequisitions({ page: 1, size: 20 }, tenantId)
              : await purchaseApi.listHandledRequisitions({ page: 1, size: 20 }, tenantId);
        setApprovalRows(resp.data?.records ?? []);
      } catch (err) {
        setApprovalRows([]);
        setErrorText(degradeMessage(fromApiError(err)));
      } finally {
        setApprovalLoading(false);
      }
    },
    [tenantId],
  );

  useEffect(() => {
    void loadApproval(approvalView);
  }, [approvalView, loadApproval]);

  const advancePo = useCallback(
    async (po: PurchaseOrderDTO, event: string) => {
      if (access !== 'readwrite' || !po.poNo) return;
      try {
        if (event === 'SEND') {
          await purchaseApi.sendPurchaseOrder(po.poNo, tenantId);
        } else if (event === 'SUBMIT') {
          await purchaseApi.submitPurchaseOrder(po.poNo, tenantId);
        } else if (event === 'APPROVE') {
          await purchaseApi.approvePurchaseOrder(po.poNo, tenantId);
        } else if (event === 'CANCEL') {
          await purchaseApi.cancelPurchaseOrder(po.poNo, tenantId);
        } else {
          return;
        }
        await load();
      } catch (err) {
        const code = fromApiError(err);
        setErrorText(degradeMessage(code));
        message.error(degradeMessage(code));
      }
    },
    [access, load, message, tenantId],
  );

  const advancePr = useCallback(
    async (pr: RequisitionDTO, event: string) => {
      if (access !== 'readwrite' || !pr.prNo) return;
      if (event === 'CONVERT') {
        setConvertTarget(pr);
        return;
      }
      try {
        if (event === 'SUBMIT') {
          await purchaseApi.submitRequisition(pr.prNo, tenantId);
        } else if (event === 'APPROVE') {
          await purchaseApi.approveRequisition(pr.prNo, tenantId);
        }
        await Promise.all([load(), loadApproval(approvalView)]);
      } catch (err) {
        const code = fromApiError(err);
        message.error(degradeMessage(code));
      }
    },
    [access, approvalView, load, loadApproval, message, tenantId],
  );

  const createPo = useCallback(async () => {
    try {
      const v = await poForm.validateFields();
      await purchaseApi.createPurchaseOrder({
        tenantId,
        orgId: Number(v.orgId),
        vendorPartyId: v.vendorPartyId,
        legalEntityId: Number(v.legalEntityId),
        declaredAmount: v.declaredAmount,
        taxCodeVersion: v.taxCodeVersion,
        lines: (v.lines ?? []).map((l: Record<string, string>) => ({
          itemId: l.itemId,
          itemName: l.itemName,
          quantity: l.quantity,
          unit: l.unit,
          netPrice: l.netPrice,
          taxRate: l.taxRate ?? '0',
        })),
      });
      setPoOpen(false);
      poForm.resetFields();
      await load();
      message.success('采购订单已创建（DRAFT）');
    } catch (err) {
      // 表单校验失败不是接口错误：antd 已把字段标红，再把 errorFields 当错误码
      // 归一成 "UNKNOWN" 弹出来，用户既看不懂也不知道改哪里。
      if (err && typeof err === 'object' && 'errorFields' in err) {
        message.error('请先修正表单中标红的字段后再提交');
        return;
      }
      const code = fromApiError(err);
      setErrorText(degradeMessage(code));
      message.error(degradeMessage(code));
    }
  }, [load, message, poForm, tenantId]);

  const createPr = useCallback(async () => {
    try {
      const v = await prForm.validateFields();
      await purchaseApi.createRequisition({
        tenantId,
        orgId: Number(v.orgId),
        legalEntityId: v.legalEntityId ? Number(v.legalEntityId) : undefined,
        requesterId: Number(v.requesterId),
        purpose: v.purpose,
        assetFlag: Boolean(v.assetFlag),
        deliveryAddress: v.deliveryAddress,
        assetReceiverId: v.assetReceiverId ? Number(v.assetReceiverId) : undefined,
        originalPrNo: v.originalPrNo,
        acceptanceCriteria: v.acceptanceCriteria,
        currency: v.currency,
        budgetRef: v.budgetRef,
        declaredAmount: v.declaredAmount,
        requisitionType: v.requisitionType,
        projectRef: v.projectRef,
        lines: (v.lines ?? []).map((l: Record<string, string>) => ({
          itemId: l.itemId,
          itemName: l.itemName,
          categoryId: l.categoryId,
          quantity: l.quantity,
          unit: l.unit,
          netPrice: l.netPrice,
          taxRate: l.taxRate ?? '0',
        })),
      });
      setPrOpen(false);
      prForm.resetFields();
      await load();
      message.success('请购单已创建（DRAFT）');
    } catch (err) {
      const code = fromApiError(err);
      message.error(degradeMessage(code));
    }
  }, [load, message, prForm, tenantId]);

  const convert = useCallback(async () => {
    if (!convertTarget?.prNo) return;
    try {
      const v = await convertForm.validateFields();
      await purchaseApi.convertRequisition(convertTarget.prNo, {
        tenantId,
        vendorPartyId: v.vendorPartyId,
        legalEntityId: Number(v.legalEntityId),
      });
      setConvertTarget(null);
      convertForm.resetFields();
      await load();
      message.success('已转为采购订单');
    } catch (err) {
      const code = fromApiError(err);
      message.error(degradeMessage(code));
    }
  }, [convertForm, convertTarget, load, message, tenantId]);

  const amendPo = useCallback(async () => {
    if (!amendTarget?.poNo) return;
    try {
      const v = await amendForm.validateFields();
      await purchaseApi.amendPurchaseOrder(amendTarget.poNo, {
        tenantId,
        taxCodeVersion: v.taxCodeVersion,
        declaredAmount: v.declaredAmount,
        reason: v.reason,
        lines: (v.lines ?? []).map((l: Record<string, string>) => ({
          itemId: l.itemId,
          itemName: l.itemName,
          quantity: l.quantity,
          unit: l.unit,
          netPrice: l.netPrice,
          taxRate: l.taxRate ?? '0',
        })),
      });
      setAmendTarget(null);
      amendForm.resetFields();
      await load();
      message.success('订单已改单（金额不得高于原始金额）');
    } catch (err) {
      message.error(`改单失败：${fromApiError(err)}`);
    }
  }, [amendForm, amendTarget, load, message, tenantId]);

  const runPoolOp = useCallback(
    async (op: 'cancel' | 'split' | 'transfer' | 'category') => {
      let v: {
        prNo?: string;
        reason?: string;
        requesterConfirmed?: boolean;
        lineNo?: number;
        quantity?: string;
        newBuyerId?: number;
        categoryId?: string;
      };
      try {
        v = await poolForm.validateFields();
      } catch {
        return;
      }
      const no = v.prNo ?? '';
      try {
        if (op === 'cancel') {
          await purchaseApi.cancelRequisition(no, {
            tenantId,
            reason: v.reason ?? '',
            requesterConfirmed: Boolean(v.requesterConfirmed),
          });
          message.success('请购已取消');
        } else if (op === 'split') {
          const resp = await purchaseApi.splitRequisitionLine(no, {
            tenantId,
            lineNo: Number(v.lineNo ?? 0),
            quantity: v.quantity ?? '1',
          });
          message.success(resp.data?.prNo ? `已拆出 ${resp.data.prNo}` : '需求已拆分');
        } else if (op === 'transfer') {
          await purchaseApi.transferRequisition(no, {
            tenantId,
            newBuyerId: Number(v.newBuyerId ?? 0),
          });
          message.success('采购员已转移');
        } else {
          await purchaseApi.changeRequisitionCategory(no, {
            tenantId,
            categoryId: v.categoryId ?? '',
          });
          message.success('采购类别已更新');
        }
      } catch (err) {
        message.error(`操作失败：${degradeMessage(fromApiError(err))}`);
      }
    },
    [message, poolForm, tenantId],
  );

  const runBulkTransfer = useCallback(async () => {
    let v: { fromBuyerId?: number; toBuyerId?: number };
    try {
      v = await poolForm.validateFields(['fromBuyerId', 'toBuyerId']);
    } catch {
      return;
    }
    try {
      const resp = await purchaseApi.bulkTransferRequisitions({
        tenantId,
        fromBuyerId: Number(v.fromBuyerId ?? 0),
        toBuyerId: Number(v.toBuyerId ?? 0),
      });
      message.success(`已转移 ${resp.data ?? 0} 条需求`);
      await loadApproval(approvalView);
    } catch (err) {
      message.error(`批量转单失败：${degradeMessage(fromApiError(err))}`);
    }
  }, [approvalView, loadApproval, message, poolForm, tenantId]);

  const openAmendHistory = useCallback(    async (poNo: string) => {
    try {
      const resp = await purchaseApi.listPurchaseOrderAmendments(poNo, tenantId);
      setAmendHistory({ poNo, rows: resp.data ?? [] });
    } catch (err) {
      message.error(`改单历史加载失败：${degradeMessage(fromApiError(err))}`);
    }
  },
  [message, tenantId],
  );

  const startSourcing = useCallback(async () => {
    if (!sourcingTarget?.prNo) return;
    try {
      const v = await sourcingForm.validateFields();
      const resp = await purchaseApi.startSourcingFromPr(sourcingTarget.prNo, {
        tenantId,
        categoryId: v.categoryId,
        ownerId: v.ownerId,
        strategy: v.strategy,
        rfxType: v.rfxType,
      });
      setSourcingTarget(null);
      sourcingForm.resetFields();
      message.success(
        `已发起寻源：${resp.data?.projectNo ?? ''} / ${resp.data?.rfxNo ?? ''}`,
      );
    } catch (err) {
      message.error(`发起寻源失败：${fromApiError(err)}`);
    }
  }, [message, sourcingForm, sourcingTarget, tenantId]);

  const orderFromContract = useCallback(async () => {
    try {
      const v = await contractForm.validateFields();
      await purchaseApi.createPoFromContract({
        tenantId,
        orgId: Number(v.orgId),
        contractNo: v.contractNo,
        lines: (v.lines ?? []).map((l: Record<string, string>) => ({
          itemId: l.itemId,
          itemName: l.itemName,
          quantity: l.quantity,
          unit: l.unit,
        })),
      });
      setContractOpen(false);
      contractForm.resetFields();
      await load();
      message.success('已按合同价格创建订单');
    } catch (err) {
      message.error(`合同下单失败：${fromApiError(err)}`);
    }
  }, [contractForm, load, message, tenantId]);

  if (access === 'unavailable') {
    return (
      <PageScaffold title="交易控制台" subtitle="请购、采购订单与审批队列。">
        <Card>
          <Empty description="能力未启用" />
        </Card>
      </PageScaffold>
    );
  }

  // 页级操作收进 PageScaffold.actions（与其它应用同一位置），正文只留数据区；
  // 「权限：只读/可写」跟随操作区一起展示——它解释的正是这些按钮为什么禁用。
  const pageActions = (
    <>
      <Button type="primary" disabled={access !== 'readwrite'} onClick={() => setPrOpen(true)}>
        新建请购
      </Button>
      <Button disabled={access !== 'readwrite'} onClick={() => setPoOpen(true)}>
        新建采购订单
      </Button>
      <Button disabled={access !== 'readwrite'} onClick={() => setContractOpen(true)}>
        从合同下单
      </Button>
      <Text type="secondary">权限：{access === 'readonly' ? '只读' : '可写'}</Text>
    </>
  );

  return (
    <PageScaffold
      title="交易控制台"
      subtitle="请购、采购订单与审批队列。状态迁移由后端状态机裁决，页面不本地推进。"
      actions={pageActions}
    >
      {errorText && <Alert type="error" message={errorText} showIcon style={{ marginBottom: 12 }} />}

      <Title level={5} style={{ marginTop: 24 }}>
        审批中心
      </Title>
      <Space style={{ marginBottom: 12 }}>
        <Button
          type={approvalView === 'pending' ? 'primary' : 'default'}
          onClick={() => setApprovalView('pending')}
        >
          待我审批
        </Button>
        <Button
          type={approvalView === 'mine' ? 'primary' : 'default'}
          onClick={() => setApprovalView('mine')}
        >
          我提交
        </Button>
        <Button
          type={approvalView === 'handled' ? 'primary' : 'default'}
          onClick={() => setApprovalView('handled')}
        >
          我处理
        </Button>
        <Text type="secondary">待审批已排除本人提交（四眼原则）</Text>
      </Space>
      <Table<RequisitionDTO>
        rowKey="prNo"
        loading={approvalLoading}
        dataSource={approvalRows}
        pagination={false}
        size="small"
        columns={[
          { title: '单号', dataIndex: 'prNo' },
          { title: '用途', dataIndex: 'purpose' },
          { title: '状态', dataIndex: 'status', render: (s) => <Tag>{safeStateProjection(s)}</Tag> },
          { title: '金额', dataIndex: 'totalAmount', render: (a, r) => formatMoney(a, r.currency) },
          {
            title: '操作',
            key: 'approval-actions',
            render: (_, r) =>
              approvalView === 'pending' ? (
                <Button
                  size="small"
                  type="primary"
                  disabled={access !== 'readwrite'}
                  onClick={() => void advancePr(r, 'APPROVE')}
                >
                  审批通过
                </Button>
              ) : null,
          },
        ]}
      />

      <Title level={5}>请购单</Title>
      <Table<RequisitionDTO>
        rowKey="prNo"
        dataSource={requisitions}
        pagination={false}
        size="small"
        columns={[
          { title: '单号', dataIndex: 'prNo' },
          { title: '用途', dataIndex: 'purpose' },
          { title: '状态', dataIndex: 'status', render: (s) => <Tag>{safeStateProjection(s)}</Tag> },
          { title: '金额', dataIndex: 'totalAmount', render: (a, r) => formatMoney(a, r.currency) },
          {
            title: '操作',
            key: 'actions',
            render: (_, r) => (
              <Space>
                {allowedPrEvents(r.status).map((e) => (
                  <Button
                    key={e.event}
                    size="small"
                    disabled={access !== 'readwrite'}
                    onClick={() => void advancePr(r, e.event)}
                  >
                    {e.label}
                  </Button>
                ))}
                {r.status === 'APPROVED' && (
                  <Button
                    size="small"
                    disabled={access !== 'readwrite'}
                    onClick={() => setSourcingTarget(r)}
                  >
                    发起寻源
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />

      <Title level={5} style={{ marginTop: 24 }}>
        采购订单
      </Title>
      <Table<PurchaseOrderDTO>
        rowKey="poNo"
        dataSource={orders}
        pagination={false}
        size="small"
        columns={[
          { title: '单号', dataIndex: 'poNo' },
          { title: '供应商', dataIndex: 'vendorPartyId' },
          { title: '来源', dataIndex: 'sourceType' },
          { title: '合同', dataIndex: 'contractNo' },
          { title: '状态', dataIndex: 'status', render: (s) => <Tag>{safeStateProjection(s)}</Tag> },
          { title: '金额', dataIndex: 'poAmount', render: (a, r) => formatMoney(a, r.currency) },
          {
            title: '操作',
            key: 'actions',
            render: (_, r) => (
              <Space>
                {allowedPoEvents(r.status).map((e) => (
                  <Button
                    key={e.event}
                    size="small"
                    disabled={access !== 'readwrite'}
                    onClick={() => void advancePo(r, e.event)}
                  >
                    {e.label}
                  </Button>
                ))}
                {canAmend(r) && (
                  <Button
                    size="small"
                    disabled={access !== 'readwrite'}
                    onClick={() => setAmendTarget(r)}
                  >
                    改单
                  </Button>
                )}
                <Button size="small" onClick={() => void openAmendHistory(r.poNo ?? '')}>
                  改单历史
                </Button>
              </Space>
            ),
          },
        ]}
      />

      <Modal
        title="新建请购单"
        open={prOpen}
        width={880}
        onCancel={() => setPrOpen(false)}
        onOk={() => void createPr()}
        okText="创建"
        cancelText="取消"
      >
        <Form form={prForm} layout="vertical" initialValues={{ currency: 'CNY' }}>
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
            <Form.Item label="币种" name="currency" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item label="是否为资产" name="assetFlag" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Space>
          <Space>
            <Form.Item label="用途" name="purpose">
              <Input style={{ width: 260 }} />
            </Form.Item>
            <Form.Item label="收货地址" name="deliveryAddress">
              <Input style={{ width: 260 }} />
            </Form.Item>
            <Form.Item label="预算引用" name="budgetRef">
              <Input />
            </Form.Item>
          </Space>
          <Space>
            <Form.Item
              noStyle
              shouldUpdate={(prev, cur) => prev.assetFlag !== cur.assetFlag}
            >
              {({ getFieldValue }) =>
                getFieldValue('assetFlag') ? (
                  <Form.Item
                    label="资产管理员/收货人 ID（资产类必填）"
                    name="assetReceiverId"
                    rules={[{ required: true, message: '资产类必须指定资产管理员/收货人' }]}
                  >
                    <Input style={{ width: 200 }} />
                  </Form.Item>
                ) : null
              }
            </Form.Item>
            <Form.Item label="补提关联原请购单号" name="originalPrNo">
              <Input style={{ width: 200 }} placeholder="补提时填写，后端校验存在" />
            </Form.Item>
            <Form.Item label="验收标准" name="acceptanceCriteria">
              <Input style={{ width: 280 }} />
            </Form.Item>
          </Space>
          <Space>
            <Form.Item label="请购类型" name="requisitionType" initialValue="STANDARD">
              <Select
                style={{ width: 160 }}
                options={[
                  { value: 'STANDARD', label: '标准请购' },
                  { value: 'PROJECT', label: '项目型请购' },
                  { value: 'MANUAL', label: '人工请购' },
                ]}
              />
            </Form.Item>
            <Form.Item
              noStyle
              shouldUpdate={(prev, cur) => prev.requisitionType !== cur.requisitionType}
            >
              {({ getFieldValue }) =>
                getFieldValue('requisitionType') === 'PROJECT' ? (
                  <Form.Item
                    label="项目编号（PROJECT 必填）"
                    name="projectRef"
                    rules={[{ required: true, message: '项目型请购必须填写项目编号' }]}
                  >
                    <Input style={{ width: 220 }} />
                  </Form.Item>
                ) : null
              }
            </Form.Item>
          </Space>
          <PrLines />
        </Form>
      </Modal>

      <Modal
        title="新建采购订单"
        open={poOpen}
        width={880}
        onCancel={() => setPoOpen(false)}
        onOk={() => void createPo()}
        okText="提交"
        cancelText="取消"
      >
        <Form form={poForm} layout="vertical">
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
            <Form.Item label="税码版本" name="taxCodeVersion">
              <Input />
            </Form.Item>
          </Space>
          <Form.Item label="声明总额（可选）" name="declaredAmount">
            <Input />
          </Form.Item>
          <Form.List name="lines" initialValue={[{}]}>
            {(fields, { add, remove }) => (
              <>
                {fields.map((field) => (
                  <Space key={field.key} align="start">
                    <Form.Item label="物料" name={[field.name, 'itemId']} rules={[{ required: true }]}>
                      <Input />
                    </Form.Item>
                    <Form.Item label="名称" name={[field.name, 'itemName']}>
                      <Input />
                    </Form.Item>
                    <Form.Item label="数量" name={[field.name, 'quantity']} rules={[{ required: true }]}>
                      <Input />
                    </Form.Item>
                    <Form.Item label="净价" name={[field.name, 'netPrice']} rules={[{ required: true }]}>
                      <Input />
                    </Form.Item>
                    <Form.Item label="税率" name={[field.name, 'taxRate']}>
                      <Input />
                    </Form.Item>
                    <Button danger size="small" onClick={() => remove(field.name)}>
                      删除
                    </Button>
                  </Space>
                ))}
                <Button size="small" onClick={() => add({})}>
                  增加订单行
                </Button>
              </>
            )}
          </Form.List>
        </Form>
      </Modal>

      <Modal
        title="从合同下单（价格取合同清单）"
        open={contractOpen}
        width={760}
        onCancel={() => setContractOpen(false)}
        onOk={() => void orderFromContract()}
        okText="下单"
        cancelText="取消"
      >
        <Form form={contractForm} layout="vertical">
          <Space>
            <Form.Item label="组织 ID" name="orgId" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item label="合同号" name="contractNo" rules={[{ required: true }]}>
              <Input placeholder="CT-2026-000001" />
            </Form.Item>
          </Space>
          <Form.List name="lines" initialValue={[{}]}>
            {(fields, { add, remove }) => (
              <>
                {fields.map((field) => (
                  <Space key={field.key} align="start">
                    <Form.Item label="物料" name={[field.name, 'itemId']} rules={[{ required: true }]}>
                      <Input />
                    </Form.Item>
                    <Form.Item label="名称" name={[field.name, 'itemName']}>
                      <Input />
                    </Form.Item>
                    <Form.Item label="数量" name={[field.name, 'quantity']} rules={[{ required: true }]}>
                      <Input />
                    </Form.Item>
                    <Button danger size="small" onClick={() => remove(field.name)}>
                      删除
                    </Button>
                  </Space>
                ))}
                <Button size="small" onClick={() => add({})}>
                  增加订单行
                </Button>
              </>
            )}
          </Form.List>
        </Form>
      </Modal>

      <Modal
        title="订单改单（只能下调）"
        open={amendTarget != null}
        width={880}
        onCancel={() => setAmendTarget(null)}
        onOk={() => void amendPo()}
        okText="提交改单"
        cancelText="取消"
      >
        <Text type="secondary">
          订单：{amendTarget?.poNo}，当前金额：{amendTarget?.poAmount}，原始金额：
          {amendTarget?.originalAmount ?? amendTarget?.poAmount}
        </Text>
        <Form form={amendForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item
            label="改单原因（审批依据，必填）"
            name="reason"
            rules={[{ required: true, message: '请填写改单原因' }]}
          >
            <Input placeholder="如：市场价格下调 / 数量变更" />
          </Form.Item>
          <Form.Item label="税码版本（已下达订单必填）" name="taxCodeVersion">
            <Input />
          </Form.Item>
          <Form.List name="lines" initialValue={[{}]}>
            {(fields, { add, remove }) => (
              <>
                {fields.map((field) => (
                  <Space key={field.key} align="start">
                    <Form.Item label="物料" name={[field.name, 'itemId']} rules={[{ required: true }]}>
                      <Input />
                    </Form.Item>
                    <Form.Item label="名称" name={[field.name, 'itemName']}>
                      <Input />
                    </Form.Item>
                    <Form.Item label="数量" name={[field.name, 'quantity']} rules={[{ required: true }]}>
                      <Input />
                    </Form.Item>
                    <Form.Item label="净价" name={[field.name, 'netPrice']} rules={[{ required: true }]}>
                      <Input />
                    </Form.Item>
                    <Form.Item label="税率" name={[field.name, 'taxRate']}>
                      <Input />
                    </Form.Item>
                    <Button danger size="small" onClick={() => remove(field.name)}>
                      删除
                    </Button>
                  </Space>
                ))}
                <Button size="small" onClick={() => add({})}>
                  增加行
                </Button>
              </>
            )}
          </Form.List>
        </Form>
      </Modal>

      <Card size="small" title="需求池作业（拆分 / 转移 / 改类别 / 申请人确认取消）">
        <Form form={poolForm} layout="inline" style={{ rowGap: 8 }}>
          <Form.Item label="请购单号" name="prNo" rules={[{ required: true }]}>
            <Input style={{ width: 180 }} />
          </Form.Item>
          <Form.Item label="行号" name="lineNo">
            <Input style={{ width: 80 }} />
          </Form.Item>
          <Form.Item label="拆分量" name="quantity">
            <Input style={{ width: 100 }} />
          </Form.Item>
          <Form.Item label="新采购员 ID" name="newBuyerId">
            <Input style={{ width: 130 }} />
          </Form.Item>
          <Form.Item label="采购类别" name="categoryId">
            <Input style={{ width: 130 }} />
          </Form.Item>
          <Form.Item
            label="原采购员 ID"
            name="fromBuyerId"
            rules={[{ required: true, message: '填原采购员' }]}
          >
            <Input style={{ width: 120 }} />
          </Form.Item>
          <Form.Item
            label="接手人 ID"
            name="toBuyerId"
            rules={[{ required: true, message: '填接手人' }]}
          >
            <Input style={{ width: 120 }} />
          </Form.Item>
          <Form.Item label="取消原因" name="reason">
            <Input style={{ width: 200 }} />
          </Form.Item>
          <Form.Item label="申请人已确认" name="requesterConfirmed" initialValue={false}>
            <Select
              style={{ width: 100 }}
              options={[
                { value: false, label: '否' },
                { value: true, label: '是' },
              ]}
            />
          </Form.Item>
        </Form>
        <Space style={{ marginTop: 8 }} wrap>
          <Button onClick={() => void runPoolOp('split')}>拆分需求</Button>
          <Button onClick={() => void runPoolOp('transfer')}>转移采购员</Button>
          <Button onClick={() => void runPoolOp('category')}>改采购类别</Button>
          <Button danger onClick={() => void runPoolOp('cancel')}>
            取消（需申请人确认）
          </Button>
          <Button onClick={() => void runBulkTransfer()}>主管批量转单</Button>
        </Space>
      </Card>

      <Modal
        title={`改单历史：${amendHistory?.poNo ?? ''}`}
        open={amendHistory != null}
        width={880}
        footer={null}
        onCancel={() => setAmendHistory(null)}
      >
        <Table<Record<string, unknown>>
          rowKey={(r) => String(r.id ?? r.amendmentNo)}
          size="small"
          pagination={false}
          dataSource={amendHistory?.rows ?? []}
          locale={{ emptyText: '暂无改单记录' }}
          columns={[
            { title: '序号', dataIndex: 'amendmentNo', width: 70 },
            { title: '改单人', dataIndex: 'amendedBy', width: 100 },
            {
              title: '改单前金额',
              dataIndex: 'beforeAmount',
              render: (v) => String(v ?? '无法确认'),
            },
            {
              title: '改单后金额',
              dataIndex: 'afterAmount',
              render: (v) => String(v ?? '无法确认'),
            },
            {
              title: '行数变化',
              key: 'lines',
              render: (_, r) => `${String(r.beforeLineCount ?? '?')} → ${String(r.afterLineCount ?? '?')}`,
            },
            { title: '原因', dataIndex: 'reason' },
          ]}
        />
      </Modal>

      <Modal
        title="发起寻源"
        open={sourcingTarget != null}
        onCancel={() => setSourcingTarget(null)}
        onOk={() => void startSourcing()}
        okText="创建寻源项目"
        cancelText="取消"
      >
        <Text type="secondary">请购单：{sourcingTarget?.prNo}，预算取请购总额</Text>
        <Form form={sourcingForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item label="品类 ID" name="categoryId" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label="采购员 ID" name="ownerId" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Space>
            <Form.Item label="寻源策略" name="strategy">
              <Input placeholder="RFQ" />
            </Form.Item>
            <Form.Item label="RFx 类型" name="rfxType">
              <Input placeholder="RFQ" />
            </Form.Item>
          </Space>
        </Form>
      </Modal>

      <Modal
        title="请购转采购订单"
        open={convertTarget != null}
        onCancel={() => setConvertTarget(null)}
        onOk={() => void convert()}
        okText="转单"
        cancelText="取消"
      >
        <Text type="secondary">请购单：{convertTarget?.prNo}</Text>
        <Form form={convertForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item label="供应商 partyId" name="vendorPartyId" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label="法人实体 ID" name="legalEntityId" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </PageScaffold>
  );
}

/** 请购行编辑器（至少一行；行合计由后端复算，客户端声明额仅作校验）。 */
function PrLines(): JSX.Element {
  return (
    <Form.List name="lines" initialValue={[{}]}>
      {(fields, { add, remove }) => (
        <>
          {fields.map((field) => (
            <Space key={field.key} align="start">
              <Form.Item label="物料" name={[field.name, 'itemId']} rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item label="名称" name={[field.name, 'itemName']}>
                <Input />
              </Form.Item>
              <Form.Item label="品类" name={[field.name, 'categoryId']}>
                <Input style={{ width: 110 }} />
              </Form.Item>
              <Form.Item label="数量" name={[field.name, 'quantity']} rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item label="单位" name={[field.name, 'unit']}>
                <Input />
              </Form.Item>
              <Form.Item label="净价" name={[field.name, 'netPrice']} rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item label="税率" name={[field.name, 'taxRate']}>
                <Input />
              </Form.Item>
              <Button danger size="small" onClick={() => remove(field.name)}>
                删除
              </Button>
            </Space>
          ))}
          <Button size="small" onClick={() => add({})}>
            增加请购行
          </Button>
        </>
      )}
    </Form.List>
  );
}

/** 改单可用性：非终态且未收货；最终以后端校验为准。 */
function canAmend(po: PurchaseOrderDTO): boolean {
  const amendable = ['DRAFT', 'SUBMITTED', 'APPROVED', 'SENT'];
  return amendable.includes(po.status ?? '') && Number(po.receivedAmount ?? 0) === 0;
}
