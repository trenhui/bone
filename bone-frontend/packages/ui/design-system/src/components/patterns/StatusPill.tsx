import type { ReactElement } from 'react';
import { Tag } from 'antd';
import type { StatusTone, StatusVocabulary } from './types';

const TONE_COLOR: Record<StatusTone, string> = {
  success: 'success',
  warning: 'warning',
  danger: 'error',
  info: 'processing',
  neutral: 'default',
};

export interface StatusPillProps {
  /** 后端状态码（枚举值），不是展示文案。 */
  status: string;
  /** 该聚合根的状态词表。 */
  vocabulary: StatusVocabulary;
  className?: string;
}

/**
 * 状态标签。
 *
 * 词表里查不到的状态**不猜文案**：直接显示原始码并标为中性色。
 * 原因见 BONE 错误码口径——前端自造一个「看起来对」的中文，会把契约缺口藏起来；
 * 显示原始码才能让联调第一时间发现「后端加了状态、前端词表没跟」。
 */
export function StatusPill({ status, vocabulary, className }: StatusPillProps): ReactElement {
  const meta = vocabulary[status];
  if (!meta) {
    return (
      <Tag className={className} data-status={status} title={`未登记的状态码：${status}`}>
        {status || '—'}
      </Tag>
    );
  }
  return (
    <Tag className={className} color={TONE_COLOR[meta.tone]} data-status={status} title={meta.hint}>
      {meta.label}
    </Tag>
  );
}
