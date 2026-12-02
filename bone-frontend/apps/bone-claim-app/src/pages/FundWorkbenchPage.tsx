import { useCallback, useEffect, useState, type ReactElement } from 'react';
import {
  Alert,
  Button,
  Card,
  Modal,
  Select,
  Space,
  Statistic,
  Table,
  Steps,
  Tag,
  Timeline,
  Typography,
  message,
  type TableColumnsType,
} from 'antd';
import {
  PlusOutlined,
  CheckCircleOutlined,
  BankOutlined,
  StopOutlined,
  RollbackOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import {
  insurerPushApi,
  quotaApi,
  settlementApi,
  stableCreateSettlementKey,
  stableSettlementKey,
  type AccountType,
  type InsurerPushFailure,
  type InsurerPushStatus,
  type QuotaSummary,
  type SettlementResult,
} from '../services/claimApi';
import { PageHeader } from '../components/PageHeader';
import { CaseIdBar, CaseNotSelected } from '../components/CaseIdBar';
import { useClaimIdParam } from '../hooks/useClaimIdParam';
import { resolveErrorCode, resolveErrorMessage } from '@bone/shared-utils';
import { AuthButton } from '@bone/ui';
import { PERMISSIONS } from '../constants/permissions';
import { formatMoney } from '../services/money';
import { useCaseSectionHealth, type CaseTabHealthStatus } from '../cases/caseHealth';

/**
 * 资金工作台（synapClaim A7，手写不低代码化）。
 *
 * 方案明确规定：P0-3（真实出金 stub）/P0-5（无限流）未闭环前，资金页保持手写、不低代码化——
 * 结算单是状态机（软占→硬预占/复核→支付），占额是跨聚合 REQUIRES_NEW 写，不变量在领域层。
 * 本页读走 settlementApi / quotaApi（领域 controller），写/动走同一 controller（自带幂等键 + 细码权限）。
 *
 * 操作人身份不在前端：审核人/复核人都是各自登录账号的 token，页面只表达「谁点了哪个动作」。
 */

/** 结算单状态机关键节点（用于 Steps 展示）。 */
const STAGE_STEPS = ['建单(软占)', '硬预占/复核', '支付'];

/** 收款人来源角色：与后端 StakeholderRole 编码逐字一致，未知值原样显示不猜测。 */
const PAYEE_ROLE_LABEL: Record<string, string> = {
  PAYEE: '领款人',
  BENEFICIARY: '受益人',
  INSURED: '出险人',
};

const STAGE_META: Record<string, { color: string; label: string }> = {
  SOFT_RESERVED: { color: 'blue', label: '软预占' },
  HARD_RESERVED: { color: 'geekblue', label: '硬预占' },
  REVIEW_FREEZE: { color: 'gold', label: '复核冻结' },
  PAID: { color: 'green', label: '已支付' },
  RELEASED: { color: 'default', label: '已释放' },
  FAILED: { color: 'red', label: '支付失败' },
  REFUNDED: { color: 'orange', label: '已退票退款' },
};

const isTerminal = (stage?: string) => ['RELEASED', 'FAILED', 'REFUNDED'].includes(stage ?? '');
const isOccupied = (stage?: string) => ['HARD_RESERVED', 'REVIEW_FREEZE'].includes(stage ?? '');

const fmt = (v?: number): string => formatMoney(v);

function stageStep(stage?: string): { current: number; status: 'process' | 'finish' | 'wait' } {
  switch (stage) {
  case 'SOFT_RESERVED':
    return { current: 0, status: 'process' };
  case 'REVIEW_FREEZE':
  case 'HARD_RESERVED':
    return { current: 1, status: 'process' };
  case 'PAID':
  case 'RELEASED':
  case 'FAILED':
  case 'REFUNDED':
    return { current: 2, status: 'finish' };
  default:
    return { current: 0, status: 'wait' };
  }
}

export interface CasePageProps {
  /** 案件 360 内嵌时由 Tab 传入 claimId；传入即进入「无壳内容形态」。 */
  embeddedClaimId?: string;
  /** 案件 360 内嵌时上抛本页取数状态，供 Tab 角标显示真实健康度。 */
  onDataHealthChange?: (status: CaseTabHealthStatus) => void;
}

export function FundWorkbenchPage({ embeddedClaimId, onDataHealthChange }: CasePageProps = {}): ReactElement {
  const { claimId: urlClaimId, input, setInput, submit } = useClaimIdParam();
  const claimId = embeddedClaimId ?? urlClaimId;
  const [accountType, setAccountType] = useState<AccountType>('PERSONAL');
  const [settlement, setSettlement] = useState<SettlementResult | null>(null);
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [push, setPush] = useState<InsurerPushStatus | null>(null);
  const [failures, setFailures] = useState<InsurerPushFailure[]>([]);
  const [failuresOpen, setFailuresOpen] = useState(false);

  const load = useCallback(async () => {
    // 缺省**不要**用占位 '1'：URL 未带 claimId 时会自动查一个未必存在的案件，
    // 后端返回 404 SC_CLAIM_NOT_FOUND 被兜底成「资金数据加载失败」——把「没数据」报成「加载出错」。
    if (!claimId) {
      setSettlement(null);
      setQuota(null);
      setLoaded(false);
      setLoadError(null);
      return;
    }
    setLoading(true);
    setLoaded(false);
    setLoadError(null);
    // 换案件时不让上一案的资金数值残留；空态比过期真值更安全。
    setSettlement(null);
    setQuota(null);
    try {
      const [s, q] = await Promise.all([settlementApi.latest(claimId), quotaApi.get(claimId)]);
      setSettlement(s?.data ?? null);
      setQuota(q?.data ?? null);
      setLoaded(true);
    } catch (err) {
      const code = resolveErrorCode(err);
      if (code === 'SC_CLAIM_QUOTA_NOT_FOUND' || code === 'SC_CLAIM_NOT_FOUND') {
        // 明确答复「没有」= 已取数、空态，不是系统故障；角标不报红。
        setLoaded(true);
        setQuota(null);
        if (code === 'SC_CLAIM_NOT_FOUND') {
          setSettlement(null);
          message.info('未查询到该案件（或不属于当前租户）');
        }
      } else {
        // 其余按 i18n 码表出文案（原先一律吞成「资金数据加载失败」，把 409/422 的语义全抹平）
        const text = resolveErrorMessage(err, '资金数据加载失败');
        setLoadError(text);
        message.error(text);
      }
    } finally {
      setLoading(false);
    }
  }, [claimId]);

  useEffect(() => {
    // 未指定案件时不自动查（否则会用占位 ID 打后端并弹「加载失败」）。
    if (claimId) {
      void load();
    }
  }, [claimId, load]);

  useCaseSectionHealth(
    claimId ?? undefined,
    !claimId ? undefined : loadError ? 'error' : loading || !loaded ? 'loading' : 'ok',
    onDataHealthChange,
  );

  const loadPush = useCallback(async () => {
    if (!claimId) {
      setPush(null);
      return;
    }
    try {
      const r = await insurerPushApi.status(claimId);
      setPush(r?.data ?? null);
    } catch {
      // 推送状态是增强视图：查不到不能把结算/额度主流程报成失败。
      setPush(null);
    }
  }, [claimId]);

  useEffect(() => {
    void loadPush();
  }, [loadPush]);

  const loadFailures = async () => {
    try {
      const r = await insurerPushApi.failures(100);
      setFailures(r?.data ?? []);
    } catch (err) {
      message.error(resolveErrorMessage(err, '推送失败件加载失败'));
    }
  };

  const onRetry = async (outboxId: string) => {
    try {
      const r = await insurerPushApi.retry(outboxId);
      if (r?.data) message.success('已重新进入保司推送队列');
      else message.info('记录已不是失败态，未重复推送');
      await Promise.all([loadPush(), loadFailures()]);
    } catch (err) {
      message.error(resolveErrorMessage(err, '重推失败'));
    }
  };

  const onReturn = async (outboxId: string) => {
    try {
      const r = await insurerPushApi.returnToReview(outboxId);
      if (r?.data) message.success('已退回审核队列（保留推送失败留痕）');
      else message.info('记录不可退回（非失败态）');
      await loadFailures();
    } catch (err) {
      message.error(resolveErrorMessage(err, '退回审核失败'));
    }
  };

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    setActing(true);
    try {
      await fn();
      message.success(okMsg);
      void load();
      void loadPush();
    } catch (err) {
      message.error(resolveErrorMessage(err, '操作失败'));
    } finally {
      setActing(false);
    }
  };

  const onCreate = () => {
    const attempt = (settlement?.attempt ?? 0) + 1;
    const key = stableCreateSettlementKey(claimId, attempt, accountType);
    return run(
      () => settlementApi.create(claimId, { attempt, accountType }, key),
      '结算单已建（软占额度）',
    );
  };

  const onAuditPass = () =>
    run(() => settlementApi.auditPass(claimId), '审核通过（小额硬预占；大额进入复核冻结）');

  /** 大额第二道认证：必须由另一账号登录后点击（同一 token 会被服务端拒绝）。 */
  const onConfirmReview = () =>
    run(() => settlementApi.confirmReview(claimId), '复核放行（硬预占）');

  /**
   * 幂等键在点击瞬间按当前结算单快照派生并闭包固定：响应丢失后的重试仍命中同一键；
   * 结算单阶段变化后再次点击是另一个业务动作，自然换键。绝不在 service 默认值里现取 UUID。
   */
  const onPay = () => {
    const key = stableSettlementKey(claimId, 'pay', settlement);
    return run(() => settlementApi.pay(claimId, key), '支付成功（额度 frozen→claimed）');
  };
  const onCancel = () => {
    const key = stableSettlementKey(claimId, 'cancel', settlement);
    return run(
      () => settlementApi.cancel(claimId, { payFailed: false }, key),
      '已撤销/拒赔（释放预占）',
    );
  };
  const onRefund = () => {
    const key = stableSettlementKey(claimId, 'refund', settlement);
    return run(() => settlementApi.refund(claimId, key), '已退票退款（红冲并回冲额度）');
  };

  const stage = settlement?.fundingStage;
  const step = stageStep(stage);
  const terminal = isTerminal(stage);

  const embedded = Boolean(embeddedClaimId);

  const failureColumns: TableColumnsType<InsurerPushFailure> = [
    { title: '赔案号', dataIndex: 'claimNo', key: 'claimNo' },
    { title: '保司', dataIndex: 'insurerName', key: 'insurerName', ellipsis: true },
    { title: '重试', dataIndex: 'retryCount', key: 'retryCount', width: 70 },
    {
      title: '失败原因',
      dataIndex: 'lastError',
      key: 'lastError',
      ellipsis: true,
    },
    {
      title: '处置',
      key: 'action',
      width: 180,
      render: (_, row) => (
        <Space size={4}>
          <Button size="small" onClick={() => void onRetry(row.outboxId)}>重推</Button>
          <Button size="small" danger={!row.returnedAt} onClick={() => void onReturn(row.outboxId)}>
            {row.returnedAt ? '再次退回' : '退回审核'}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div
      data-case-content={embedded ? 'true' : undefined}
      style={embedded ? undefined : { padding: 24 }}
    >
      {embedded ? null : <PageHeader title="资金工作台" />}
      <Card
        title={embedded ? undefined : '结算单与额度'}
        extra={
          <Space wrap>
            {embedded ? null : (
              <CaseIdBar value={input} onChange={setInput} onSubmit={submit} loading={loading} />
            )}
            <Button
              data-testid="fund-refresh"
              aria-label="刷新结算状态"
              icon={<ReloadOutlined />}
              onClick={() => void load()}
              disabled={!claimId}
              loading={loading}
            >
              刷新
            </Button>
          </Space>
        }
      >
        {!claimId ? (
          <CaseNotSelected hint="资金视图按案件归集，输入案件ID后即可查看结算单与额度" />
        ) : (
          <Space direction="vertical" size="large" style={{ width: '100%' }}>
            {loadError ? (
              <Alert
                type="error"
                showIcon
                message="资金数据读取失败，当前不可判断"
                description={loadError}
                action={<Button size="small" onClick={() => void load()}>重试</Button>}
              />
            ) : null}
            {settlement == null && (
              <Alert
                type="info"
                showIcon
                message="理算结果不会自动占额（资金是逐案受保护动作）"
                description={
                  quota && !quota.opened
                    ? '当前未查询到个人额度账户；直接建单会被 fail-closed 拒绝。请先由运营面开立个人账户与责任账，再点「建结算单」软占额度。'
                    : '理算只冻结金额结论。需人工点「建结算单」才会把金额写入 frozen（软占）；建单按 attempt + 幂等键去重，重复点击不会多扣。'
                }
              />
            )}
            <Steps current={step.current} status={step.status} items={STAGE_STEPS.map((t) => ({ title: t }))} />

            <Card
              type="inner"
              size="small"
              title="保司推送"
              extra={
                <Button
                  size="small"
                  data-testid="push-failures-open"
                  onClick={() => {
                    void loadFailures();
                    setFailuresOpen(true);
                  }}
                >
                  异常件
                </Button>
              }
            >
              {push == null ? (
                <Typography.Text type="secondary">本案尚未登记保司推送事件</Typography.Text>
              ) : (
                <Space wrap>
                  <Tag color={push.status === 'FAILED' ? 'red' : push.status === 'SENT' ? 'green' : 'blue'}>
                    {push.status}
                  </Tag>
                  <Typography.Text>赔案号 {push.claimNo || push.claimId}</Typography.Text>
                  <Typography.Text type="secondary">重试 {push.retryCount ?? 0} 次</Typography.Text>
                  {push.status === 'FAILED' ? (
                    <>
                      <Button size="small" data-testid="push-retry" onClick={() => void onRetry(push.outboxId)}>
                        重推
                      </Button>
                      <Button size="small" data-testid="push-return" onClick={() => void onReturn(push.outboxId)}>
                        退回审核
                      </Button>
                    </>
                  ) : null}
                </Space>
              )}
            </Card>

            <Space wrap>
              {settlement == null && (
                <>
                  <Select<AccountType>
                    value={accountType}
                    onChange={setAccountType}
                    style={{ width: 160 }}
                    options={[
                      { value: 'PERSONAL', label: '个人账户' },
                      { value: 'PUBLIC', label: '对公账户' },
                      { value: 'NO_ACCOUNT', label: '无账户' },
                    ]}
                  />
                  <AuthButton
                    data-testid="fund-create"
                    code={PERMISSIONS.SETTLEMENT_WRITE}
                    type="primary"
                    icon={<PlusOutlined />}
                    loading={acting}
                    onClick={onCreate}
                  >
                    建结算单
                  </AuthButton>
                </>
              )}
              {stage === 'SOFT_RESERVED' && (
                <AuthButton
                  code={PERMISSIONS.SETTLEMENT_WRITE}
                  type="primary"
                  data-testid="fund-audit-pass"
                  icon={<CheckCircleOutlined />}
                  loading={acting}
                  onClick={onAuditPass}
                >
                  审核通过
                </AuthButton>
              )}
              {stage === 'REVIEW_FREEZE' && (
                <AuthButton
                  code={PERMISSIONS.SETTLEMENT_WRITE}
                  type="primary"
                  data-testid="fund-confirm-review"
                  icon={<CheckCircleOutlined />}
                  loading={acting}
                  onClick={onConfirmReview}
                >
                  复核放行（第二人）
                </AuthButton>
              )}
              {stage === 'HARD_RESERVED' && (
                <AuthButton
                  code={PERMISSIONS.SETTLEMENT_WRITE}
                  type="primary"
                  data-testid="fund-pay"
                  icon={<BankOutlined />}
                  loading={acting}
                  onClick={onPay}
                >
                  支付
                </AuthButton>
              )}
              {(stage === 'SOFT_RESERVED' || isOccupied(stage)) && (
                <AuthButton
                  code={PERMISSIONS.SETTLEMENT_WRITE}
                  data-testid="fund-cancel"
                  icon={<StopOutlined />}
                  loading={acting}
                  onClick={onCancel}
                >
                  撤销/拒赔
                </AuthButton>
              )}
              {stage === 'PAID' && (
                <AuthButton
                  code={PERMISSIONS.SETTLEMENT_WRITE}
                  data-testid="fund-refund"
                  icon={<RollbackOutlined />}
                  loading={acting}
                  onClick={onRefund}
                >
                  退票退款
                </AuthButton>
              )}
              {terminal && stage && (
                <Tag color={STAGE_META[stage]?.color ?? 'default'}>{STAGE_META[stage]?.label ?? stage}</Tag>
              )}
            </Space>

            {settlement && (
              <Space size="large" wrap>
                <Statistic title="结算单号" value={settlement.settlementNo} valueStyle={{ fontSize: 14 }} />
                <Statistic title="结算金额" value={fmt(settlement.amount)} />
                <Statistic title="占额周期" value={settlement.attempt} />
                <Statistic
                  title="资金阶段"
                  value={STAGE_META[stage ?? '']?.label ?? stage}
                  valueStyle={{ fontSize: 14 }}
                />
              </Space>
            )}

            {settlement?.payeeName && (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                收款人快照（建单时冻结）：
                {settlement.payeeRole
                  ? (PAYEE_ROLE_LABEL[settlement.payeeRole] ?? settlement.payeeRole)
                  : '未决议'}
                {' · '}
                {settlement.payeeName}
                {settlement.payeeCollectType
                  ? `（${settlement.payeeCollectType === 'company' ? '对公' : '个人'}）`
                  : ''}
                {settlement.payeeAccountMasked ? ` · 账户 ${settlement.payeeAccountMasked}` : ''}
              </Typography.Text>
            )}

            <Card type="inner" title="额度账户（A5 三值模型）" loading={loading}>
              {quota ? (
                quota.opened ? (
                  <>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      额度年度 {quota.quotaYear ?? '未知'}（{quota.quotaYearBasis}）；可用 = 初始 − 已扣减 − 已冻结
                    </Typography.Text>
                    <div style={{ height: 8 }} />
                    <Space size="large" wrap>
                      <Statistic title="初始额度" value={fmt(quota.initial)} />
                      <Statistic title="已扣减(claimed)" value={fmt(quota.claimed)} />
                      <Statistic title="已冻结(frozen)" value={fmt(quota.frozen)} />
                      <Statistic
                        title="可用额度"
                        value={fmt(quota.available)}
                        valueStyle={{ color: '#3f8600' }}
                      />
                    </Space>
                  </>
                ) : (
                  <Alert
                    type="warning"
                    showIcon
                    message="个人额度账户尚未开立（不等于额度为 0）"
                    description={`额度年度 ${quota.quotaYear ?? '未知'}（${quota.quotaYearBasis}）。接口按 A5 契约返回 opened=false，金额全 0 仅表示未开户；此时不会有任何预占，建结算单会被拒绝。请先完成开户与责任账初始化。`}
                  />
                )
              ) : (
                <Typography.Text type="secondary">该案件未查询到额度摘要</Typography.Text>
              )}
            </Card>

            {quota && quota.transactions.length > 0 && (
              <Card type="inner" title="额度流水（append-only）">
                <Timeline
                  items={[...quota.transactions].reverse().map((t) => ({
                    color: t.direction === 'OCCUPY' ? 'green' : 'red',
                    children: (
                      <span>
                        <Tag color={t.txnType === 'PAID' ? 'green' : t.txnType === 'RELEASE' ? 'red' : 'blue'}>
                          {t.txnType}
                        </Tag>
                        {fmt(t.amount)} ｜ 后值 {fmt(t.afterAmount)} ｜{' '}
                        <Typography.Text type="secondary">{t.idempotencyKey}</Typography.Text>
                      </span>
                    ),
                  }))}
                />
              </Card>
            )}
          </Space>
        )}
      </Card>
      <Modal
        title="保司推送失败件"
        open={failuresOpen}
        onCancel={() => setFailuresOpen(false)}
        footer={null}
        width={860}
      >
        <Table<InsurerPushFailure>
          rowKey="outboxId"
          columns={failureColumns}
          dataSource={failures}
          size="small"
          pagination={false}
          locale={{ emptyText: '当前租户无推送失败件' }}
        />
      </Modal>
    </div>
  );
}
