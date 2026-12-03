/**
 * 理算结论「一页看懂」视图。
 *
 * <p>核赔员首屏只需要回答两个问题：**赔多少**、**为什么**。所以首屏只保留
 * 「结论金额 → 一句白话解释 → 结算单式金额链路 → 额度占用」；四步详解、归因明细、
 * 规则约束全部收进一处折叠，需要核对时再展开。原 schema 全字段仍在页面更深一层的审计区。
 *
 * <p>这里只做**展示层重排**：不改金额、不重算、不覆盖引擎口径——金额优先取顶层
 * `snapshot`，缺失才退回明细行。折叠不是隐藏：每处折叠标题都写明展开后能看到什么。
 */
import type { ReactElement } from 'react';
import { Alert, Card, Collapse, Descriptions, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { CheckCircleFilled } from '@ant-design/icons';
import type { AdjustmentLine, AdjustmentResult } from '../services/claimApi';
import { formatMoney } from '../services/money';
import { adjustmentLineTypeLabel, rejectReasonLabel, zeroReasonLabel } from '../services/rejectReason';
import {
  SOCIAL_ONLY_LABEL,
  SCOPE_LABEL,
  deductibleLabel,
  formatRatioHits,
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
  /** 口径来源（复算快照 / 明细行汇总），悬浮可见，避免把推导值误当原始字段。 */
  source: string;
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

/**
 * 结算单的一行：普通项目 / 比例步骤 / 合计。
 *
 * <p>用「项目 + 金额」的纵向算式替代四宫格卡片：不用先读懂四个术语，顺着往下算一遍就是结果。
 * 行顺序**必须与引擎运算顺序一致**（发票级免赔在比例前，年度/理算级免赔在比例后），
 * 否则用户按行顺序心算会得到与系统不同的数，反而更不可信。
 */
export interface ReceiptRow {
  key: string;
  kind: 'item' | 'ratio' | 'total';
  label: string;
  value: string;
  /** 合计行上的修饰算子（如「× 90.00%」）：最后一步与总额相等时并入合计行，避免重复金额。 */
  op?: string;
}

export interface ReadableQuota {
  limit: string;
  usedBefore: string;
  occupied: string;
  remain: string;
  /** 是否配置了责任限额；未配置时不展示限额口径，避免报一个假的 0。 */
  hasLimit: boolean;
}

export interface ReadableAdjustmentModel {
  /** 一句话白话结论：说清「免赔/比例/限额」各自发生了什么，不复述金额。 */
  sentence: string;
  /**
   * 去掉基数金额后的「为什么」子句。
   *
   * <p>概览页上方金额链已经显示过核定合理费用，再复述一遍就是同一个数字出现两次；
   * 因此结论层只取这段（如「未触发免赔，按 90.00% 比例赔付」），由 `sentence` 拼出完整句。
   */
  reason: string;
  /** 公式口径说明（原始算式，供核对，不参与计算）。 */
  formula: string;
  /** 首屏结算单：金额是怎么一步步变成实付的。 */
  receipt: ReceiptRow[];
  /** 额度占用：本案占用多少、该责任还剩多少。 */
  quota: ReadableQuota;
  steps: ReadableStep[];
  rows: ReadableLineRow[];
  totals: {
    feeCalculate: number;
    feeDeduct: number;
    ratioPayout: number;
    feeOccupied: number;
    feePayout: number;
  };
  /** 明细实付合计是否与理算总额一致（容差 1 分）。 */
  reconciled: boolean;
  /** 真正生效的规则项；未启用的默认项合并进 defaultedConstraints，避免 9 行里 5 行写着「未启用」。 */
  constraints: Array<{ key: string; label: string; value: string }>;
  defaultedConstraints: string[];
  warnings: string[];
  /** 顶层快照是否成功解析；失败时结论降级为明细行口径，必须显式提示。 */
  snapshotParsed: boolean;
}

const money = (value?: number | null): string => formatMoney(value ?? undefined);
const n = (value?: number | null): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
/** 金额比较容差：1 分。超过则认为是不同金额，需要单独成行。 */
const EPS = 0.005;

function shortId(value?: string): string {
  if (!value) return '—';
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
}

function poolsText(snapshot: FormulaSnapshot | null): string {
  if (!snapshot?.pools) return '';
  // 引擎会写入自付二/总自费等空池；全零池不是本次赔付驱动因素，上屏只会淹没有效信息。
  const activePools = Object.entries(snapshot.pools).filter(
    ([, pool]) => n(pool.inScope) !== 0 || n(pool.outOfScope) !== 0,
  );
  if (activePools.length === 0) return '费用池未拆分（按责任汇总）';
  return activePools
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

/** 未生效（未启用/无值）的规则项：折叠区只列真正生效的，其余合并成一句说明。 */
const INACTIVE_VALUES = new Set(['未启用', '—', '无', '']);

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
  /** 免赔作用于「比例前」还是「比例后」由 deductibleTarget 决定，结算单行序必须跟着走。 */
  const annualDeductBeforeRatio = snapshot?.deductibleTarget === 'INVOICE_AMOUNT';
  /** 比例计算的基数：比例前能扣的只有发票级（及 INVOICE_AMOUNT 口径下的年度）免赔。 */
  const ratioBase =
    base == null
      ? null
      : n(base) - n(invoiceDeduct) - (annualDeductBeforeRatio ? n(annualDeduct) : 0);
  const lineTotals = {
    feeCalculate: sumLine((line) => line.feeCalculate),
    feeDeduct: sumLine((line) => line.feeDeduct),
    ratioPayout: sumLine((line) => line.ratioPayout),
    feeOccupied: sumLine((line) => line.feeOccupied),
    feePayout: sumLine((line) => line.feePayout),
  };
  const reconciled = lines.length === 0 || Math.abs(lineTotals.feePayout - n(payout)) <= 0.01;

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
  const ratioIsPercent = ratioText.endsWith('%');
  /** 比例是否真的改变了金额：100% 或基数已为 0 时不占一行，减少噪音。 */
  const ratioMoved = Math.abs(n(ratioPayout) - n(ratioBase)) > EPS;
  /** 比例后、限额前应得的金额；与实付的差额才是真正的限额截断，不能拿 ratioPayout 直接减。 */
  const postRatioDeduct =
    (annualDeductBeforeRatio ? 0 : n(annualDeduct)) + n(adjustDeduct);
  const capAmount = n(ratioPayout) - postRatioDeduct - n(payout);
  const capped = Math.abs(capAmount) > EPS;

  // 结算单：行序 = 引擎运算顺序（发票级免赔 → 比例 → 年度免赔 → 理算级免赔 → 控额）。
  const receipt: ReceiptRow[] = [
    { key: 'base', kind: 'item', label: '合理费用', value: money(base) },
  ];
  if (n(invoiceDeduct) > EPS) {
    receipt.push({
      key: 'invoiceDeduct',
      kind: 'item',
      label: '发票级免赔',
      value: `− ${money(invoiceDeduct)}`,
    });
  }
  if (annualDeductBeforeRatio && n(annualDeduct) > EPS) {
    receipt.push({ key: 'annualDeduct', kind: 'item', label: '年度免赔', value: `− ${money(annualDeduct)}` });
  }
  if (ratioMoved) {
    receipt.push({
      key: 'ratio',
      kind: 'ratio',
      label: ratioIsPercent ? `按 ${ratioText} 比例赔付` : `按${ratioText}计算`,
      value: money(ratioPayout),
    });
  }
  if (!annualDeductBeforeRatio && n(annualDeduct) > EPS) {
    receipt.push({ key: 'annualDeduct', kind: 'item', label: '年度免赔', value: `− ${money(annualDeduct)}` });
  }
  if (n(adjustDeduct) > EPS) {
    receipt.push({
      key: 'adjustDeduct',
      kind: 'item',
      label: '理算级免赔',
      value: `− ${money(adjustDeduct)}`,
    });
  }
  if (capped) {
    receipt.push({ key: 'cap', kind: 'item', label: '限额截断', value: `− ${money(capAmount)}` });
  }
  // 最后一步与总额相等时并入合计行（附「× 90.00%」算子），避免同一个金额连着出现两行。
  const lastStep = receipt[receipt.length - 1];
  let totalOp: string | undefined;
  if (lastStep && lastStep.kind === 'ratio' && Math.abs(n(ratioPayout) - n(payout)) <= EPS) {
    receipt.pop();
    totalOp = ratioIsPercent ? `× ${ratioText}` : undefined;
  }
  receipt.push({ key: 'total', kind: 'total', label: '本次实付', value: money(payout), op: totalOp });

  const quota: ReadableQuota = {
    limit: money(snapshot?.limit),
    usedBefore: money(snapshot?.limitUsedBefore),
    occupied: money(occupied),
    remain: money(remain),
    hasLimit: n(snapshot?.limit) > 0,
  };

  const poolDetail = poolsText(snapshot);
  const itemDetail = itemsText(snapshot);
  const deductDetail =
    totalDeduct <= EPS
      ? `未触发免赔（免赔额 ${money(snapshot?.deductibleBefore)}，本案前已用 ${money(
          snapshot?.deductibleUsedBefore,
        )}）。`
      : snapshot
        ? `发票级 ${money(snapshot.invoiceDeduct)} + 年度免赔 ${money(
            snapshot.deduct,
          )}（口径 ${deductibleLabel('deductibleKind', snapshot.deductibleKind)} · ${deductibleLabel(
            'deductibleTarget',
            snapshot.deductibleTarget,
          )}）+ 理算级 ${money(snapshot.adjustDeduct)}，年度已用 ${money(
            snapshot.deductibleUsedBefore,
          )}。`
        : `按明细行汇总扣减 ${money(annualDeduct)}（无复算快照，口径可能不完整）。`;

  const hitDetail = snapshot?.ratioHits?.length
    ? formatRatioHits(snapshot.ratioHits)
    : '按明细行比例计算（快照未记录比例命中）';
  const zeroDetail =
    n(payout) === 0 && snapshot?.zeroReason
      ? `零赔付归因：${zeroReasonLabel(snapshot.zeroReason)}。`
      : '';

  const capDetail = capped
    ? `比例赔付 ${money(ratioPayout)}，被责任限额截断 ${money(
        capAmount,
      )}，实付 ${money(payout)}。`
    : `未触发限额截断（责任限额 ${money(snapshot?.limit)}，本案前已用 ${money(
        snapshot?.limitUsedBefore,
      )}，本次占用 ${money(occupied)}）。`;

  const stepSource = snapshot ? '复算快照（后端原值）' : '明细行汇总（快照缺失）';
  const steps: ReadableStep[] = [
    {
      no: 1,
      title: '合理费用',
      amount: money(base),
      formula: '进入可赔基数的发票金额',
      detail: [poolDetail, itemDetail].filter(Boolean).join('；') || '按明细行合理费用汇总。',
      source: stepSource,
    },
    {
      no: 2,
      title: '免赔扣减',
      amount: totalDeduct > EPS ? `− ${money(totalDeduct)}` : money(0),
      formula: '发票级 / 年度 / 理算级三层免赔合计',
      detail: deductDetail,
      source: stepSource,
    },
    {
      no: 3,
      title: '赔付比例',
      amount: money(ratioPayout),
      formula: `可赔金额 × ${ratioText}`,
      detail: `${hitDetail}。${zeroDetail}`.trim(),
      source: stepSource,
    },
    {
      no: 4,
      title: '本次实付',
      amount: money(payout),
      formula: '比例赔付金额经责任/共保/险种限额截断后的实付',
      detail: capDetail,
      source: stepSource,
    },
  ];

  const formula = snapshot
    ? snapshot.deductibleTarget === 'INVOICE_AMOUNT'
      ? `(${money(base)} − ${money(invoiceDeduct)} − ${money(annualDeduct)}) × ${ratioText} − ${money(
          adjustDeduct,
        )}${capped ? ' → 经限额截断' : ''} = ${money(payout)}`
      : `(${money(base)} − ${money(invoiceDeduct)}) × ${ratioText} − ${money(annualDeduct)} − ${money(
          adjustDeduct,
        )}${capped ? ' → 经限额截断' : ''} = ${money(payout)}`
    : `明细汇总：合理费用 ${money(base)} − 免赔 ${money(annualDeduct)} → 应付 ${money(
        ratioPayout,
      )} → 实付 ${money(payout)}`;

  const rows: ReadableLineRow[] = lines.map((line, index) => {
    const snap = parseLineSnapshot(line.inputSnapshot);
    const notes = [
      line.zeroReason ? zeroReasonLabel(line.zeroReason) : '',
      line.rejectType ? rejectReasonLabel(line.rejectType) : '',
      snap.cappedBy ? `受限于 ${snap.cappedBy}` : '',
      line.lineType === 'OUTPUT' ? '责任级汇总' : adjustmentLineTypeLabel(line.lineType),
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
  const allConstraints: Array<{ key: string; label: string; value: string }> = [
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
  const constraints = allConstraints.filter((c) => !INACTIVE_VALUES.has(c.value));
  const defaultedConstraints = allConstraints
    .filter((c) => INACTIVE_VALUES.has(c.value))
    .map((c) => c.label);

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

  const deductClause = totalDeduct > EPS ? `扣减免赔 ${money(totalDeduct)}` : '未触发免赔';
  const ratioClause = ratioIsPercent ? `按 ${ratioText} 比例赔付` : ratioText;
  const capClause = capped ? '经责任限额截断' : '未触达责任限额';
  const reason =
    n(payout) === 0 && snapshot?.zeroReason
      ? `本案零赔付：${zeroReasonLabel(snapshot.zeroReason)}。`
      : `${deductClause}，${ratioClause}，${capClause}。`;
  const sentence = `核定合理费用 ${money(base)}，${reason}`;

  return {
    sentence,
    reason,
    formula,
    receipt,
    quota,
    steps,
    rows,
    totals: lineTotals,
    reconciled,
    constraints,
    defaultedConstraints,
    warnings,
    snapshotParsed: snapshot != null,
  };
}

/** 结算单式金额链路：纵向算式比四宫格更快读懂「钱是怎么算出来的」。 */
function ReceiptBlock({ rows }: { rows: ReceiptRow[] }): ReactElement {
  return (
    <div
      style={{
        maxWidth: 520,
        marginTop: 12,
        background: '#fff',
        border: '1px solid #f0f0f0',
        borderRadius: 8,
        padding: '6px 14px',
      }}
      data-testid="adjust-receipt"
    >
      {rows.map((row, index) => {
        const isTotal = row.kind === 'total';
        return (
          <div
            key={row.key}
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 16,
              padding: isTotal ? '10px 0 6px' : '5px 0',
              borderTop: isTotal ? '1px solid #d9d9d9' : index === 0 ? undefined : '1px dashed #f0f0f0',
              fontWeight: isTotal ? 600 : 400,
              color: isTotal ? '#237804' : row.kind === 'ratio' ? '#595959' : undefined,
            }}
          >
            <span style={{ fontSize: isTotal ? 15 : 13 }}>
              {row.label}
              {row.op && (
                <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                  {row.op}
                </Text>
              )}
            </span>
            <span
              style={{
                fontSize: isTotal ? 22 : 14,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {row.value}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** 结论主视图：首屏 = 结论 + 白话解释 + 结算单 + 额度；其余收进一处折叠。 */
export function AdjustmentReadableSummary({ result }: { result: AdjustmentResult }): ReactElement {
  const model = buildReadableAdjustment(result);
  const payout = money(result.totalAmount);
  const { quota } = model;
  const quotaParts = [
    quota.hasLimit ? `责任限额 ${quota.limit}` : '',
    quota.hasLimit ? `本案前已用 ${quota.usedBefore}` : '',
    `本次占用 ${quota.occupied}`,
    quota.hasLimit ? `剩余 ${quota.remain}` : '',
  ].filter(Boolean);

  return (
    <Space
      direction="vertical"
      size="middle"
      style={{ width: '100%' }}
      data-testid="adjust-readable-summary"
    >
      <Card
        size="small"
        styles={{ body: { background: 'linear-gradient(90deg, #f6ffed 0%, #ffffff 70%)' } }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <Text type="secondary">本案最终赔付</Text>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <Title level={2} style={{ margin: 0, color: '#237804' }} data-testid="adjust-payout">
                {payout}
              </Title>
              <Tooltip title={`公式：${model.formula}`}>
                <Tag color="green" style={{ marginInlineEnd: 0 }}>
                  规则引擎计算
                </Tag>
              </Tooltip>
            </div>
          </div>
          <Tooltip title="公式哈希用于复算校验；点击图标复制完整值">
            <Text type="secondary" copyable={{ text: result.formulaHash }} style={{ fontSize: 12 }}>
              复算校验码 {shortId(result.formulaHash)}
            </Text>
          </Tooltip>
        </div>

        <Paragraph style={{ margin: '8px 0 0', fontSize: 14 }}>{model.sentence}</Paragraph>

        <ReceiptBlock rows={model.receipt} />

        <div
          style={{
            marginTop: 10,
            paddingTop: 8,
            borderTop: '1px dashed #d9d9d9',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <Text type="secondary" style={{ fontSize: 12 }} data-testid="adjust-quota">
            额度占用：{quotaParts.join(' · ')}
          </Text>
          {model.reconciled && model.rows.length > 0 && (
            <Text type="success" style={{ fontSize: 12 }}>
              <CheckCircleFilled /> 明细已核对：{model.rows.length} 行归因合计与总额一致
            </Text>
          )}
        </div>
      </Card>

      {model.warnings.map((warning) => (
        <Alert key={warning} type="warning" showIcon message={warning} />
      ))}

      <Collapse
        ghost
        size="small"
        items={[
          {
            key: 'detail',
            label: (
              <Text>
                计算依据与归因明细
                <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                  四步拆解 · {model.rows.length} 行归因 · 规则口径（核对时展开）
                </Text>
              </Text>
            ),
            children: (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <div>
                  {model.steps.map((step) => (
                    <div
                      key={step.no}
                      style={{
                        display: 'flex',
                        gap: 10,
                        alignItems: 'flex-start',
                        padding: '6px 0',
                        borderBottom: '1px solid #f5f5f5',
                      }}
                    >
                      <span
                        style={{
                          flex: '0 0 18px',
                          height: 18,
                          lineHeight: '18px',
                          marginTop: 2,
                          borderRadius: '50%',
                          background: '#e6f4ff',
                          color: '#1677ff',
                          fontSize: 11,
                          textAlign: 'center',
                        }}
                      >
                        {step.no}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                          <Text strong style={{ fontSize: 13 }}>
                            {step.title}
                          </Text>
                          <Text strong style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
                            {step.amount}
                          </Text>
                        </div>
                        <Tooltip title={`${step.formula}\n来源：${step.source}`}>
                          <div style={{ fontSize: 12, color: '#595959', lineHeight: 1.6 }}>
                            {step.detail}
                          </div>
                        </Tooltip>
                      </div>
                    </div>
                  ))}
                </div>

                <Table
                  size="small"
                  pagination={false}
                  scroll={{ x: 880 }}
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                  dataSource={model.rows}
                  rowKey="key"
                  locale={{ emptyText: '暂无归因明细' }}
                  columns={[
                    {
                      title: '费用项',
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
                    { title: '医保范围', dataIndex: 'scope', width: 100, align: 'center' },
                    { title: '合理费用', dataIndex: 'feeCalculate', width: 110, align: 'right' },
                    { title: '免赔扣减', dataIndex: 'feeDeduct', width: 110, align: 'right' },
                    { title: '赔付比例', dataIndex: 'ratio', width: 100, align: 'right' },
                    { title: '实付', dataIndex: 'feePayout', width: 110, align: 'right' },
                    { title: '说明', dataIndex: 'note', width: 200 },
                  ]}
                />
                <Paragraph type="secondary" style={{ margin: 0, fontSize: 12 }}>
                  如财务需要「按比例应付 / 占用额度 / 剩余额度」等原始列，见下方「审计明细与复算快照」。
                </Paragraph>

                <Descriptions
                  size="small"
                  bordered
                  column={2}
                  items={model.constraints.map((c) => ({
                    key: c.key,
                    label: c.label,
                    children: c.value,
                  }))}
                />
                {model.defaultedConstraints.length > 0 && (
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    另有 {model.defaultedConstraints.length} 项未启用（
                    {model.defaultedConstraints.join('、')}），不计入本次计算。
                  </Text>
                )}
              </Space>
            ),
          },
        ]}
      />
    </Space>
  );
}
