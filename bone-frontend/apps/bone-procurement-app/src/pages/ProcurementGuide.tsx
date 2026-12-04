import { PageScaffold } from '@bone/ui';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Collapse,
  Segmented,
  Space,
  Steps,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import {
  CAPABILITY_TEXT,
  CHANGE_NOTES,
  FAQ_ITEMS,
  GUIDE_STEPS,
  ROLE_LABELS,
  SLA_LEVELS,
  TICKET_TEMPLATE,
  stateTransitionRules,
  stepsForRole,
  type Capability,
  type RoleKey,
} from './procurementGuideData';
import { useMessage } from '../App';

const { Text, Paragraph } = Typography;

const CAPABILITY_COLOR: Record<Capability, string> = {
  ready: 'green',
  partial: 'orange',
  unavailable: 'default',
};

/**
 * 采购流程指引：把「端到端流程 + 角色分工 + 任务式帮助 + 规则前置」做成常驻入口。
 * 流程组织参考 2017 采购平台操作培训材料；所有系统入口按当前真实能力标注，
 * 未接入环节明确显示「未接入」，不提供指向不存在页面的链接。
 */
const ProcurementGuide: React.FC = (): JSX.Element => {
  const message = useMessage();
  const [role, setRole] = useState<RoleKey | 'all'>('all');
  const [selectedKey, setSelectedKey] = useState(GUIDE_STEPS[0].key);

  const copyTicket = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(TICKET_TEMPLATE);
      message.success('工单模板已复制，补充单据号与截图后提交');
    } catch {
      message.error('复制失败，请手动选择下方的工单模板文本');
    }
  };

  const visible = useMemo(() => stepsForRole(role), [role]);
  const selected = visible.find((s) => s.key === selectedKey) ?? visible[0];

  const roleOptions = useMemo(
    () => [
      { label: '全部角色', value: 'all' as const },
      ...(Object.keys(ROLE_LABELS) as RoleKey[]).map((key) => ({
        label: ROLE_LABELS[key],
        value: key,
      })),
    ],
    [],
  );

  return (

    <PageScaffold
      title="流程指引"
      subtitle="从需求到付款，按角色找到当前系统的真实入口；未接入环节不作可用承诺。"
    >
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>
        <Card title="按角色查看" size="small" style={{ marginBottom: 16 }}>
          <Segmented
            options={roleOptions}
            value={role}
            onChange={(value) => setRole(value as RoleKey | 'all')}
          />
          <div style={{ marginTop: 12 }}>
            <Text type="secondary">
            当前视角：{role === 'all' ? '全部角色' : ROLE_LABELS[role]} · 可见环节 {visible.length}
            </Text>
          </div>
        </Card>

        <Card title="端到端流程" size="small" style={{ marginBottom: 16 }}>
          <Steps
            items={visible.map((step) => ({
              key: step.key,
              title: step.title,
              description: (
                <Space size={4} wrap>
                  <Tag color={CAPABILITY_COLOR[step.capability]}>{CAPABILITY_TEXT[step.capability]}</Tag>
                  <Text type="secondary">{step.owner.map((r) => ROLE_LABELS[r]).join(' / ')}</Text>
                </Space>
              ),
            }))}
            onChange={(current) => setSelectedKey(visible[current].key)}
          />
        </Card>

        <Card title={`环节详情 · ${selected.title}`} size="small" style={{ marginBottom: 16 }}>
          <Space direction="vertical" style={{ width: '100%' }} size="middle">
            <Space wrap>
              <Tag color={CAPABILITY_COLOR[selected.capability]}>{CAPABILITY_TEXT[selected.capability]}</Tag>
              <Text type="secondary">责任人：{selected.owner.map((r) => ROLE_LABELS[r]).join(' / ')}</Text>
            </Space>
            <Paragraph>{selected.summary}</Paragraph>

            <div>
              <Text strong>系统入口：</Text>{' '}
              {selected.route ? (
                <Space wrap>
                  <Link to={selected.route}>前往{selected.title}</Link>
                  {selected.extraRoute ? <Link to={selected.extraRoute}>查看风险与绩效</Link> : null}
                </Space>
              ) : (
                <Text type="secondary">当前无可操作入口（未接入）</Text>
              )}
            </div>

            <div>
              <Text strong>操作要点：</Text>
              <ul>
                {selected.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </div>

            <div>
              <Text strong>规则与边界：</Text>
              <ul>
                {selected.rules.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
            </div>

            {selected.stateRules ? (
              <div>
                <Text strong>状态 → 允许动作（取自当前前端投影，后端仍为最终裁决）：</Text>
                <ul>
                  {stateTransitionRules(selected.stateRules).map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {selected.benchmark ? (
              <Alert type="info" showIcon message="培训材料对标（非当前系统能力）" description={selected.benchmark} />
            ) : null}
          </Space>
        </Card>

        <Card title="帮助与运营" size="small" style={{ marginBottom: 16 }}>
          <Tabs
            items={[
              {
                key: 'faq',
                label: '常见问题',
                children: (
                  <Collapse
                    items={FAQ_ITEMS.map((item) => ({
                      key: item.question,
                      label: item.question,
                      children: (
                        <div>
                          {item.answer}
                          {item.route ? (
                            <div style={{ marginTop: 8 }}>
                              <Link to={item.route}>前往对应页面</Link>
                            </div>
                          ) : null}
                        </div>
                      ),
                    }))}
                  />
                ),
              },
              {
                key: 'ticket',
                label: '工单与 SLA',
                children: (
                  <Space direction="vertical" style={{ width: '100%' }} size="middle">
                    <Alert
                      type="info"
                      showIcon
                      message="先定级，再提单"
                      description="定级决定响应时限；缺工单必填要素会被退回补充，反而更慢。"
                    />
                    <Table
                      size="small"
                      rowKey="level"
                      dataSource={SLA_LEVELS}
                      pagination={false}
                      columns={[
                        { title: '等级', dataIndex: 'level', width: 70 },
                        { title: '类型', dataIndex: 'name', width: 110 },
                        { title: '典型场景', dataIndex: 'example' },
                        { title: '响应/规避', dataIndex: 'response' },
                        { title: '用户侧处置', dataIndex: 'workaround' },
                      ]}
                    />
                    <div>
                      <Space style={{ marginBottom: 8 }}>
                        <Text strong>工单模板（复制后补全）</Text>
                        <Button size="small" onClick={() => void copyTicket()}>
                        复制模板
                        </Button>
                      </Space>
                      <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{TICKET_TEMPLATE}</pre>
                    </div>
                  </Space>
                ),
              },
              {
                key: 'changes',
                label: '变更点说明',
                children: (
                  <Table
                    size="small"
                    rowKey="area"
                    dataSource={CHANGE_NOTES}
                    pagination={false}
                    columns={[
                      { title: '环节', dataIndex: 'area', width: 100 },
                      { title: '操作无变化', dataIndex: 'noChange' },
                      { title: '变化点', dataIndex: 'change' },
                    ]}
                  />
                ),
              },
            ]}
          />
        </Card>

        <Alert
          type="warning"
          showIcon
          message="能力状态以系统实际入口为准"
          description="问题反馈请附单据号、角色与截图。403 表示无权限访问该入口，404 表示能力未启用或数据不存在；系统不把降级显示成成功。"
        />
      </div>
    </PageScaffold>
  
  );
};

export default ProcurementGuide;
