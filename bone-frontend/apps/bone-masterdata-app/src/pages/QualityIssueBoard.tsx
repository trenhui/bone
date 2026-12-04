import React, { useCallback, useEffect, useState } from 'react';
import { Card, Form, Input, Modal, Select, Space, Table, Tag } from 'antd';
import { CheckOutlined, CloseOutlined, PlusOutlined } from '@ant-design/icons';
import { PageScaffold, AuthButton } from '@bone/ui';
import { BonePermissionCodes } from '@bone/shared-types';
import { qualityIssueApi } from '../services/api';
import type { QualityIssue } from '../types/governance';
import { useEntityScope } from '../context/EntityScopeContext';
import EntityScopeSelect from '../components/EntityScopeSelect';
import { useMessage } from '../App';

const sevColor = (s: string) => (s === 'HIGH' ? 'red' : s === 'MEDIUM' ? 'orange' : 'blue');
const statusColor = (s: string) =>
  s === 'OPEN' ? 'red' : s === 'FIXED' ? 'orange' : s === 'CLOSED' ? 'green' : 'default';

/** 质量整改工单看板（G11 / UC-T9）：OPEN → FIXED → CLOSED。 */
const QualityIssueBoard: React.FC = () => {
  // 动态 message API（替代静态 import）：跟随 ConfigProvider 主题，且避免静态调用丢失上下文
  const message = useMessage();
  // 模型选择已提升为全局作用域（EntityScopeContext），跨页面共享
  const { entityId } = useEntityScope();
  const [status, setStatus] = useState<string | undefined>();
  const [rows, setRows] = useState<QualityIssue[]>([]);
  const [openCount, setOpenCount] = useState<number>(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async (eid?: string, st?: string) => {
    if (!eid) return;
    try {
      const [list, count] = await Promise.all([
        qualityIssueApi.byEntity(eid, st),
        qualityIssueApi.openCount(eid)
      ]);
      setRows(list.data ?? []);
      setOpenCount(count.data ?? 0);
    } catch {
      message.error('加载质量工单失败');
    }
  }, [message]);

  useEffect(() => {
    if (entityId) void load(entityId, status);
  }, [entityId, status, load]);

  const columns = [
    { title: '描述', dataIndex: 'issueDesc', key: 'd', ellipsis: true },
    { title: '严重度', dataIndex: 'severity', key: 'sev', render: (s: string) => <Tag color={sevColor(s)}>{s}</Tag> },
    { title: '记录ID', dataIndex: 'recordId', key: 'r' },
    { title: '期限', dataIndex: 'dueAt', key: 'due' },
    { title: '状态', dataIndex: 'status', key: 's', render: (s: string) => <Tag color={statusColor(s)}>{s}</Tag> },
    {
      title: '操作',
      key: 'act',
      render: (_: unknown, r: QualityIssue) => (
        <Space>
          {r.status === 'OPEN' && (
            <AuthButton code={BonePermissionCodes.MASTERDATA_QUALITY_WRITE} size="small" icon={<CheckOutlined />} onClick={async () => {
              try {
                await qualityIssueApi.fix(r.id);
                message.success('已标记整改');
                void load(entityId, status);
              } catch {
                message.error('标记整改失败');
              }
            }}>
              整改
            </AuthButton>
          )}
          {r.status === 'FIXED' && (
            <AuthButton code={BonePermissionCodes.MASTERDATA_QUALITY_WRITE} size="small" type="primary" onClick={async () => {
              try {
                await qualityIssueApi.close(r.id);
                message.success('复检通过已关闭');
                void load(entityId, status);
              } catch {
                message.error('关闭工单失败');
              }
            }}>
              关闭
            </AuthButton>
          )}
          {r.status === 'OPEN' && (
            <AuthButton code={BonePermissionCodes.MASTERDATA_QUALITY_WRITE} size="small" icon={<CloseOutlined />} onClick={async () => {
              try {
                await qualityIssueApi.ignore(r.id);
                void load(entityId, status);
              } catch {
                message.error('忽略工单失败');
              }
            }}>
              忽略
            </AuthButton>
          )}
        </Space>
      )
    }
  ];

  return (

    <PageScaffold
      title="质量问题"
    >
      <Card
        title={`质量整改工单（未关闭 ${openCount} 单 · 发布软门禁）`}
        extra={
          <Space>
            {/* 模型来自全局作用域（EntityScopeContext）：与分类 / 治理 / 字段页面共享 */}
            <EntityScopeSelect width={240} />
            <Select
              allowClear
              placeholder="状态"
              style={{ width: 120 }}
              onChange={(v) => setStatus(v)}
              options={['OPEN', 'FIXED', 'CLOSED', 'IGNORED'].map((s) => ({ value: s, label: s }))}
            />
            <AuthButton code={BonePermissionCodes.MASTERDATA_QUALITY_WRITE} type="primary" icon={<PlusOutlined />} disabled={!entityId} onClick={() => setCreateOpen(true)}>
            建工单
            </AuthButton>
          </Space>
        }
      >
        <Table rowKey="id" columns={columns} dataSource={rows} pagination={{ pageSize: 10 }} />

        <Modal
          title="新建整改工单"
          open={createOpen}
          onCancel={() => setCreateOpen(false)}
          destroyOnHidden
          onOk={async () => {
            let v: Record<string, unknown>;
            try {
              v = await form.validateFields();
            } catch {
              return; // 字段级校验错误由 Form.Item 就地展示
            }
            try {
              await qualityIssueApi.create({ ...v, masterDataEntityId: entityId, assigneeId: v.assigneeId ? Number(v.assigneeId) : undefined });
              message.success('工单已创建');
              setCreateOpen(false);
              form.resetFields();
              void load(entityId, status);
            } catch {
              message.error('创建工单失败');
            }
          }}
        >
          <Form form={form} layout="vertical">
            <Form.Item name="issueDesc" label="问题描述" rules={[{ required: true, message: '描述不能为空' }]}>
              <Input.TextArea rows={3} />
            </Form.Item>
            <Form.Item name="severity" label="严重度" initialValue="MEDIUM">
              <Select options={['HIGH', 'MEDIUM', 'LOW'].map((s) => ({ value: s, label: s }))} />
            </Form.Item>
            <Form.Item name="recordId" label="关联记录ID（可空）">
              <Input type="number" />
            </Form.Item>
            <Form.Item name="assigneeId" label="指派处理人ID（可空）">
              <Input type="number" />
            </Form.Item>
          </Form>
        </Modal>
      </Card>
    </PageScaffold>
  
  );
};

export default QualityIssueBoard;
