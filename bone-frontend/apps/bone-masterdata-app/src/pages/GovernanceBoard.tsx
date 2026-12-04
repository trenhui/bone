import React, { useCallback, useEffect, useState } from 'react';
import {
  Button, Card, Col, Form, Input, Modal, Popconfirm, Row, Select, Space, Table, Tabs, Tag
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { PageScaffold, Auth, AuthButton } from '@bone/ui';
import { BonePermissionCodes } from '@bone/shared-types';
import { feedbackApi, driftApi, governanceRoleApi, subscriptionApi } from '../services/api';
import { useEntityScope } from '../context/EntityScopeContext';
import EntityScopeSelect from '../components/EntityScopeSelect';
import type {
  EntitySubscription,
  StewardAssignment,
  ModelDrift,
  DataFeedback,
} from '../types/governance';
import { useMessage } from '../App';

const driftTypeLabel: Record<string, string> = {
  FIELD_ADDED: '字段新增',
  FIELD_REMOVED: '字段删除',
  TYPE_CHANGED: '类型变化',
  NAME_CHANGED: '名称变化'
};

/** 治理看板（G3/G10/G16/G17）：订阅 · 治理角色 · 模型漂移 · 下游反馈，围绕主数据模型维度。 */
const GovernanceBoard: React.FC = () => {
  // 动态 message API（替代静态 import）：跟随 ConfigProvider 主题，且避免静态调用丢失上下文
  const message = useMessage();
  // 模型选择已提升为全局作用域（EntityScopeContext），跨页面共享
  const { entityId } = useEntityScope();
  const [subs, setSubs] = useState<EntitySubscription[]>([]);
  const [roles, setRoles] = useState<StewardAssignment[]>([]);
  const [drifts, setDrifts] = useState<ModelDrift[]>([]);
  const [feedbacks, setFeedbacks] = useState<DataFeedback[]>([]);
  const [roleOpen, setRoleOpen] = useState(false);
  const [roleForm] = Form.useForm();

  const loadAll = useCallback(async (eid?: string) => {
    if (!eid) {
      setSubs([]);
      setRoles([]);
      setDrifts([]);
      setFeedbacks([]);
      return;
    }
    try {
      const [s, r, d, f] = await Promise.all([
        subscriptionApi.byEntity(eid),
        governanceRoleApi.byEntity(eid),
        driftApi.byEntity(eid),
        feedbackApi.byEntity(eid)
      ]);
      setSubs(s.data ?? []);
      setRoles(r.data ?? []);
      setDrifts(d.data ?? []);
      setFeedbacks(f.data ?? []);
    } catch {
      message.error('加载治理数据失败');
    }
  }, [message]);

  useEffect(() => {
    if (entityId) void loadAll(entityId);
  }, [entityId, loadAll]);

  const subCols = [
    { title: '应用ID', dataIndex: 'appId', key: 'appId' },
    { title: '模式', dataIndex: 'subscribeMode', key: 'mode', render: (m: string) => <Tag>{m}</Tag> },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (s: string) => <Tag color={s === 'ACTIVE' ? 'green' : s === 'PENDING' ? 'orange' : 'default'}>{s}</Tag>
    },
    {
      title: '操作',
      key: 'act',
      render: (_: unknown, r: EntitySubscription) => (
        <Space>
          {r.status === 'PENDING' && (
            <AuthButton code={BonePermissionCodes.MASTERDATA_SUBSCRIPTIONS_WRITE} size="small" type="primary" onClick={async () => {
              try {
                await subscriptionApi.approve(r.id);
                message.success('已批准');
                entityId && void loadAll(entityId);
              } catch {
                message.error('批准订阅失败');
              }
            }}>
              批准
            </AuthButton>
          )}
          {r.status === 'ACTIVE' && (
            /* Popconfirm 会对 children 做 cloneElement：用 <Auth> 包外层，不能把内部 Button 换成 AuthButton */
            <Auth code={BonePermissionCodes.MASTERDATA_SUBSCRIPTIONS_WRITE}>
              <Popconfirm title="确认撤销订阅？" onConfirm={async () => {
                try {
                  await subscriptionApi.revoke(r.id);
                  message.success('已撤销');
                  entityId && void loadAll(entityId);
                } catch {
                  message.error('撤销订阅失败');
                }
              }}>
                <Button size="small" danger>撤销</Button>
              </Popconfirm>
            </Auth>
          )}
        </Space>
      )
    }
  ];

  const roleCols = [
    { title: '账号ID', dataIndex: 'accountId', key: 'accountId' },
    {
      title: '角色',
      dataIndex: 'roleType',
      key: 'role',
      render: (t: string) => <Tag color={t === 'OWNER' ? 'gold' : t === 'APPROVER' ? 'purple' : 'blue'}>{t}</Tag>
    },
    {
      title: '操作',
      key: 'act',
      render: (_: unknown, r: StewardAssignment) => (
        /* Popconfirm 会对 children 做 cloneElement：用 <Auth> 包外层，不能把内部 Button 换成 AuthButton */
        <Auth code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE}>
          <Popconfirm title="移除该角色？" onConfirm={async () => {
            try {
              await governanceRoleApi.unassign(r.id);
              message.success('已移除');
              entityId && void loadAll(entityId);
            } catch {
              message.error('移除角色失败');
            }
          }}>
            <Button size="small" danger>移除</Button>
          </Popconfirm>
        </Auth>
      )
    }
  ];

  const driftCols = [
    { title: '类型', dataIndex: 'driftType', key: 't', render: (t: string) => driftTypeLabel[t] ?? t },
    { title: '字段', dataIndex: 'fieldCode', key: 'f' },
    { title: '原值', dataIndex: 'oldValue', key: 'o' },
    { title: '新值', dataIndex: 'newValue', key: 'n' },
    {
      title: '破坏性',
      dataIndex: 'destructive',
      key: 'd',
      render: (v: boolean) => (v ? <Tag color="red">破坏性</Tag> : <Tag>否</Tag>)
    },
    { title: '状态', dataIndex: 'status', key: 's', render: (s: string) => <Tag>{s}</Tag> },
    {
      title: '处置',
      key: 'act',
      render: (_: unknown, r: ModelDrift) =>
        r.status === 'PENDING' ? (
          <Space>
            <AuthButton code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE} size="small" onClick={async () => {
              try {
                await driftApi.handle(r.id, 'SYNCED');
                message.success('已标记同步');
                entityId && void loadAll(entityId);
              } catch {
                message.error('标记同步失败');
              }
            }}>已同步</AuthButton>
            <AuthButton code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE} size="small" onClick={async () => {
              try {
                await driftApi.handle(r.id, 'IGNORED');
                message.success('已忽略');
                entityId && void loadAll(entityId);
              } catch {
                message.error('忽略漂移失败');
              }
            }}>忽略</AuthButton>
            <AuthButton code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE} size="small" danger onClick={async () => {
              try {
                await driftApi.handle(r.id, 'BLOCKED');
                message.success('已阻断');
                entityId && void loadAll(entityId);
              } catch {
                message.error('阻断漂移失败');
              }
            }}>阻断</AuthButton>
          </Space>
        ) : null
    }
  ];

  const fbCols = [
    { title: '类型', dataIndex: 'feedbackType', key: 't', render: (t: string) => <Tag>{t}</Tag> },
    { title: '内容', dataIndex: 'content', key: 'c', ellipsis: true },
    { title: '状态', dataIndex: 'status', key: 's', render: (s: string) => <Tag>{s}</Tag> },
    {
      title: '处理',
      key: 'act',
      render: (_: unknown, r: DataFeedback) => (
        <Space>
          {r.status === 'PENDING' && (
            <AuthButton code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE} size="small" type="primary" onClick={async () => {
              try {
                await feedbackApi.accept(r.id);
                message.success('已受理');
                entityId && void loadAll(entityId);
              } catch {
                message.error('受理反馈失败');
              }
            }}>受理</AuthButton>
          )}
          {r.status !== 'DONE' && r.status !== 'REJECTED' && (
            <AuthButton code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE} size="small" onClick={async () => {
              try {
                await feedbackApi.complete(r.id, '已修正');
                message.success('已完成');
                entityId && void loadAll(entityId);
              } catch {
                message.error('完成反馈失败');
              }
            }}>完成</AuthButton>
          )}
          {r.status === 'PENDING' && (
            <AuthButton code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE} size="small" danger onClick={async () => {
              try {
                await feedbackApi.reject(r.id, '不成立');
                message.success('已驳回');
                entityId && void loadAll(entityId);
              } catch {
                message.error('驳回反馈失败');
              }
            }}>驳回</AuthButton>
          )}
        </Space>
      )
    }
  ];

  return (

    <PageScaffold
      title="治理看板"
    >
      <Card
        extra={
          <Space>
            {/* 模型来自全局作用域（EntityScopeContext）：与分类 / 字段 / 记录页面共享 */}
            <EntityScopeSelect width={260} />
            {entityId && (
              <AuthButton
                code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE}
                onClick={async () => {
                  try {
                    const res = await driftApi.reconcile(entityId);
                    message.success(res.data?.length ? `发现 ${res.data.length} 条漂移（含历史）` : '对账完成，无漂移');
                    void loadAll(entityId);
                  } catch {
                    message.error('模型对账失败');
                  }
                }}
              >
              模型对账
              </AuthButton>
            )}
          </Space>
        }
      >
        <Row gutter={16}>
          <Col span={10}>
            <Card size="small" title="使用说明" style={{ marginBottom: 16 }}>
            输入主数据模型 ID 后可查看该模型的订阅关系、治理角色、模型漂移与下游反馈；
            「模型对账」触发元数据↔主数据结构比对（UC-T10，只检测不自动同步）。
            </Card>
            <AuthButton
              code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE}
              icon={<PlusOutlined />}
              disabled={!entityId}
              onClick={() => setRoleOpen(true)}
              style={{ marginBottom: 16 }}
            >
            指派治理角色
            </AuthButton>
          </Col>
        </Row>

        <Tabs
          items={[
            { key: 'subs', label: `消费订阅 (${subs.length})`, children: <Table rowKey="id" size="small" columns={subCols} dataSource={subs} pagination={false} /> },
            { key: 'roles', label: `治理角色 (${roles.length})`, children: <Table rowKey="id" size="small" columns={roleCols} dataSource={roles} pagination={false} /> },
            { key: 'drifts', label: `模型漂移 (${drifts.length})`, children: <Table rowKey="id" size="small" columns={driftCols} dataSource={drifts} pagination={false} /> },
            { key: 'feedbacks', label: `下游反馈 (${feedbacks.length})`, children: <Table rowKey="id" size="small" columns={fbCols} dataSource={feedbacks} pagination={false} /> }
          ]}
        />

        <Modal
          title="指派治理角色"
          open={roleOpen}
          onCancel={() => setRoleOpen(false)}
          destroyOnHidden
          onOk={async () => {
            let v: Record<string, unknown>;
            try {
              v = await roleForm.validateFields();
            } catch {
              return; // 字段级校验错误由 Form.Item 就地展示
            }
            try {
            // entityId 必非空：入口按钮 disabled={!entityId}；
            // accountId 走 string：后端为 Long，全平台 Long→JSON string（雪花 ID 超 JS Number 安全上限，
            // 以 number 传递会被静默截断），governanceRoleApi.assign 的契约类型即为 string。
              await governanceRoleApi.assign({
                roleType: v.roleType as string,
                masterDataEntityId: entityId!,
                accountId: String(v.accountId)
              });
              message.success('已指派');
              setRoleOpen(false);
              roleForm.resetFields();
              void loadAll(entityId);
            } catch {
              message.error('指派治理角色失败');
            }
          }}
        >
          <Form form={roleForm} layout="vertical">
            <Form.Item name="accountId" label="IAM 账号ID" rules={[{ required: true, message: '账号ID不能为空' }]}>
              <Input type="number" />
            </Form.Item>
            <Form.Item name="roleType" label="角色" rules={[{ required: true }]} initialValue="STEWARD">
              <Select options={[
                { value: 'OWNER', label: 'OWNER 数据责任人' },
                { value: 'STEWARD', label: 'STEWARD 数据管家' },
                { value: 'APPROVER', label: 'APPROVER 审批人' }
              ]} />
            </Form.Item>
          </Form>
        </Modal>
      </Card>
    </PageScaffold>
  
  );
};

export default GovernanceBoard;
