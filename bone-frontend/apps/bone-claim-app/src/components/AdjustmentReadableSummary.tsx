/**
 * 理算结论「可读主视图」。
 *
 * <p>设计目标（理赔核赔场景）：先给结论与一句话解释，再给可核对的计算链路、归因明细、规则约束，
 * 最后才把原字段/快照留给审计折叠区。原 `AdjustmentAttributionPage` 直接渲染 schema 的做法把
 * 14 列英文字段和整段 JSON 推到首屏，业务无法回答「为什么赔这个数」；这里只做**展示层重排**，
 * 不改任何金额、不重算、不覆盖引擎口径——所有金额优先取顶层 `snapshot`，缺失才退回明细行。
 */
import type { ReactElement } from 'react';
import { Alert, Card, Descriptions, Space, Table, Tag, Tooltip, Typography } from 'antd';
import type { AdjustmentLine, AdjustmentResult } from '../services/claimApi';
import { formatMoney } from '../services/money';
import { rejectReasonLabel, zeroReasonLabel } from '../services/rejectReason';
import {
  SOCIAL_ONLY_LABEL,
  SCOPE_LABEL,
  deductibleLabel,
  formatRatioPercent,
  parseFormulaSnapshot,
  parseLineSnapshot,
  type FormulaSnapshot,
} from '../services/adjustmentSnapshot';

const { Text, Paragraph, Title } = Typography;

export interface ReadableStep {
  no: number;
  title: string;
  amount: string;
  formula: string;
  detail: string;
}

export interface ReadableLineRow {
  key: string;
  bucket: string;
  item: string;
  scope: string;
  ratio: string;
  feeCalculate: string;
  feeDeduct: string;
  ratioPayout: string;
  feeOccupied: string;
  feePayout: string;
  feeRemain: string;
  note: string;
}

export interface ReadableAdjustmentModel {
  /** 一眼看懂的一句话结论。 */
  sentence: string;
  /** 公式口径说明（按顺序展示，不参与计算）。 */
  formula: string;
  steps: ReadableStep[];
  rows: ReadableLineRow[];
  constraints: Array<{ key: string; label: string; value: string }>;
  warnings: string[];
  /** 顶层快照是否成功解析；失败时结论降级为明细行口径，必须显式提示。 */
  snapshotParsed: boolean;
}

const money = (value?: number | null): string => formatMoney(value ?? undefined);
const n = (value?: number | null): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

function shortId(value?: string): string {
  if (!value) return '—';
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
}

function poolsText(snapshot: FormulaSnapshot | null): string {
  if (!snapshot?.pools) return '';
  return Object.entries(snapshot.pools)
    .map(([name, pool]) => `${name}：医保内 ${money(pool.inScope)} / 医保外 ${money(pool.outOfScope)}`)
    .join('；');
}

function itemsText(snapshot: FormulaSnapshot | null): string {
  if (!snapshot?.items?.length) return '';
  return snapshot.items
    .filter((item) => n(item.valid) > 0)
    .map((item) => `${item.item ?? '未命名费用'} ${money(item.valid)}`)
    .join('、');
}

/**
 * 纯函数：由接口 DTO 生成可读模型。可独立测试，不依赖 DOM、网络或 antd。
 */
