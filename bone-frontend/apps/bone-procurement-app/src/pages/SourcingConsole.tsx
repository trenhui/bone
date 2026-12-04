import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Space, Table, Tag, Typography, message } from 'antd';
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
  const [award, setAward] = useState<AwardDTO | null>(null);
  const [awardDegraded, setAwardDegraded] = useState<string | null>('无法确认');
  const [quotes, setQuotes] = useState<QuotationComparisonDTO[]>([]);
  const [quoteDegraded, setQuoteDegraded] = useState<string | null>('无法确认');
  const [opsForm] = Form.useForm();

  useEffect(() => {
    let alive = true;
    sourcingApi.getAward('RFX-DEMO').then((r) => {
      if (!alive) return;
      setAward(r.data);
      setAwardDegraded(r.success ? null : r.degradedReason);
    });
    sourcingApi.listQuotations('RFX-DEMO', 'CNY').then((r) => {
      if (!alive) return;
      setQuotes(r.data ?? []);
      setQuoteDegraded(r.success ? null : r.degradedReason);
    });
    return () => {
      alive = false;
    };
  }, []);

  const onAward = async () => {
    const r = await sourcingApi.award('RFX-DEMO', {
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
    <div>
      <Typography.Title level={3}>寻源工作台</Typography.Title>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Card title="授标记录">
          {awardDegraded ? (
            <Alert type="warning" message="无法确认" description={awardDegraded} />
          ) : (
            <div>
              <div>供应商：{award?.supplierId ?? '无法确认'}</div>
              <div>确认人：{awardConfirmedByText(award?.confirmedBy ?? null)}</div>
              <div>投标状态：{bidStatusTextOrRaw('SUBMITTED')}</div>
              <Button onClick={onAward}>人工授标</Button>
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
          {quoteDegraded ? (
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
  );
};

export default SourcingConsole;
