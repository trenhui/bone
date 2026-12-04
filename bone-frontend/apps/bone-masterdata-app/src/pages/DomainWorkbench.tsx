import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  Modal,
  Popconfirm,
  Progress,
  Row,
  Select,
  Space,
  Statistic,
  Steps,
  Table,
  Tabs,
  Tag,
} from 'antd';
import {
  AuditOutlined,
  CloudUploadOutlined,
  DatabaseOutlined,
  ReconciliationOutlined,
  ReloadOutlined,
  RocketOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { PageScaffold, Auth, AuthButton } from '@bone/ui';
import { BonePermissionCodes } from '@bone/shared-types';
import { useNavigate } from 'react-router-dom';
import type { MasterDataField, QualityCheck } from '../types';
import type {
  StewardAssignment,
  EntitySubscription,
  QualityIssue,
  ModelDrift,
  DataFeedback,
} from '../types/governance';
import {
  dataQualityRuleApi,
  driftApi,
  feedbackApi,
  governanceRoleApi,
  masterDataFieldApi,
  masterDataRecordApi,
  qualityCheckApi,
  qualityIssueApi,
  subscriptionApi,
} from '../services/api';
import { useEntityScope } from '../context/EntityScopeContext';
import EntityScopeSelect from '../components/EntityScopeSelect';
import { useMessage } from '../App';
import { normalizeTotal } from '@bone/shared-utils';

const driftTypeLabel: Record<string, string> = {
  FIELD_ADDED: '字段新增',
  FIELD_REMOVED: '字段删除',
  TYPE_CHANGED: '类型变化',
  NAME_CHANGED: '名称变化'
};

const statusColor = (s: string) =>
  s === 'ACTIVE' || s === 'PUBLISHED' || s === 'COMPLETED' || s === 'DONE' || s === 'CLOSED'
    ? 'green'
    : s === 'PENDING' || s === 'OPEN' || s === 'RUNNING'
      ? 'orange'
      : s === 'FAILED' || s === 'REJECTED'
        ? 'red'
        : 'default';

/** 端到端六步流程（UC-MD 全链路），按当前域的治理数据推导所处阶段。 */
const FLOW_STEPS = [
  { title: '建模定义', desc: '创建/实例化主数据模型', target: '/entities' },
  { title: '治理配置', desc: '任命 Owner/Steward · 订阅审批', target: '#governance' },
  { title: '数据采集', desc: '录入 / Excel 导入 / 集成接入', target: '/records' },
  { title: '质量检核', desc: '规则质检 → 整改工单闭环', target: '#quality' },
  { title: '审批发布', desc: '六态状态机 · SoD 审批', target: '/records' },
  { title: '分发消费', desc: '订阅生效 · 变更事件下发', target: '#subs' }
];

/**
 * 主数据域工作台（G7 域视图 · UC-MD 串联）：
 * 选中一个主数据域后，概览指标 + 六步流程导航 + 治理/质量/订阅/漂移/反馈一站式处置。
 */
const DomainWorkbench: React.FC = () => {
  const message = useMessage();
  const navigate = useNavigate();
  // 模型（域）选择已提升为全局作用域（EntityScopeContext），跨页面共享
  const { entityId, currentEntity } = useEntityScope();
  const [loading, setLoading] = useState(false);

  const [recordTotal, setRecordTotal] = useState(0);
  const [publishedTotal, setPublishedTotal] = useState(0);
  const [fields, setFields] = useState<MasterDataField[]>([]);
  const [checks, setChecks] = useState<QualityCheck[]>([]);
  const [issues, setIssues] = useState<QualityIssue[]>([]);
  const [openIssues, setOpenIssues] = useState(0);
  const [subs, setSubs] = useState<EntitySubscription[]>([]);
  const [roles, setRoles] = useState<StewardAssignment[]>([]);
  const [drifts, setDrifts] = useState<ModelDrift[]>([]);
  const [feedbacks, setFeedbacks] = useState<DataFeedback[]>([]);
  const [roleOpen, setRoleOpen] = useState(false);
  const [roleForm] = Form.useForm();

  const loadDomain = useCallback(async (eid: string) => {
    setLoading(true);
    try {
      const [rec, pub, fld, chk, iss, cnt, sub, role, drf, fb] = await Promise.all([
        masterDataRecordApi.page({ masterDataEntityId: eid, page: 1, size: 1 }),
        masterDataRecordApi.page({ masterDataEntityId: eid, page: 1, size: 1, status: 'PUBLISHED' }),
        masterDataFieldApi.listByEntityId(eid),
        qualityCheckApi.list({ masterDataEntityId: eid }),
        qualityIssueApi.byEntity(eid),
        qualityIssueApi.openCount(eid),
        subscriptionApi.byEntity(eid),
        governanceRoleApi.byEntity(eid),
        driftApi.byEntity(eid),
        feedbackApi.byEntity(eid)
      ]);
      setRecordTotal(normalizeTotal(rec.data?.total));
      setPublishedTotal(normalizeTotal(pub.data?.total));
      setFields(fld.data ?? []);
      setChecks(chk.data ?? []);
      setIssues(iss.data ?? []);
      setOpenIssues(cnt.data ?? 0);
      setSubs(sub.data ?? []);
      setRoles(role.data ?? []);
      setDrifts(drf.data ?? []);
      setFeedbacks(fb.data ?? []);
    } catch {
      message.error('加载域数据失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    if (entityId) void loadDomain(entityId);
  }, [entityId, loadDomain]);

  const latestCheck = useMemo(() => {
    const done = checks.filter((c) => c.status === 'COMPLETED' && (c.totalRecords ?? 0) > 0);
    if (done.length === 0) return undefined;
    return [...done].sort((a, b) => (b.startedAt > a.startedAt ? 1 : -1))[0];
  }, [checks]);

  const passRate = useMemo(() => {
    if (!latestCheck || !latestCheck.totalRecords) return undefined;
    return Math.round(((latestCheck.passedRecords ?? 0) / latestCheck.totalRecords) * 100);
  }, [latestCheck]);

  const activeSubs = subs.filter((s) => s.status === 'ACTIVE').length;
  const pendingDrifts = drifts.filter((d) => d.status === 'PENDING').length;
  const pendingFeedbacks = feedbacks.filter((f) => f.status === 'PENDING').length;

  const currentStep = useMemo(() => {
    if (fields.length === 0) return 0;
    if (roles.length === 0) return 1;
    if (recordTotal === 0) return 2;
    if (!latestCheck) return 3;
    if (publishedTotal === 0) return 4;
    return 5;
  }, [fields.length, roles.length, recordTotal, latestCheck, publishedTotal]);

  const handleRunCheck = async () => {
    if (!entityId) return;
    try {
      const res = await dataQualityRuleApi.executeCheck(entityId);
      if (res.code === 200) {
        message.success(`质检已完成，任务 ID：${res.data}`);
        void loadDomain(entityId);
      } else {
        message.error(res.message);
      }
    } catch {
      message.error('执行质检失败');
    }
  };

  const handleReconcile = async () => {
    if (!entityId) return;
    try {
      const res = await driftApi.reconcile(entityId);
      message.success(res.data?.length ? `发现 ${res.data.length} 条漂移（含历史）` : '对账完成，无漂移');
      void loadDomain(entityId);
    } catch {
      message.error('模型对账失败');
    }
  };

  const statCards = [
    { title: '记录总数', value: recordTotal, icon: <DatabaseOutlined />, color: '#185FA5', suffix: `（已发布 ${publishedTotal}）` },
    {
      title: '最新质检合规率',
      value: passRate ?? '-',
      icon: <SafetyCertificateOutlined />,
      color: passRate === undefined ? '#888780' : passRate >= 98 ? '#0F6E56' : passRate >= 90 ? '#854F0B' : '#A32D2D',
      suffix: '%'
    },
    { title: '未关闭工单', value: openIssues, icon: <AuditOutlined />, color: openIssues > 0 ? '#A32D2D' : '#0F6E56' },
    { title: '生效订阅', value: activeSubs, icon: <CloudUploadOutlined />, color: '#534AB7' },
    { title: '待处理漂移', value: pendingDrifts, icon: <ReconciliationOutlined />, color: pendingDrifts > 0 ? '#854F0B' : '#0F6E56' },
    { title: '待处理反馈', value: pendingFeedbacks, icon: <TeamOutlined />, color: pendingFeedbacks > 0 ? '#854F0B' : '#0F6E56' }
  ];

  const roleCols = [
    { title: '账号ID', dataIndex: 'accountId', key: 'accountId' },
    {
      title: '角色',
      dataIndex: 'roleType',
      key: 'role',
      render: (t: string) => (
        <Tag color={t === 'OWNER' ? 'gold' : t === 'APPROVER' ? 'purple' : 'blue'}>
          {t === 'OWNER' ? 'OWNER 数据责任人' : t === 'APPROVER' ? 'APPROVER 审批人' : 'STEWARD 数据管家'}
        </Tag>
      )
    },
    {
      title: '操作',
      key: 'act',
      render: (_: unknown, r: StewardAssignment) => (
        /* Popconfirm 会对 children 做 cloneElement：用 <Auth> 包外层，不能把内部 Button 换成 AuthButton */
        <Auth code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE}>
          <Popconfirm
            title="移除该角色？"
            onConfirm={async () => {
              try {
                await governanceRoleApi.unassign(r.id);
                message.success('已移除');
                if (entityId) void loadDomain(entityId);
              } catch {
                message.error('移除角色失败');
              }
            }}
          >
            <Button size="small" danger>移除</Button>
          </Popconfirm>
        </Auth>
      )
    }
  ];

  const subCols = [
    { title: '应用ID', dataIndex: 'appId', key: 'appId' },
    {
      title: '模式',
      dataIndex: 'subscribeMode',
      key: 'mode',
      render: (m: string) => <Tag color={m === 'EVENT' ? 'geekblue' : 'cyan'}>{m === 'EVENT' ? 'EVENT 变更事件' : 'READ 只读取数'}</Tag>
    },
    { title: '状态', dataIndex: 'status', key: 'status', render: (s: string) => <Tag color={statusColor(s)}>{s}</Tag> },
    {
      title: '操作',
      key: 'act',
      render: (_: unknown, r: EntitySubscription) => (
        <Space>
          {r.status === 'PENDING' && (
            <AuthButton
              size="small"
              type="primary"
              code={BonePermissionCodes.MASTERDATA_SUBSCRIPTIONS_WRITE}
              onClick={async () => {
                try {
                  await subscriptionApi.approve(r.id);
                  message.success('已批准订阅');
                  if (entityId) void loadDomain(entityId);
                } catch {
                  message.error('批准订阅失败');
                }
              }}
            >
              批准
            </AuthButton>
          )}
          {r.status === 'ACTIVE' && (
            /* Popconfirm 会对 children 做 cloneElement：用 <Auth> 包外层，不能把内部 Button 换成 AuthButton */
            <Auth code={BonePermissionCodes.MASTERDATA_SUBSCRIPTIONS_WRITE}>
              <Popconfirm
                title="确认撤销订阅？"
                onConfirm={async () => {
                  try {
                    await subscriptionApi.revoke(r.id);
                    message.success('已撤销');
                    if (entityId) void loadDomain(entityId);
                  } catch {
                    message.error('撤销订阅失败');
                  }
                }}
              >
                <Button size="small" danger>撤销</Button>
              </Popconfirm>
            </Auth>
          )}
        </Space>
      )
    }
  ];

  const checkCols = [
    { title: '任务ID', dataIndex: 'id', key: 'id', width: 90 },
    { title: '开始时间', dataIndex: 'startedAt', key: 'startedAt' },
    { title: '结束时间', dataIndex: 'endedAt', key: 'endedAt', render: (v: string) => v ?? '-' },
    {
      title: '参检/通过/失败',
      key: 'num',
      render: (_: unknown, r: QualityCheck) => `${r.totalRecords ?? 0} / ${r.passedRecords ?? 0} / ${r.failedRecords ?? 0}`
    },
    {
      title: '合规率',
      key: 'rate',
      width: 180,
      render: (_: unknown, r: QualityCheck) => {
        if (!r.totalRecords) return '-';
        const rate = Math.round(((r.passedRecords ?? 0) / r.totalRecords) * 100);
        return <Progress percent={rate} size="small" status={rate >= 98 ? 'success' : rate >= 90 ? 'normal' : 'exception'} />;
      }
    },
    { title: '状态', dataIndex: 'status', key: 'status', render: (s: string) => <Tag color={statusColor(s)}>{s}</Tag> }
  ];

  const issueCols = [
    { title: '描述', dataIndex: 'issueDesc', key: 'd', ellipsis: true },
    {
      title: '严重度',
      dataIndex: 'severity',
      key: 'sev',
      render: (s: string) => <Tag color={s === 'HIGH' ? 'red' : s === 'MEDIUM' ? 'orange' : 'blue'}>{s}</Tag>
    },
    { title: '记录ID', dataIndex: 'recordId', key: 'r', render: (v: number) => v ?? '-' },
    {
      title: '状态',
      dataIndex: 'status',
      key: 's',
      render: (s: string) => <Tag color={statusColor(s)}>{s}</Tag>
    },
    {
      title: '操作',
      key: 'act',
      render: (_: unknown, r: QualityIssue) => (
        <Space>
          {r.status === 'OPEN' && (
            <AuthButton
              size="small"
              code={BonePermissionCodes.MASTERDATA_QUALITY_WRITE}
              onClick={async () => {
                try {
                  await qualityIssueApi.fix(r.id);
                  message.success('已标记整改');
                  if (entityId) void loadDomain(entityId);
                } catch {
                  message.error('标记整改失败');
                }
              }}
            >
              整改
            </AuthButton>
          )}
          {r.status === 'FIXED' && (
            <AuthButton
              size="small"
              type="primary"
              code={BonePermissionCodes.MASTERDATA_QUALITY_WRITE}
              onClick={async () => {
                try {
                  await qualityIssueApi.close(r.id);
                  message.success('复检通过已关闭');
                  if (entityId) void loadDomain(entityId);
                } catch {
                  message.error('关闭工单失败');
                }
              }}
            >
              关闭
            </AuthButton>
          )}
          {r.status === 'OPEN' && (
            <AuthButton
              size="small"
              danger
              code={BonePermissionCodes.MASTERDATA_QUALITY_WRITE}
              onClick={async () => {
                try {
                  await qualityIssueApi.ignore(r.id);
                  if (entityId) void loadDomain(entityId);
                } catch {
                  message.error('忽略工单失败');
                }
              }}
            >
              忽略
            </AuthButton>
          )}
        </Space>
      )
    }
  ];

  const driftCols = [
    { title: '类型', dataIndex: 'driftType', key: 't', render: (t: string) => driftTypeLabel[t] ?? t },
    { title: '字段', dataIndex: 'fieldCode', key: 'f' },
    { title: '原值', dataIndex: 'oldValue', key: 'o', ellipsis: true },
    { title: '新值', dataIndex: 'newValue', key: 'n', ellipsis: true },
    {
      title: '破坏性',
      dataIndex: 'destructive',
      key: 'd',
      render: (v: boolean) => (v ? <Tag color="red">破坏性</Tag> : <Tag>否</Tag>)
    },
    { title: '状态', dataIndex: 'status', key: 's', render: (s: string) => <Tag color={statusColor(s)}>{s}</Tag> },
    {
      title: '处置',
      key: 'act',
      render: (_: unknown, r: ModelDrift) =>
        r.status === 'PENDING' ? (
          <Space>
            <AuthButton
              size="small"
              code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE}
              onClick={async () => {
                try {
                  await driftApi.handle(r.id, 'SYNCED');
                  message.success('已标记同步');
                  if (entityId) void loadDomain(entityId);
                } catch {
                  message.error('标记同步失败');
                }
              }}
            >
              同步
            </AuthButton>
            <AuthButton
              size="small"
              code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE}
              onClick={async () => {
                try {
                  await driftApi.handle(r.id, 'IGNORED');
                  message.success('已忽略');
                  if (entityId) void loadDomain(entityId);
                } catch {
                  message.error('忽略漂移失败');
                }
              }}
            >
              忽略
            </AuthButton>
          </Space>
        ) : null
    }
  ];

  const feedbackCols = [
    { title: '类型', dataIndex: 'feedbackType', key: 't', render: (t: string) => <Tag>{t}</Tag> },
    { title: '内容', dataIndex: 'content', key: 'c', ellipsis: true },
    { title: '状态', dataIndex: 'status', key: 's', render: (s: string) => <Tag color={statusColor(s)}>{s}</Tag> },
    {
      title: '处理',
      key: 'act',
      render: (_: unknown, r: DataFeedback) => (
        <Space>
          {r.status === 'PENDING' && (
            <AuthButton
              size="small"
              type="primary"
              code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE}
              onClick={async () => {
                try {
                  await feedbackApi.accept(r.id);
                  message.success('已受理');
                  if (entityId) void loadDomain(entityId);
                } catch {
                  message.error('受理反馈失败');
                }
              }}
            >
              受理
            </AuthButton>
          )}
          {r.status !== 'DONE' && r.status !== 'REJECTED' && (
            <AuthButton
              size="small"
              code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE}
              onClick={async () => {
                try {
                  await feedbackApi.complete(r.id, '已修正');
                  message.success('反馈已完成');
                  if (entityId) void loadDomain(entityId);
                } catch {
                  message.error('完成反馈失败');
                }
              }}
            >
              完成
            </AuthButton>
          )}
          {r.status === 'PENDING' && (
            <AuthButton
              size="small"
              danger
              code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE}
              onClick={async () => {
                try {
                  await feedbackApi.reject(r.id, '不成立');
                  message.success('已驳回');
                  if (entityId) void loadDomain(entityId);
                } catch {
                  message.error('驳回反馈失败');
                }
              }}
            >
              驳回
            </AuthButton>
          )}
        </Space>
      )
    }
  ];

  return (

    <PageScaffold
      title="域工作台"
    >
      <div style={{ padding: 24 }}>
        {/* 页头 */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 20, fontWeight: 500, color: 'rgba(0,0,0,0.88)' }}>主数据域工作台</div>
          <div style={{ marginTop: 4, color: 'rgba(0,0,0,0.55)' }}>
          建模 → 治理 → 采集 → 质检 → 审批发布 → 分发：选中一个主数据域，一站式处置全生命周期治理事务
          </div>
        </div>

        {/* 域选择 + 全局动作 */}
        <Card style={{ marginBottom: 16 }} styles={{ body: { padding: '16px 24px' } }}>
          <Space size="middle" wrap>
            <EntityScopeSelect width={320} />
            {currentEntity && <Tag color={currentEntity.status === 'PUBLISHED' ? 'green' : 'blue'}>{currentEntity.status}</Tag>}
            <AuthButton code={BonePermissionCodes.MASTERDATA_QUALITY_WRITE} icon={<RocketOutlined />} disabled={!entityId} onClick={() => void handleRunCheck()}>
            执行质检
            </AuthButton>
            <AuthButton code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE} icon={<ReconciliationOutlined />} disabled={!entityId} onClick={() => void handleReconcile()}>
            模型对账
            </AuthButton>
            <Button icon={<ReloadOutlined />} disabled={!entityId} onClick={() => entityId && void loadDomain(entityId)}>
            刷新
            </Button>
          </Space>
        </Card>

        {!entityId ? (
          <Card>
            <div style={{ textAlign: 'center', padding: '48px 0', color: 'rgba(0,0,0,0.45)' }}>
              <DatabaseOutlined style={{ fontSize: 48, marginBottom: 16 }} />
              <div>请先在上方选择一个主数据域，加载治理概览</div>
            </div>
          </Card>
        ) : (
          <>
            {/* 六步流程导航 */}
            <Card title="主数据全生命周期流程" style={{ marginBottom: 16 }} loading={loading}>
              <Steps
                current={currentStep}
                items={FLOW_STEPS.map((s, i) => ({
                  title: s.title,
                  description: (
                    <a
                      onClick={() => {
                        if (s.target.startsWith('#')) {
                          message.info(`请在下方「${i === 1 ? '治理角色' : i === 3 ? '质量检查' : '消费订阅'}」页签处置`);
                        } else {
                          navigate(s.target);
                        }
                      }}
                    >
                      {s.desc}
                    </a>
                  )
                }))}
              />
            </Card>

            {/* 概览指标 */}
            <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
              {statCards.map((c) => (
                <Col key={c.title} xs={12} sm={8} lg={4}>
                  <Card styles={{ body: { padding: '16px 20px' } }}>
                    <Space direction="vertical" size={2} style={{ width: '100%' }}>
                      <Space size={8}>
                        <span style={{ fontSize: 18, color: c.color }}>{c.icon}</span>
                        <span style={{ color: 'rgba(0,0,0,0.55)', fontSize: 13 }}>{c.title}</span>
                      </Space>
                      <Statistic value={c.value} suffix={c.suffix} valueStyle={{ fontSize: 24, color: c.color }} />
                    </Space>
                  </Card>
                </Col>
              ))}
            </Row>

            {/* 域详情页签 */}
            <Card>
              <Tabs
                items={[
                  {
                    key: 'fields',
                    label: `结构字段 (${fields.length})`,
                    children: (
                      <Descriptions column={2} size="small" bordered>
                        {fields.map((f) => (
                          <Descriptions.Item key={f.id} label={`${f.name}${f.code ? `（${f.code}）` : ''}`}>
                            <Space size={6}>
                              <Tag>{f.type}</Tag>
                              {f.required && <Tag color="red">必填</Tag>}
                              {f.length ? <span style={{ color: 'rgba(0,0,0,0.45)' }}>长度 {f.length}</span> : null}
                            </Space>
                          </Descriptions.Item>
                        ))}
                        {fields.length === 0 && (
                          <Descriptions.Item label="暂无字段" span={2}>
                          先到「主数据模型 → 字段管理」定义结构
                          </Descriptions.Item>
                        )}
                      </Descriptions>
                    )
                  },
                  {
                    key: 'roles',
                    label: `治理角色 (${roles.length})`,
                    children: (
                      <>
                        <AuthButton
                          type="primary"
                          ghost
                          icon={<TeamOutlined />}
                          style={{ marginBottom: 12 }}
                          code={BonePermissionCodes.MASTERDATA_GOVERNANCE_WRITE}
                          onClick={() => setRoleOpen(true)}
                        >
                        指派治理角色
                        </AuthButton>
                        <Table rowKey="id" size="small" columns={roleCols} dataSource={roles} pagination={false} />
                      </>
                    )
                  },
                  {
                    key: 'subs',
                    label: `消费订阅 (${subs.length})`,
                    children: <Table rowKey="id" size="small" columns={subCols} dataSource={subs} pagination={false} />
                  },
                  {
                    key: 'quality',
                    label: `质量检查 (${checks.length})`,
                    children: <Table rowKey="id" size="small" columns={checkCols} dataSource={checks} pagination={{ pageSize: 8 }} />
                  },
                  {
                    key: 'issues',
                    label: `整改工单 (${issues.length})`,
                    children: <Table rowKey="id" size="small" columns={issueCols} dataSource={issues} pagination={{ pageSize: 8 }} />
                  },
                  {
                    key: 'drifts',
                    label: `模型漂移 (${drifts.length})`,
                    children: (
                      <>
                        <div style={{ marginBottom: 12, color: 'rgba(0,0,0,0.45)' }}>
                        元数据↔主数据结构持续对账（UC-T10）：只检测不自动同步，破坏性变更须人工裁决
                        </div>
                        <Table rowKey="id" size="small" columns={driftCols} dataSource={drifts} pagination={false} />
                      </>
                    )
                  },
                  {
                    key: 'feedbacks',
                    label: `下游反馈 (${feedbacks.length})`,
                    children: <Table rowKey="id" size="small" columns={feedbackCols} dataSource={feedbacks} pagination={false} />
                  }
                ]}
              />
            </Card>
          </>
        )}

        {/* 指派治理角色 */}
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
              if (entityId) void loadDomain(entityId);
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
              <Select
                options={[
                  { value: 'OWNER', label: 'OWNER 数据责任人' },
                  { value: 'STEWARD', label: 'STEWARD 数据管家' },
                  { value: 'APPROVER', label: 'APPROVER 审批人' }
                ]}
              />
            </Form.Item>
          </Form>
        </Modal>
      </div>
    </PageScaffold>
  
  );
};

export default DomainWorkbench;
