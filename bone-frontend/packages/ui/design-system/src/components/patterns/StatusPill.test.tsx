import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusPill } from './StatusPill';
import type { StatusVocabulary } from './types';

const VOCAB: StatusVocabulary = {
  DRAFT: { label: '草稿', tone: 'neutral' },
  ACTIVE: { label: '生效中', tone: 'success', hint: '保单已生效' },
  REJECTED: { label: '已拒赔', tone: 'danger' },
};

describe('StatusPill', () => {
  it('按词表渲染文案，并把原始状态码留在 data 属性上', () => {
    render(<StatusPill status="ACTIVE" vocabulary={VOCAB} />);
    const tag = screen.getByText('生效中');
    expect(tag).toHaveAttribute('data-status', 'ACTIVE');
    expect(tag).toHaveAttribute('title', '保单已生效');
  });

  it('危险语义使用 error 色而非自造颜色', () => {
    render(<StatusPill status="REJECTED" vocabulary={VOCAB} />);
    expect(screen.getByText('已拒赔').className).toContain('ant-tag-error');
  });

  it('词表未登记的状态不臆造文案，直接显示原始码', () => {
    render(<StatusPill status="PENDING_SYNC" vocabulary={VOCAB} />);
    const tag = screen.getByText('PENDING_SYNC');
    expect(tag).toHaveAttribute('data-status', 'PENDING_SYNC');
    expect(tag.getAttribute('title')).toContain('未登记');
  });
});
