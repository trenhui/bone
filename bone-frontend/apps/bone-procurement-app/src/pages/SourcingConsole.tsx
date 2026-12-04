import { PageScaffold } from '@bone/ui';
import React, { useCallback, useState } from 'react';
import { Alert, Button, Card, Empty, Form, Input, Space, Table, Tag, Typography, message } from 'antd';
import { sourcingApi, type AwardDTO, type QuotationComparisonDTO } from '../services/sourcingApi';
import {
  awardConfirmedByText,
  bidStatusTextOrRaw,
  toQuotationRows,
} from '../types/sourcingView';

/**
 * 寻源工作台：RFx 授标记录与报价比较只读呈现 + 具名人工授标入口。
 * fail-closed：取数失败/能力未启用不显示成功；AI 建议只作建议，不自动授标。
 */
const SourcingConsole: React.FC = () => {
  const [rfxInput, setRfxInput] = useState('');
  /**
   * 已查询的 RFx 编号，空串表示尚未发起查询。
   *
   * 为什么不在挂载时自动取数：此前用示例编号 `RFX-DEMO` 直接打两个接口，结果是每次进页面
   * 都渲染两张「无法确认」的告警卡 —— 用户以为功能坏了，实际只是拿假编号去查真库。
   * 查什么由用户给，页面不替用户编造单号。
   */
  const [rfxNo, setRfxNo] = useState('');
  const [loading, setLoading] = useState(false);
  const [award, setAward] = useState<AwardDTO | null>(null);
  const [awardDegraded, setAwardDegraded] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<QuotationComparisonDTO[]>([]);
  const [quoteDegraded, setQuoteDegraded] = useState<string | null>(null);
  const [opsForm] = Form.useForm();

  const loadRfx = useCallback(async (no: string) => {
    const target = no.trim();
    if (!target) return;
    setLoading(true);
    setRfxNo(target);
    const [a, q] = await Promise.all([
      sourcingApi.getAward(target),
      sourcingApi.listQuotations(target, 'CNY'),
    ]);
    setAward(a.data);
    setAwardDegraded(a.success ? null : a.degradedReason);
    setQuotes(q.data ?? []);
    setQuoteDegraded(q.success ? null : q.degradedReason);
    setLoading(false);
  }, []);

  const onAward = async () => {
    const r = await sourcingApi.award(rfxNo, {
      supplierId: award?.supplierId ?? '',
      reason: '人工复核确认',
    });
    if (!r.success) message.error(r.degradedReason ?? '无法确认');
    else message.success('授标已记录');
  };

  const rows = toQuotationRows(quotes);

  const runOp = async (
    label: string,
    action: () => Promise<{ success: boolean; data: unknown; degradedReason: string | null }>,
    successText: (data: unknown) => string,
  ) => {
    const r = await action();
    if (!r.success) message.error(`${label}失败：${r.degradedReason ?? '无法确认'}`);
    else message.success(successText(r.data));
  };

  const onProcessOp = async (op: string) => {
    let values: {
      rfxNo?: string;
      projectNo?: string;
      tenantId?: number;
      dueAt?: string;
      newRfxNo?: string;
      rfxType?: string;
      newOwner?: string;
    };
    try {
      values = await opsForm.validateFields();
    } catch {
      return;
    }
    const rfxNo = values.rfxNo ?? '';
    const tenantId = Number(values.tenantId ?? 0);
    if (op === 'extend') {
      await runOp('改截止', () => sourcingApi.extendDueAt(rfxNo, { tenantId, dueAt: values.dueAt ?? '' }), () => '截止时间已顺延');
    } else if (op === 'round') {
      await runOp(
        '新轮次',
        () =>
          sourcingApi.newRound(rfxNo, {
            tenantId,
            newRfxNo: values.newRfxNo ?? '',
            rfxType: values.rfxType ?? 'RFQ',
            dueAt: values.dueAt ?? '',
          }),
        (d) => `已发起新一轮 ${(d as { rfxNo?: string } | null)?.rfxNo ?? ''}`,
      );
    } else if (op === 'withdraw') {
      await runOp('撤回', () => sourcingApi.withdrawRfx(rfxNo, tenantId), () => 'RFx 已撤回');
    } else if (op === 'void') {
      await runOp(
        '作废回需求池',
        () => sourcingApi.voidToDemandPool(rfxNo, tenantId),
        (d) => {
          const prNo = (d as { prNo?: string | null } | null)?.prNo;
          return prNo ? `已回需求池：${prNo}` : '已作废（独立寻源，无来源 PR）';
        },
      );
    } else if (op === 'transfer') {
      await runOp(
        '转移',
        () =>
          sourcingApi.transferProject(values.projectNo ?? '', {
            tenantId,
            newOwner: values.newOwner ?? '',
          }),
        () => '负责人已转移',
      );
    } else if (op === 'comparison') {
      await runOp(
        '比价审批',
        () => sourcingApi.approveComparison(rfxNo, tenantId),
        () => '比价审批已留痕',
      );
    } else if (op === 'remind') {
      await runOp(
        '催评',
        () => sourcingApi.remindEvaluation(rfxNo, tenantId),
        (d) => {
          const pending = (d as { pendingCount?: number } | null)?.pendingCount;
          return `已催评${pending == null ? '' : `，待评审 ${pending} 份`}`;
        },
      );
    }
  };

  return (

    <PageScaffold
      title="寻源工作台"
    >
      <div>
        <Space direction="vertical" style={{ width: '100%' }}>
          <Card title="RFx 查询" size="small">
            <Space wrap>
              <Input
                placeholder="RFx 编号"
                style={{ width: 220 }}
                value={rfxInput}
                onChange={(e) => setRfxInput(e.target.value)}
                onPressEnter={() => void loadRfx(rfxInput)}
                allowClear
              />
              <Button type="primary" loading={loading} onClick={() => void loadRfx(rfxInput)}>
                查询
              </Button>
              {rfxNo ? (
                <Typography.Text type="secondary">当前 RFx：{rfxNo}</Typography.Text>
              ) : null}
            </Space>
          </Card>
          <Card title="授标记录">
            {!rfxNo ? (
              <Empty description="输入 RFx 编号后查询" />
            ) : awardDegraded ? (
              <Alert type="warning" message="无法确认" description={awardDegraded} />
            ) : (
              <div>
                <div>供应商：{award?.supplierId ?? '无法确认'}</div>
                <div>确认人：{awardConfirmedByText(award?.confirmedBy ?? null)}</div>
                <div>投标状态：{bidStatusTextOrRaw('SUBMITTED')}</div>
                <Button onClick={onAward} disabled={!award?.supplierId}>
                人工授标
                </Button>
              </div>
            )}
          </Card>
          <Card title="过程操作（改截止 / 新一轮 / 撤回 / 作废回池 / 转移 / 催评 / 比价审批）">
            <Alert
              type="info"
              showIcon
              message="截止时间只允许向后顺延；撤回后不可再收标；作废回池会返回来源 PR 号；比价与授标均只认登录态身份。"
            />
            <Form form={opsForm} layout="inline" style={{ marginTop: 12, rowGap: 8 }}>
              <Form.Item label="RFx 编号" name="rfxNo">
                <Input style={{ width: 160 }} />
              </Form.Item>
              <Form.Item label="项目编号" name="projectNo">
                <Input style={{ width: 150 }} />
              </Form.Item>
              <Form.Item label="租户 ID" name="tenantId" rules={[{ required: true }]}>
                <Input style={{ width: 110 }} />
              </Form.Item>
              <Form.Item label="新截止(ISO)" name="dueAt">
                <Input style={{ width: 210 }} placeholder="2026-12-31T18:00:00Z" />
              </Form.Item>
              <Form.Item label="新 RFx 编号" name="newRfxNo">
                <Input style={{ width: 150 }} />
              </Form.Item>
              <Form.Item label="新负责人" name="newOwner">
                <Input style={{ width: 140 }} />
              </Form.Item>
            </Form>
            <Space style={{ marginTop: 8 }} wrap>
              <Button onClick={() => void onProcessOp('extend')}>改截止</Button>
              <Button onClick={() => void onProcessOp('round')}>新一轮</Button>
              <Button danger onClick={() => void onProcessOp('withdraw')}>
              撤回
              </Button>
              <Button danger onClick={() => void onProcessOp('void')}>
              作废回需求池
              </Button>
              <Button onClick={() => void onProcessOp('transfer')}>转移负责人</Button>
              <Button onClick={() => void onProcessOp('remind')}>催评</Button>
              <Button type="primary" onClick={() => void onProcessOp('comparison')}>
              比价审批
              </Button>
            </Space>
          </Card>
          <Card title="报价比较">
            {!rfxNo ? (
              <Empty description="输入 RFx 编号后查询" />
            ) : quoteDegraded ? (
              <Alert type="warning" message="无法确认" description={quoteDegraded} />
            ) : (
              <>
                <Table
                  rowKey="quoteId"
                  dataSource={rows.valid}
                  columns={[
                    { title: '报价', dataIndex: 'amountText' },
                    {
                      title: 'AI 建议',
                      dataIndex: 'aiSuggestion',
                      render: (v: unknown) => (v ? <Tag color="blue">建议：{String(v)}</Tag> : '—'),
                    },
                  ]}
                />
                {rows.invalid.length > 0 ? (
                  <Alert
                    type="info"
                    message="不可比报价"
                    description={rows.invalid.map((r) => r.reasonText).join('；')}
                  />
                ) : null}
              </>
            )}
          </Card>
        </Space>
      </div>
    </PageScaffold>
  
  );
};

export default SourcingConsole;
