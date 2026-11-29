import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, Empty, Input, Space, Table, Tag, Typography } from 'antd';
import { claimApi } from '../services/claimApi';
import { reviewTaskApi } from '../services/reviewTask';
import { aiDisclosureApi, involvementMeta } from '../services/aiDisclosure';
import { insurerPushApi } from '../services/settlement';
import { PageHeader } from '../components/PageHeader';
import { claimStatusMeta } from '../services/claimStatus';
import { explainNode } from '../services/decisionExplain';
import { consumptionReasonMeta } from '../services/decisionConsumption';
import { resolveErrorCode, resolveErrorMessage } from '@bone/shared-utils';
import { isSafeClaimId } from '../workbench/caseDeepLinks';

/**
 * 统一审计时间线（只读聚合）。
 *
 * <p>不做「另一个审计事件表」：后端已有决策执行、决策轨迹、AI 参与告知、保司推送 Outbox 视图与案件事实，
 * 这些是不可改写的既有留痕。本页只把五路只读结果合成一条按案件检索的时间线；没有时间戳的轨迹节点
 * 按 nodeSeq 展示，绝不伪造发生时间。新增审计表与字段属于 L3 契约变更，不在本页范围内。
 *
 * <p>默认脱敏：案件号只保留首尾片段；被保人标识不进入本页（额度/案件归属键，不是审计展示字段）。
 */
interface TimelineEntry {
  key: string;
  /** 可排序时间；null = 后端未提供，按来源顺序展示。 */
  at: string | null;
  kind: '案件事实' | '决策执行' | '决策轨迹' | 'AI 告知' | '保司推送';
  title: string;
  actor: string;
  detail: string;
  source: string;
}

/** 案件号默认脱敏：保留前 4 后 4，其余以 * 代替；空值返回「—」。 */
export function maskCaseId(value: string | null | undefined): string {
  if (!value) return '—';
  if (value.length <= 8) return `${value.slice(0, 2)}***`;
  return `${value.slice(0, 4)}***${value.slice(-4)}`;
}

function fmtTime(value: string | null | undefined): string {
  if (!value) return '未提供时间';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', { hour12: false });
}

/** 单路失败只记一行来源错误，不影响其他已取到的留痕——审计页最怕「一路 404 全屏空白」。 */
function failureEntry(source: string, error: unknown): TimelineEntry {
  const code = resolveErrorCode(error);
  return {
    key: `error:${source}`,
    at: null,
    kind: '案件事实',
    title: `${source}读取失败`,
    actor: '—',
    detail: code ? `${code} · ${resolveErrorMessage(error, '暂无可用信息')}` : resolveErrorMessage(error, '暂无可用信息'),
    source,
  };
}

