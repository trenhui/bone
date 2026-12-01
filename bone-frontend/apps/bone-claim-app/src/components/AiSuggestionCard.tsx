import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  Alert, Button, Card, Collapse, Descriptions, Input, Modal, Radio, Space, Spin, Tag, Typography, message, Tooltip,
} from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { aiDisclosureApi, involvementMeta, type AiDisclosure } from '../services/aiDisclosure';
import { reviewTaskApi } from '../services/reviewTask';
import type { DecisionExecutionSummary } from '../services/types';
import { resolveErrorMessage } from '@bone/shared-utils';
import {
  REASON_LABELS, REASON_TYPES, buildDispositionEvent, buildImpressionEvent,
  emitWorkbenchEvent, type AiDisposition, type EventContext, type ReasonType,
} from '../workbench/telemetry';
import { persistWorkbenchEvent } from '../workbench/persist';

/**
 * AI 结论卡 —— 把 AI 从「藏在角落的面板」放进主决策面（方案 L1，最高 ROI）。
 *
 * 三条不可让步的约束
 * ------------------
 * 1. **四态 fail-closed**：只有 `AI_ASSISTED` 才出现采纳/驳回动作。`AI_STUB` / `AI_UNAVAILABLE` /
 *    `UNDETERMINED` 一律不允许被翻译成「无风险」或「AI 未参与」（沿用 aiDisclosure.ts 的语义）。
 * 2. **不编造置信度**：execution 已带出 aiConfidence / confidenceSource / triageReason 时原样展示；
 *    没有就明写「后端未提供，不做估算」，而不是显示一个好看的 0.87。内部 decisionTier 不翻译成业务三档。
 * 3. **不假装落库**：采纳/驳回产生结构化本地事件（曝光 → 裁决，带受控原因码、traceId、时间），
 *    由 `persistWorkbenchEvent` 异步写入后端 append-only 表；写库失败只提示、绝不谎称已落库（真机联调见设计提案 v2.1）。
 *    金额与资金全程不进入本卡，事件体永不含金额字段，后端 `@JsonAnySetter` 双保险拒绝任何越界字段。
 *
 * 业界依据：Insurance Thought Leadership 2026 把「AI 建议采纳率」列为领先指标，把用户绕开系统
 * 列为预警；Duck Creek 指导要求达到 90% 人机一致率后再开 STP；NAIC Model Bulletin 要求
 * 每条 AI 影响的不利决定可解释、可审计、有人类复核 ⇒ 驳回/修改强制 ReasonType。
 */
export interface AiSuggestionCardProps {
  claimId: string;
  scene?: EventContext['scene'];
  /** 错误上抛给页面级事故条，避免同一熔断在首屏出现三条红色告警。 */
  onErrorChange?: (error: string | null) => void;
  /** 页面级事故条触发的重试信号（变化即重新读取）。 */
  retrySignal?: number;
  /** 错误已由页面级事故条呈现时，卡片内只保留中性说明，不再画第二条红条。 */
  suppressErrorAlert?: boolean;
  /**
   * 首屏紧凑模式：参与状态与建议摘要常驻，完整披露 + 采纳/驳回默认收起。
   *
   * <p>为什么不让页面再挂一个「摘要卡」：本组件自取披露与执行摘要，二次挂载会重复取数，
   * 并把曝光事件算两遍，直接污染服务端采纳率分母。收起而非复制，才能保持口径唯一。
   */
  defaultCollapsed?: boolean;
}

