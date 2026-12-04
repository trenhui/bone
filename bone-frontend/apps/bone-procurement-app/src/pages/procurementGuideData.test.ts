// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  FAQ_ITEMS,
  GUIDE_STEPS,
  stateTransitionRules,
  stepsForRole,
} from './procurementGuideData';

describe('采购流程指引数据（能力状态诚实）', () => {
  it('八个环节覆盖 P2P、供应商治理与角色准入，未接入环节不提供路由', () => {
    expect(GUIDE_STEPS).toHaveLength(8);
    for (const step of GUIDE_STEPS) {
      if (step.capability === 'unavailable') {
        expect(step.route, `${step.key} 不应有路由`).toBeUndefined();
        expect(step.extraRoute).toBeUndefined();
      } else {
        expect(step.route, `${step.key} 缺少真实入口`).toBeTruthy();
      }
    }
  });

  it('培训材料对标内容明确标注能力状态', () => {
    const benchmarks = GUIDE_STEPS.filter((s) => s.benchmark);
    expect(benchmarks.length).toBeGreaterThanOrEqual(4);
    for (const step of benchmarks) {
      // 对标文案必须诚实：要么明确标注未实现/部分实现，要么明确标注已实现/已落地，禁止模糊描述
      expect(step.benchmark).toMatch(/未实现|未全部实现|未落地|未接入|对标|勿据此操作|已实现|已落地/);
    }
  });

  it('角色筛选按真实责任人收敛', () => {
    const finance = stepsForRole('finance');
    expect(finance.map((s) => s.key)).toContain('invoice-payment');
    expect(finance.map((s) => s.key)).not.toContain('sourcing');
    expect(stepsForRole('all')).toHaveLength(GUIDE_STEPS.length);
  });

  it('状态规则取自 purchaseView 投影，不另写一套', () => {
    const po = stateTransitionRules('po');
    expect(po).toContain('DRAFT → 提交、取消');
    expect(po).toContain('APPROVED → 下达、取消');
    expect(po).toContain('SENT → 无前端动作入口');
    expect(stateTransitionRules('pr')).toContain('APPROVED → 转采购订单');
  });

  it('FAQ 的链接只指向已注册路由集合', () => {
    const known = new Set([
      '/transactions',
      '/catalog',
      '/sourcing',
      '/contract-review',
      '/contracts',
      '/fulfillment',
      '/receiving-payments',
      '/supplier-risk',
      '/supplier-onboarding',
      '/competence',
      '/guide',
    ]);
    for (const item of FAQ_ITEMS) {
      if (item.route) expect(known.has(item.route), `${item.question} 指向未知路由`).toBe(true);
    }
  });
});