export function buildReadableAdjustment(result: AdjustmentResult): ReadableAdjustmentModel {
  const snapshot = parseFormulaSnapshot(result.snapshot);
  const lines: AdjustmentLine[] = result.lines ?? [];
  const sumLine = (pick: (line: AdjustmentLine) => number | null | undefined): number =>
    lines.reduce((sum, line) => sum + n(pick(line)), 0);

  const base = snapshot?.base ?? (lines.length ? sumLine((l) => l.feeCalculate) : null);
  const invoiceDeduct = snapshot?.invoiceDeduct ?? (lines.length ? 0 : null);
  const annualDeduct = snapshot?.deduct ?? (lines.length ? sumLine((l) => l.feeDeduct) : null);
  const adjustDeduct = snapshot?.adjustDeduct ?? (lines.length ? 0 : null);
  const ratioPayout = snapshot?.ratioPayout ?? (lines.length ? sumLine((l) => l.ratioPayout) : null);
  const occupied = snapshot?.occupied ?? (lines.length ? sumLine((l) => l.feeOccupied) : null);
  const remain = snapshot?.feeRemain ?? (lines.length ? sumLine((l) => l.feeRemain) : null);
  const payout = result.totalAmount;
  const totalDeduct = n(invoiceDeduct) + n(annualDeduct) + n(adjustDeduct);

  const lineRatios = lines
    .map((line) => parseLineSnapshot(line.inputSnapshot).ratioPercent)
    .filter((value): value is number => value != null);
  const uniformRatio =
    lineRatios.length > 0 && lineRatios.every((value) => Math.abs(value - lineRatios[0]) < 0.0001);
  const ratioText =
    snapshot?.payPercent != null
      ? formatRatioPercent(snapshot.payPercent)
      : uniformRatio
        ? formatRatioPercent(lineRatios[0])
        : lineRatios.length > 0
          ? '多维比例（见明细）'
          : '—';

  const poolDetail = poolsText(snapshot);
  const itemDetail = itemsText(snapshot);
  const deductDetail = snapshot
    ? `年度免赔：${deductibleLabel('deductibleKind', snapshot.deductibleKind)} · ${deductibleLabel(
      'deductibleTarget',
      snapshot.deductibleTarget,
    )} · ${deductibleLabel('deductibleGranularity', snapshot.deductibleGranularity)} · ${deductibleLabel(
      'deductibleBasis',
      snapshot.deductibleBasis,
    )}；本次消抵 ${money(snapshot.deduct)}，发票级 ${money(
      snapshot.invoiceDeduct,
    )}，理算级 ${money(snapshot.adjustDeduct)}，年度已用 ${money(snapshot.deductibleUsedBefore)}。`
    : `按明细行汇总扣减 ${money(annualDeduct)}（无复算快照，口径可能不完整）。`;

  const hitDetail = snapshot?.ratioHits?.length
    ? snapshot.ratioHits.join('；')
    : '按明细行比例计算（快照未记录比例命中）';
  const zeroDetail =
    n(payout) === 0 && snapshot?.zeroReason
      ? `零赔付归因：${zeroReasonLabel(snapshot.zeroReason)}。`
      : '';

  const quotaCapNote = snapshot?.quotaSteps?.length
    ? `控额轨迹 ${snapshot.quotaSteps.length} 步（原文见审计明细）。`
    : '未触发限额截断。';

  const steps: ReadableStep[] = [
    {
      no: 1,
      title: '核定合理费用',
      amount: money(base),
      formula: '进入可赔基数的发票金额',
      detail: [poolDetail, itemDetail].filter(Boolean).join('；') || '按明细行合理费用汇总。',
    },
    {
      no: 2,
      title: '免赔扣减',
      amount: totalDeduct > 0 ? `− ${money(totalDeduct)}` : money(0),
      formula: '三层免赔合计（发票级 / 年度 / 理算级）',
      detail: deductDetail,
    },
    {
      no: 3,
      title: '比例计算',
      amount: money(ratioPayout),
      formula: `按比例应付 = 有效基数 × ${ratioText}`,
      detail: `${hitDetail}。${zeroDetail}`.trim(),
    },
    {
      no: 4,
      title: '限额与实付',
      amount: money(payout),
      formula: '实付 = 比例计算后金额经责任/共保/险种限额截断',
      detail: `责任限额 ${money(snapshot?.limit)}；本案前已用 ${money(
        snapshot?.limitUsedBefore,
      )}；占用 ${money(occupied)}；剩余 ${money(remain)}。${quotaCapNote}`,
    },
  ];

  const capText = snapshot?.quotaSteps?.length ? ' → 经限额截断' : '';
  const formula = snapshot
    ? snapshot.deductibleTarget === 'INVOICE_AMOUNT'
      ? `(${money(base)} − ${money(invoiceDeduct)} − ${money(annualDeduct)}) × ${ratioText} − ${money(
        adjustDeduct,
      )}${capText} = ${money(payout)}`
      : `(${money(base)} − ${money(invoiceDeduct)}) × ${ratioText} − ${money(annualDeduct)} − ${money(
        adjustDeduct,
      )}${capText} = ${money(payout)}`
    : `明细汇总：合理费用 ${money(base)} − 免赔 ${money(annualDeduct)} → 应付 ${money(
      ratioPayout,
    )} → 实付 ${money(payout)}`;

  const rows: ReadableLineRow[] = lines.map((line, index) => {
    const snap = parseLineSnapshot(line.inputSnapshot);
    const notes = [
      line.zeroReason ? zeroReasonLabel(line.zeroReason) : '',
      line.rejectType ? rejectReasonLabel(line.rejectType) : '',
      snap.cappedBy ? `受限于 ${snap.cappedBy}` : '',
      line.lineType === 'OUTPUT' ? '汇总行' : '',
    ]
      .filter(Boolean)
      .join(' / ');
    return {
      key: String(line.id ?? index),
      bucket: snap.bucketLabel ?? snap.bucket ?? '未分类',
      item: snap.itemName ?? '按费用池汇总',
      scope: snap.scope ? (SCOPE_LABEL[snap.scope] ?? snap.scope) : '—',
      ratio: formatRatioPercent(snap.ratioPercent),
      feeCalculate: money(line.feeCalculate),
      feeDeduct: money(line.feeDeduct),
      ratioPayout: money(line.ratioPayout),
      feeOccupied: money(line.feeOccupied),
      feePayout: money(line.feePayout),
      feeRemain: money(line.feeRemain),
      note: notes || '—',
    };
  });

  const liabilityUuid = snapshot?.liabilityUuid ?? result.liabilityUuid;
  const constraints: ReadableAdjustmentModel['constraints'] = [
    {
      key: 'liability',
      label: '命中责任',
      value: `${shortId(liabilityUuid)}${snapshot?.liabilityVersion ? `（${snapshot.liabilityVersion}）` : ''}`,
    },
    { key: 'scope', label: '费用范围', value: SOCIAL_ONLY_LABEL[String(snapshot?.socialOnly)] ?? '—' },
    { key: 'ruleVersion', label: '规则版本', value: snapshot?.ruleVersion || '未记录版本' },
    {
      key: 'deductible',
      label: '免赔口径',
      value: snapshot
        ? `${deductibleLabel('deductibleKind', snapshot.deductibleKind)} / ${deductibleLabel(
          'deductibleTarget',
          snapshot.deductibleTarget,
        )} / ${deductibleLabel('deductibleGranularity', snapshot.deductibleGranularity)} / ${deductibleLabel(
          'deductibleBasis',
          snapshot.deductibleBasis,
        )}`
        : '快照缺失，见审计明细',
    },
    {
      key: 'deductibleAmount',
      label: '免赔额 / 已用 / 本次',
      value: `${money(snapshot?.deductibleBefore)} / ${money(snapshot?.deductibleUsedBefore)} / ${money(
        snapshot?.deduct,
      )}`,
    },
    {
      key: 'limit',
      label: '责任限额 / 占用 / 剩余',
      value: `${money(snapshot?.limit)} / ${money(occupied)} / ${money(remain)}`,
    },
    {
      key: 'daily',
      label: '日限额',
      value:
        n(snapshot?.dailyLimit) > 0
          ? `${money(snapshot?.dailyLimit)}（${
            snapshot?.dailyBasis === 'NONE' ? '未指定口径' : snapshot?.dailyBasis
          }，当日已用 ${money(snapshot?.dailyUsedBefore)}，剩余 ${money(snapshot?.dailyRemaining)}）`
          : '未启用',
    },
    {
      key: 'catalog',
      label: '目录准入',
      value: snapshot?.catalogCode
        ? `${snapshot.catalogCode}（基准日 ${snapshot.catalogAsOf ?? '未记录'}），剔除 ${
          snapshot.catalogExcludedCount ?? 0
        } 项 / ${money(snapshot.catalogExcludedAmount)}`
        : '未启用',
    },
    {
      key: 'grouping',
      label: '分组',
      value: snapshot?.grouping
        ? `口径 ${snapshot.grouping.basis || 'NONE'}，共 ${snapshot.grouping.groups ?? 1} 组${
          snapshot.grouping.degraded?.length ? `（降级：${snapshot.grouping.degraded.join('、')}）` : ''
        }`
        : '—',
    },
    {
      key: 'diagnostics',
      label: '规则诊断',
      value: snapshot?.diagnostics?.length ? snapshot.diagnostics.join('；') : '无',
    },
  ];

  const warnings: string[] = [];
  if (result.snapshot && !snapshot) {
    warnings.push('复算快照解析失败：以下结论仅基于明细行，精确复算依据缺失，请展开审计明细核对原文。');
  }
  if (n(payout) === 0 && snapshot?.zeroReason) {
    warnings.push(
      `本案零赔付归因：${zeroReasonLabel(snapshot.zeroReason)}。请按原因码向客户解释。`,
    );
  }
  if (n(snapshot?.catalogExcludedCount) > 0) {
    warnings.push(
      `目录剔除 ${snapshot?.catalogExcludedCount} 项，共 ${money(
        snapshot?.catalogExcludedAmount,
      )} 未进入可赔基数；如需申诉请先核对目录版本与基准日。`,
    );
  }
  if (snapshot?.diagnostics?.length) {
    warnings.push(`规则诊断：${snapshot.diagnostics.join('；')}`);
  }

  return {
    sentence: `核定合理费用 ${money(base)}，${totalDeduct > 0 ? `扣减 ${money(totalDeduct)}` : '未触发免赔'}，按 ${ratioText} 赔付，最终实付 ${money(
      payout,
    )}。${poolDetail ? `其中 ${poolDetail}。` : ''}`,
    formula,
    steps,
    rows,
    constraints,
    warnings,
    snapshotParsed: snapshot != null,
  };
}

