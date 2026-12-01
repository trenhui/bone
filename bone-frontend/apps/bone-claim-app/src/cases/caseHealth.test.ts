import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  EMPTY_CASE_TAB_HEALTH_STATE,
  mergeCaseTabHealth,
  useCaseSectionHealth,
} from './caseHealth';

describe('mergeCaseTabHealth', () => {
  it('换案件时清空旧角标，不用上一案的绿灯冒充新案事实', () => {
    const first = mergeCaseTabHealth(
      EMPTY_CASE_TAB_HEALTH_STATE, 'A', { fund: 'ok' }, 'section',
    );
    expect(first.health.fund).toBe('ok');

    const switched = mergeCaseTabHealth(first, 'B', { overview: 'loading' }, 'overview');
    expect(switched.health).toEqual({ overview: 'loading' });
    expect(switched.sectionOwned.fund).toBeUndefined();
  });

  it('作业页上报后取得口径所有权，概览旁证不得把失败盖回绿灯', () => {
    const overview = mergeCaseTabHealth(
      EMPTY_CASE_TAB_HEALTH_STATE, 'A', { material: 'ok' }, 'overview',
    );
    const section = mergeCaseTabHealth(overview, 'A', { material: 'error' }, 'section');
    expect(section.health.material).toBe('error');

    const refreshed = mergeCaseTabHealth(section, 'A', { material: 'ok' }, 'overview');
    expect(refreshed.health.material).toBe('error');
  });
});

describe('useCaseSectionHealth', () => {
  it('同一案件同一状态只上报一次，换案件后即使状态相同也重新上报', () => {
    const report = vi.fn();
    const { rerender } = renderHook(
      ({ claimId, status }) => useCaseSectionHealth(claimId, status, report),
      { initialProps: { claimId: 'A', status: 'ok' as const } },
    );
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenLastCalledWith('ok');

    rerender({ claimId: 'A', status: 'ok' as const });
    expect(report).toHaveBeenCalledTimes(1);

    rerender({ claimId: 'B', status: 'ok' as const });
    expect(report).toHaveBeenCalledTimes(2);
  });

  it('未选案件或状态未知时不上报，避免假绿/假红', () => {
    const report = vi.fn();
    renderHook(() => useCaseSectionHealth(undefined, 'ok', report));
    renderHook(() => useCaseSectionHealth('A', undefined, report));
    expect(report).not.toHaveBeenCalled();
  });
});
