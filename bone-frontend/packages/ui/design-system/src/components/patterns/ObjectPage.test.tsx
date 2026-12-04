import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ObjectPage } from './ObjectPage';

describe('ObjectPage', () => {
  const tabs = [
    { key: 'ov', label: '概览', content: <p>概览内容</p> },
    { key: 'rel', label: '关联记录', content: <p>关联内容</p>, count: 3 },
  ];

  it('渲染记录头、状态与页签', () => {
    render(
      <ObjectPage
        title="C-2026-001"
        subtitle="张某某 · 门诊医疗"
        status={<span>审核中</span>}
        tabs={tabs}
        activeTab="ov"
        onTabChange={() => {}}
      />
    );
    expect(screen.getByRole('heading', { name: 'C-2026-001' })).toBeInTheDocument();
    expect(screen.getByText('审核中')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /关联记录/ })).toBeInTheDocument();
    expect(screen.getByText('概览内容')).toBeInTheDocument();
  });

  it('切页签回调把 key 抛给调用方', async () => {
    const onTabChange = vi.fn();
    render(
      <ObjectPage title="C-1" tabs={tabs} activeTab="ov" onTabChange={onTabChange} />
    );
    await userEvent.click(screen.getByRole('tab', { name: /关联记录/ }));
    expect(onTabChange).toHaveBeenCalledWith('rel');
  });

  it('错误态优先于内容，并提供重试', async () => {
    const retry = vi.fn();
    render(
      <ObjectPage
        title="C-1"
        tabs={tabs}
        activeTab="ov"
        onTabChange={() => {}}
        error={{ message: '加载失败', code: 'CLAIM_NOT_FOUND', retry }}
      />
    );
    expect(screen.getByText('加载失败')).toBeInTheDocument();
    expect(screen.getByText(/CLAIM_NOT_FOUND/)).toBeInTheDocument();
    expect(screen.queryByText('概览内容')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