/** 结论主视图：结论 → 计算链路 → 归因明细 → 规则约束 → 风险提示。 */
export function AdjustmentReadableSummary({ result }: { result: AdjustmentResult }): ReactElement {
  const model = buildReadableAdjustment(result);
  const payout = money(result.totalAmount);

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card
        size="small"
        styles={{ body: { background: 'linear-gradient(90deg, #f6ffed 0%, #ffffff 70%)' } }}
      >
        <Space align="baseline" wrap size={12}>
          <Text type="secondary">本案最终赔付</Text>
          <Title level={2} style={{ margin: 0, color: '#237804' }}>
            {payout}
          </Title>
          <Tooltip title={model.formula}>
            <Tag color="green">确定性规则引擎计算</Tag>
          </Tooltip>
          <Text type="secondary" copyable={{ text: result.formulaHash }}>
            复算锚 {shortId(result.formulaHash)}
          </Text>
        </Space>
        <Paragraph style={{ margin: '8px 0 0', fontSize: 14 }}>{model.sentence}</Paragraph>
      </Card>

      <Card size="small" title="怎么算出来的（四步核对）">
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {model.steps.map((step) => (
            <div
              key={step.no}
              style={{
                flex: '1 1 220px',
                minWidth: 200,
                border: '1px solid #f0f0f0',
                borderRadius: 8,
                padding: 12,
                background: '#fafafa',
              }}
            >
              <Space size={6} align="center">
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    background: '#1677ff',
                    color: '#fff',
                    fontSize: 12,
                  }}
                >
                  {step.no}
                </span>
                <Text strong>{step.title}</Text>
                <Tooltip title={step.formula}>
                  <Text type="secondary">?</Text>
                </Tooltip>
              </Space>
              <div style={{ fontSize: 18, fontWeight: 600, margin: '8px 0 6px' }}>{step.amount}</div>
              <div style={{ fontSize: 12, color: '#595959', lineHeight: 1.6 }}>{step.detail}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #d9d9d9' }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            计算式：{model.formula}
          </Text>
        </div>
      </Card>

      <Card size="small" title="归因明细（按费用池 / 费用项）">
        <Table
          size="small"
          pagination={false}
          scroll={{ x: 1080 }}
          dataSource={model.rows}
          rowKey="key"
          locale={{ emptyText: '暂无归因明细' }}
          columns={[
            {
              title: '费用池 / 费用项',
              dataIndex: 'bucket',
              width: 150,
              render: (_: unknown, row: ReadableLineRow) => (
                <div>
                  <div>{row.bucket}</div>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {row.item}
                  </Text>
                </div>
              ),
            },
            { title: '医保范围', dataIndex: 'scope', width: 90 },
            { title: '赔付比例', dataIndex: 'ratio', width: 100 },
            { title: '合理费用', dataIndex: 'feeCalculate', width: 110 },
            { title: '免赔扣减', dataIndex: 'feeDeduct', width: 110 },
            { title: '按比例应付', dataIndex: 'ratioPayout', width: 120 },
            { title: '占额', dataIndex: 'feeOccupied', width: 100 },
            { title: '实付', dataIndex: 'feePayout', width: 110 },
            { title: '剩余额度', dataIndex: 'feeRemain', width: 110 },
            { title: '说明', dataIndex: 'note', width: 160 },
          ]}
        />
        <Paragraph type="secondary" style={{ margin: '8px 0 0', fontSize: 12 }}>
          读法：合理费用 → 免赔扣减 → 按比例应付 → 占额 → 实付 → 剩余额度。「占额」是本案占用的责任额度，
          「剩余额度」是占用后该责任还可赔的额度；两者不是重复金额。
        </Paragraph>
      </Card>

      <Card size="small" title="规则与约束（为什么是这个数）">
        <Descriptions
          size="small"
          bordered
          column={2}
          items={model.constraints.map((c) => ({ key: c.key, label: c.label, children: c.value }))}
        />
      </Card>

      {model.warnings.map((warning) => (
        <Alert key={warning} type="warning" showIcon message={warning} />
      ))}
      <Text type="secondary" style={{ fontSize: 12 }}>
        口径说明：金额展示保留两位小数；精确复算以审计明细中的公式哈希与快照原文为准。理算由确定性规则引擎完成，
        AI 不参与；结果以复核确认为准。
      </Text>
    </Space>
  );
}
