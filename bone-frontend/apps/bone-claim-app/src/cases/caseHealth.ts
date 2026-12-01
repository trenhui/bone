import { useEffect, useRef } from 'react';
import type { CaseTab } from '../workbench/caseDeepLinks';

/** Tab 角标只表达「观测到的取数状态」，不猜测尚未取数的 Tab。 */
export type CaseTabHealthStatus = 'loading' | 'error' | 'ok';
export type CaseTabHealth = Partial<Record<CaseTab, CaseTabHealthStatus>>;

type HealthSource = 'overview' | 'section';

export interface CaseTabHealthState {
  claimId: string | null;
  health: CaseTabHealth;
  /** 作业页已亲自上报过的 Tab：概览的旁证不得再覆盖它的真实状态。 */
  sectionOwned: Partial<Record<CaseTab, boolean>>;
}

export const EMPTY_CASE_TAB_HEALTH_STATE: CaseTabHealthState = {
  claimId: null,
  health: {},
  sectionOwned: {},
};

/**
 * 合并健康状态：换案件整体重置；作业页一旦上报即取得该 Tab 的口径所有权。
 *
 * <p>概览为了首屏可用会顺带读取影像/理算/额度，给出旁证；但作业页自己取数失败时，
 * 必须以作业页为准，否则「概览成功 + 作业页 503」会被旁证盖成绿灯。
 */
export function mergeCaseTabHealth(
  state: CaseTabHealthState,
  claimId: string | null,
  patch: CaseTabHealth,
  source: HealthSource,
): CaseTabHealthState {
  const base = state.claimId === claimId
    ? state
    : { claimId, health: {}, sectionOwned: {} };
  const health: CaseTabHealth = { ...base.health };
  const sectionOwned = { ...base.sectionOwned };

  (Object.keys(patch) as CaseTab[]).forEach((tab) => {
    const status = patch[tab];
    if (source === 'overview' && sectionOwned[tab]) return;
    if (status == null) delete health[tab];
    else health[tab] = status;
    if (source === 'section') sectionOwned[tab] = true;
  });

  return { claimId, health, sectionOwned };
}

/**
 * 作业页把自身取数状态上抛给案件页。
 *
 * <p>只在状态或案件变化时上报，避免父组件重渲染造成无意义 setState；
 * 同一案件 reload 后又回到相同状态时，因为中间经过 loading，仍会正常上报。
 */
export function useCaseSectionHealth(
  claimId: string | undefined,
  status: CaseTabHealthStatus | undefined,
  report?: (status: CaseTabHealthStatus) => void,
): void {
  const reportRef = useRef(report);
  useEffect(() => {
    reportRef.current = report;
  }, [report]);

  const lastRef = useRef<{ claimId?: string; status?: CaseTabHealthStatus }>({});
  useEffect(() => {
    if (!report || !claimId || !status) return;
    const last = lastRef.current;
    if (last.claimId === claimId && last.status === status) return;
    lastRef.current = { claimId, status };
    reportRef.current?.(status);
  }, [report, claimId, status]);

  // 换案件后同一状态也要重新上报，否则新案件会继承旧案件的角标。
  useEffect(() => {
    lastRef.current = { claimId, status: undefined };
  }, [claimId]);
}