export function AiSuggestionCard({
  claimId, scene = 'case', onErrorChange, retrySignal = 0, suppressErrorAlert = false,
  defaultCollapsed = false,
}: AiSuggestionCardProps): ReactElement {
  const [disclosure, setDisclosure] = useState<AiDisclosure | null>(null);
  const [execution, setExecution] = useState<DecisionExecutionSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onErrorChangeRef = useRef(onErrorChange);
  onErrorChangeRef.current = onErrorChange;
  const reportError = useCallback((next: string | null) => {
    setError(next);
    onErrorChangeRef.current?.(next);
  }, []);
  const [open, setOpen] = useState(false);
  const [disposition, setDisposition] = useState<AiDisposition>('ADOPT');
  const [reasonCode, setReasonCode] = useState<ReasonType | undefined>(undefined);
  const [comment, setComment] = useState('');
  const [lastRecord, setLastRecord] = useState<string | null>(null);
  /** 最近一次裁决是否真正写库：true 落库 / false 仅本地 / null 尚未产生。 */
  const [lastPersisted, setLastPersisted] = useState<boolean | null>(null);
  const impressionSent = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    reportError(null);
    setExecution(null);
    // disclosure 与 execution 后端同源（都取「该案最近一次决策执行」）：
    // 无决策记录时 disclosure 返回 UNDETERMINED（非 404），而 execution 必然抛
    // CLAIM_DECISION_NOT_FOUND(404)。未决案件每次挂载都发一次注定 404 的请求，
    // 只会污染 console、拖慢首屏，且执行摘要在无披露时本就不渲染。
    // 故先取披露，只有存在可判定的决策事实才拉执行摘要；404 仍安全降级，不影响卡片。
    let disclosureResp: Awaited<ReturnType<typeof aiDisclosureApi.disclosure>> | null = null;
    try {
      disclosureResp = await aiDisclosureApi.disclosure(claimId);
    } catch (err) {
      reportError(resolveErrorMessage(err, 'AI 参与披露加载失败'));
    }
    const next = disclosureResp?.code === 200 ? (disclosureResp.data ?? null) : null;
    setDisclosure(next);
    if (next && next.involvement !== 'UNDETERMINED') {
      try {
        const e = await reviewTaskApi.execution(claimId);
        if (e?.code === 200) setExecution(e.data ?? null);
      } catch {
        // 执行摘要缺失时披露卡仍可独立展示，fail-closed 由 disclosure 四态保证。
      }
    }
    setLoading(false);
  }, [claimId, reportError]);

  // 页面级事故条点击「重试 AI」时只需递增信号；首挂由下面的 load effect 负责，不重复取数。
  const lastRetrySignal = useRef(retrySignal);
  useEffect(() => {
    if (retrySignal === lastRetrySignal.current) return;
    lastRetrySignal.current = retrySignal;
    void load();
  }, [retrySignal, load]);

  useEffect(() => {
    impressionSent.current = false;
    setDisclosure(null);
    setExecution(null);
    setLastRecord(null);
    setLastPersisted(null);
    void load();
  }, [load]);

  // 曝光是采纳率的分母：只在卡片真正渲染出建议后记录一次，避免 StrictMode 双挂载重复计数。
  useEffect(() => {
    if (!disclosure || scene === 'blind_label' || impressionSent.current) return;
    const built = buildImpressionEvent({
      claimId, traceId: disclosure.traceId, involvement: disclosure.involvement, scene,
    });
    if (built.ok) {
      emitWorkbenchEvent(built.event);
      impressionSent.current = true;
      // 异步落库（best-effort）：失败只记日志，不影响卡片展示，绝不谎称已落库。
      void persistWorkbenchEvent(built.event).then((pr) => {
        if (!pr.ok && pr.error && pr.error !== 'no-window') {
          console.warn('[AiSuggestionCard] 曝光事件写库失败：', pr.error);
        }
      });
    }
  }, [disclosure, scene, claimId]);

  const involvement = disclosure ? involvementMeta(disclosure.involvement) : null;
  const canDispose = disclosure?.involvement === 'AI_ASSISTED' && scene !== 'blind_label';
  const needsReason = disposition === 'REJECT' || disposition === 'MODIFY';

  const openDisposition = (next: AiDisposition) => {
    setDisposition(next);
    setReasonCode(undefined);
    setComment('');
    setOpen(true);
  };

  const submitDisposition = async () => {
    const built = buildDispositionEvent({
      claimId,
      traceId: disclosure?.traceId,
      involvement: disclosure?.involvement,
      scene,
      disposition,
      reasonCode,
      comment: comment.trim() || undefined,
      modifiedFields: disposition === 'MODIFY' ? ['decisionResult'] : undefined,
    });
    if (!built.ok) {
      message.error(built.error);
      return;
    }
    emitWorkbenchEvent(built.event);
    const base = `${built.event.disposition} · ${built.event.reasonCode ?? '无需原因码'} · ${built.event.at}`;
    const pr = await persistWorkbenchEvent(built.event);
    setLastPersisted(pr.ok);
    if (pr.ok) {
      setLastRecord(`${base} · ${pr.replayed ? '幂等重放（已存在同事件）' : '已落库'}`);
      message.success(pr.replayed ? '裁决事件已落库（幂等重放）' : '裁决事件已落库，服务端采纳率口径已更新');
    } else {
      setLastRecord(`${base} · 本地已记录但写库失败：${pr.error ?? '未知错误'}`);
      message.warning(`本地裁决事件已生成，但后端回流写库失败：${pr.error ?? '未知错误'}`);
    }
    setOpen(false);
  };

  // 刷新按钮带图标：antd 会给两字中文按钮自动插入空格，否则渲染成「刷 新」
  return (
    <Card
      title={<Space>AI 结论卡<Tag color="blue">AI 参与显著标识</Tag></Space>}
      extra={<Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>刷新</Button>}
      size="small"
    >
      {loading ? <Spin size="small" aria-label="读取决策事实" /> : null}
      {error && suppressErrorAlert ? (
        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 12, fontSize: 12 }}>
          AI 参与事实不可判断（详见页首事故条）。
        </Typography.Text>
      ) : error ? (
        <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />
      ) : null}

      {/* 读取失败后不再追加一条「暂无可判定事实」：那只是失败的后果，不是独立事实 */}
      {!loading && !error && !disclosure ? (
        defaultCollapsed ? (
          // 概览态：一句状态 + 一行口径即可；整块橙色 Alert 会把真正待办挤到首屏外。
          <div
            role="status"
            data-testid="ai-no-disclosure"
            style={{
              display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
              padding: '6px 10px', background: 'var(--claim-fill, rgba(250,173,20,0.08))',
              border: '1px solid var(--claim-border, rgba(250,173,20,0.25))', borderRadius: 6,
            }}
          >
            <Tag color="orange" style={{ marginInlineEnd: 0 }}>暂无可判定的 AI 参与事实</Tag>
            <span
              title="未取到决策披露记录。按 fail-closed 口径，这不代表「AI 未参与」，也不提供采纳动作。"
              style={{ fontSize: 12, color: 'var(--claim-text-secondary, inherit)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              未取到决策披露记录。按 fail-closed 口径，这不代表「AI 未参与」，也不提供采纳动作。
            </span>
          </div>
        ) : (
          <Alert
            type="warning"
            showIcon
            message="暂无可判定的 AI 参与事实"
            description="未取到决策披露记录。按 fail-closed 口径，这不代表「AI 未参与」，也不提供采纳动作。"
          />
        )
      ) : null}

      {disclosure && involvement ? (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          {defaultCollapsed && !canDispose ? (
            /*
              概览态且当前不可裁决：状态标签 + 单行口径 + 结论摘要。
              完整披露仍在下方折叠区；不因「查不清」就把整张卡染成警告块。
            */
            <div
              role="status"
              data-testid="ai-compact-status"
              style={{
                display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
                padding: '6px 10px', background: 'var(--claim-fill, rgba(250,173,20,0.08))',
                border: '1px solid var(--claim-border, rgba(250,173,20,0.25))', borderRadius: 6,
              }}
            >
              <Tag color={involvement.tone === 'warning' ? 'orange' : 'blue'} style={{ marginInlineEnd: 0 }}>
                {involvement.label}
              </Tag>
              <Tooltip title={involvement.hint}>
                <span
                  style={{
                    fontSize: 12, color: 'var(--claim-text-secondary, inherit)',
                    minWidth: 0, maxWidth: 520, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}
                >
                  {involvement.hint}
                </span>
              </Tooltip>
              <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 'auto' }}>
                决策结论：{execution?.decisionResult || disclosure.evidence.decisionResult || '未提供'}
                {' · '}置信度：{execution?.aiConfidence == null ? '后端未提供' : String(execution.aiConfidence)}
              </Typography.Text>
            </div>
          ) : (
            <Alert
              type={involvement.tone}
              showIcon
              message={involvement.label}
              description={involvement.hint}
            />
          )}
          {defaultCollapsed && canDispose ? (
            <Typography.Text style={{ fontSize: 12 }}>
              决策结论：{execution?.decisionResult || disclosure.evidence.decisionResult || '未提供'}
              {' · '}置信度：{execution?.aiConfidence == null ? '后端未提供' : String(execution.aiConfidence)}
            </Typography.Text>
          ) : null}
          {/* 完整披露与裁决：默认收起时首屏只留「参与状态 + 建议 + 置信度」 */}
          <Collapse
            size="small"
            defaultActiveKey={defaultCollapsed ? [] : ['full']}
            items={[{
              key: 'full',
              label: '完整披露与裁决',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <Descriptions size="small" column={2} bordered>
                    <Descriptions.Item label="决策结论">
                      {execution?.decisionResult || disclosure.evidence.decisionResult || '未提供'}
                    </Descriptions.Item>
                    <Descriptions.Item label="置信度">
                      {execution?.aiConfidence == null ? (
                        <Typography.Text type="secondary">后端未提供，不做估算</Typography.Text>
                      ) : (
                        <Space size={4}>
                          <span>{String(execution.aiConfidence)}</span>
                          <Typography.Text type="secondary">
                            {execution.confidenceSource || '来源未知'}
                          </Typography.Text>
                        </Space>
                      )}
                    </Descriptions.Item>
                    <Descriptions.Item label="分诊原因" span={2}>
                      {execution?.triageReason || <Typography.Text type="secondary">未提供</Typography.Text>}
                    </Descriptions.Item>
                    <Descriptions.Item label="决策图版本">{disclosure.evidence.graphVersion || '—'}</Descriptions.Item>
                    <Descriptions.Item label="规则版本">{disclosure.evidence.ruleVersion || '—'}</Descriptions.Item>
                    <Descriptions.Item label="轨迹节点数">{disclosure.evidence.traceNodeCount}</Descriptions.Item>
                    <Descriptions.Item label="traceId">{disclosure.traceId || '—'}</Descriptions.Item>
                    <Descriptions.Item label="AI 角色" span={2}>{disclosure.aiRole || '—'}</Descriptions.Item>
                    <Descriptions.Item label="人工最终决策" span={2}>{disclosure.humanFinalDecision || '—'}</Descriptions.Item>
                    <Descriptions.Item label="依据字段" span={2}>
                      {disclosure.evidence.generatedFields.length > 0
                        ? disclosure.evidence.generatedFields.join('、')
                        : '本次执行未登记生成字段'}
                    </Descriptions.Item>
                  </Descriptions>

                  {!canDispose ? (
                    <Alert
                      type="warning"
                      showIcon
                      message="当前不提供采纳 / 驳回"
                      description="只有「真实模型参与（AI_ASSISTED）」且不在盲标禁区时，才允许产生 AI 裁决回流；其余状态必须人工在作业页完成终审。"
                    />
                  ) : (
                    <Space wrap>
                      <Button type="primary" onClick={() => openDisposition('ADOPT')}>采纳</Button>
                      <Button danger onClick={() => openDisposition('REJECT')}>驳回</Button>
                      <Button onClick={() => openDisposition('MODIFY')}>修改后采纳</Button>
                      <Typography.Text type="secondary">金额与资金不在此卡决策</Typography.Text>
                    </Space>
                  )}

                  {lastRecord ? (
                    <Alert
                      type={lastPersisted === false ? 'warning' : 'success'}
                      showIcon
                      message={lastPersisted === false ? '本地裁决事件已生成 · 写库失败' : '裁决事件已登记'}
                      description={lastRecord}
                    />
                  ) : null}

                  <Alert
                    type="info"
                    showIcon
                    message="回流契约状态：事件总线 + 后端已落库"
                    description="曝光 / 采纳 / 驳回 / 修改记录为结构化事件（原因码、traceId、时间），并异步写入后端 append-only 表（/api/v1/claims/{claimId}/ai/feedback，网关已白名单），真实计入服务端采纳率；端点不触碰案件状态、不写资金、不含金额。写库失败只提示、绝不谎称已落库。"
                  />
                </Space>
              ),
            }]}
          />
        </Space>
      ) : null}

      <Modal
        title={`AI 建议 · ${disposition === 'ADOPT' ? '采纳' : disposition === 'REJECT' ? '驳回' : '修改后采纳'}`}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={submitDisposition}
        okButtonProps={{ disabled: needsReason && !reasonCode }}
        okText="记录裁决"
        cancelText="取消"
        destroyOnHidden
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Typography.Text>
            {needsReason
              ? '驳回与修改必须选择受控原因码（与后端 ReasonType 四值对齐），自由文本不能代替。'
              : '采纳可不填原因码；如填写将一并记录。'}
          </Typography.Text>
          <Radio.Group
            value={reasonCode}
            onChange={(e) => setReasonCode(e.target.value as ReasonType)}
            style={{ width: '100%' }}
          >
            <Space direction="vertical">
              {REASON_TYPES.map((code) => (
                <Radio key={code} value={code}>{REASON_LABELS[code]}（{code}）</Radio>
              ))}
            </Space>
          </Radio.Group>
          <Input.TextArea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={200}
            showCount
            placeholder="人工备注（可选，仅展示用，不进结构化回流）"
            rows={2}
          />
          <Typography.Text type="secondary">
            裁决事件会异步写入后端回流表（曝光 / 采纳 / 驳回 / 修改 + 受控原因码 + traceId），
            写库失败只提示；不改变案件结论与金额。
          </Typography.Text>
        </Space>
      </Modal>
    </Card>
  );
}