export function AuditTimelinePage(): ReactElement {
  const [params, setParams] = useSearchParams();
  const rawId = params.get('claimId') ?? '';
  const [input, setInput] = useState(rawId);
  const [claimId, setClaimId] = useState(rawId);
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  /** 手动刷新计数：URL 未变时也要能重新取数（后端留痕可能刚写入）。 */
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setInput(rawId);
    setClaimId(rawId);
  }, [rawId]);

  const load = useCallback(async () => {
    const id = claimId.trim();
    if (!id) {
      setEntries([]);
      return;
    }
    setLoading(true);
    const [detailRes, execRes, traceRes, disclosureRes, pushRes] = await Promise.allSettled([
      claimApi.detail(id),
      reviewTaskApi.execution(id),
      reviewTaskApi.trace(id),
      aiDisclosureApi.disclosure(id),
      insurerPushApi.status(id),
    ]);
    const next: TimelineEntry[] = [];
    const add = (entry: TimelineEntry) => next.push(entry);
    const settled = <T,>(
      result: PromiseSettledResult<{ code?: number; message?: string; data?: T }>,
      source: string,
    ): T | null => {
      if (result.status === 'fulfilled' && result.value?.code === 200) {
        return result.value.data ?? null;
      }
      const reason = result.status === 'rejected' ? result.reason : new Error(result.value?.message ?? '返回异常');
      add(failureEntry(source, reason));
      return null;
    };

    const detail = settled(detailRes, '案件事实');
    const execution = settled(execRes, '决策执行');
    const traces = settled(traceRes, '决策轨迹');
    const disclosure = settled(disclosureRes, 'AI 告知');
    const push = settled(pushRes, '保司推送');

    const head = detail?.[0];
    if (head) {
      add({
        key: 'case-created',
        at: head.createdAt ?? null,
        kind: '案件事实',
        title: `案件受理 · ${maskCaseId(head.claimNo)}`,
        actor: head.firstReviewerId || '—',
        detail: `状态 ${claimStatusMeta(head.status).label}；同意撤回 ${head.consentWithdrawnFlag === 1 ? '是' : '否'}`,
        source: 'GET /claims/{claimId}',
      });
    }
    if (execution) {
      const consumption = consumptionReasonMeta(execution.consumptionReason);
      add({
        key: `execution:${execution.traceId}`,
        at: execution.finishedAt ?? null,
        kind: '决策执行',
        title: `决策执行 · ${execution.status}`,
        actor: '系统',
        detail: [
          `结论 ${execution.decisionResult}`,
          consumption ? `资金结论 ${consumption.label}` : null,
          execution.aiConfidence != null ? `置信度 ${execution.aiConfidence}` : null,
          execution.confidenceSource ? `来源 ${execution.confidenceSource}` : null,
          execution.triageReason ? `分诊原因 ${execution.triageReason}` : null,
        ]
          .filter(Boolean)
          .join('；'),
        source: 'GET /review/tasks/{claimId}/execution',
      });
    }
    for (const node of traces ?? []) {
      const facts = explainNode(node).map((f) => `${f.label}=${f.value}`).join('；');
      add({
        key: `trace:${node.traceId}:${node.nodeSeq}`,
        at: null,
        kind: '决策轨迹',
        title: `#${node.nodeSeq} ${node.nodeName} · ${node.actionResult}`,
        actor: '系统',
        detail: [node.inputSummary, facts].filter(Boolean).join('；'),
        source: 'GET /review/tasks/{claimId}/trace',
      });
    }
    if (disclosure) {
      add({
        key: `disclosure:${disclosure.traceId || 'none'}`,
        at: disclosure.evidence.finishedAt ?? null,
        kind: 'AI 告知',
        title: `AI 参与 · ${involvementMeta(disclosure.involvement).label}`,
        actor: '系统',
        detail: `${disclosure.involvementReason}；${disclosure.humanFinalDecision}`,
        source: 'GET /claims/{claimId}/decision/disclosure',
      });
    }
    if (push) {
      add({
        key: `push:${push.outboxId}`,
        at: push.createdAt ?? null,
        kind: '保司推送',
        title: `保司推送 · ${push.status}`,
        actor: '系统',
        detail: `重试 ${push.retryCount ?? 0} 次；${maskCaseId(push.claimNo)}`,
        source: 'GET /claims/{claimId}/insurer-push',
      });
    }

    // 有时间的在前、同时间按来源稳定顺序；无时间的轨迹节点保持 nodeSeq 顺序附在后面。
    next.sort((a, b) => {
      if (a.at && b.at) return b.at.localeCompare(a.at);
      if (a.at) return -1;
      if (b.at) return 1;
      return 0;
    });
    setEntries(next);
    setLoading(false);
    // reloadKey 只用于触发重取，函数体不读它；这是显式刷新按钮的契约，不是遗漏依赖。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claimId, reloadKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return entries.filter((e) => {
      if (q && ![e.title, e.detail, e.actor, e.kind].some((v) => v.toLowerCase().includes(q))) {
        return false;
      }
      if (from && (!e.at || e.at.slice(0, 10) < from)) return false;
      if (to && (!e.at || e.at.slice(0, 10) > to)) return false;
      return true;
    });
  }, [entries, keyword, from, to]);

  const open = () => {
    const id = input.trim();
    if (!isSafeClaimId(id)) {
      setParams({ claimId: '', tab: 'audit' });
      return;
    }
    setParams({ claimId: id });
    setClaimId(id);
  };

  return (
    <div style={{ padding: 24 }}>
      <PageHeader
        title="审计时间线"
        description="按案件聚合既有留痕：案件事实 · 决策执行 · 决策轨迹 · AI 告知 · 保司推送"
        extra={<Button onClick={() => setReloadKey((k) => k + 1)} disabled={!claimId}>刷新</Button>}
      />
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="只读聚合，不新增审计事件表"
        description="时间取自各端点已落库事实；轨迹节点无时间戳时按节点序号展示，不推算发生时间。案件号默认脱敏，被保人标识不展示。"
      />
      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap>
          <Input
            aria-label="案件 ID"
            placeholder="案件 ID（数字/字母/短横线，≤64 位）"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPressEnter={open}
            style={{ width: 300 }}
          />
          <Button type="primary" onClick={open}>查询</Button>
          <Input
            aria-label="时间线关键字"
            allowClear
            placeholder="按事项/结论/操作人筛选"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            style={{ width: 220 }}
          />
          <Input aria-label="起始日期" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input aria-label="截止日期" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Space>
      </Card>
      <Card size="small">
        <Table<TimelineEntry>
          aria-label="审计时间线"
          rowKey="key"
          loading={loading}
          dataSource={visible}
          pagination={{ pageSize: 20, showTotal: (t) => `共 ${t} 条留痕` }}
          locale={{ emptyText: <Empty description={claimId ? '该案暂无可用留痕' : '请输入案件 ID'} /> }}
          columns={[
            {
              title: '时间',
              dataIndex: 'at',
              width: 190,
              render: (v: string | null) => <Typography.Text type="secondary">{fmtTime(v)}</Typography.Text>,
            },
            {
              title: '类别',
              dataIndex: 'kind',
              width: 110,
              render: (v: TimelineEntry['kind']) => <Tag color="blue">{v}</Tag>,
            },
            { title: '事项', dataIndex: 'title', width: 280 },
            { title: '操作人', dataIndex: 'actor', width: 120 },
            { title: '事实摘要', dataIndex: 'detail', ellipsis: { showTitle: true } },
            {
              title: '来源',
              dataIndex: 'source',
              width: 260,
              render: (v: string) => <Typography.Text type="secondary">{v}</Typography.Text>,
            },
          ]}
        />
      </Card>
    </div>
  );
}
