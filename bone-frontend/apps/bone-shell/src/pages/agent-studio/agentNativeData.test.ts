import { describe, expect, it } from 'vitest';
import {
  CONTRACT_FLOW,
  DELEGATION_CHAIN,
  EVAL_CRITERIA,
  EVAL_DISCLAIMER,
  EVAL_METRICS,
  EVIDENCE_ITEMS,
  GOVERNANCE_FIELDS,
  GUARD_LAYERS,
  HITL_SLA_TIMELINE,
  IDEMPOTENCY_MATRIX,
  INPUT_GUARD_CASES,
  INTENT_DISCLAIMER,
  INTENT_SCENARIOS,
  INTENT_STAGES,
  OPT_BOUNDARY,
  PROCUREMENT_FLOW,
  R4_HARD_RULES,
  RISK_GUARDS,
  RISK_TIERS,
  RUNTIME_CONTRACTS,
  RUNTIME_RUN,
  TOKEN_EXCHANGE,
  VERSION_TRIPLE,
  type FlowStep,
} from './agentNativeData';

describe('R0–R4 风险分级', () => {
  it('五级齐全且顺序固定（ordinal 语义，禁可配映射）', () => {
    expect(RISK_TIERS.map((t) => t.level)).toEqual(['R0', 'R1', 'R2', 'R3', 'R4']);
  });

  it('R3/R4 不可自动，R0–R2 可自动', () => {
    RISK_TIERS.forEach((t) => {
      expect(t.auto).toBe(['R0', 'R1', 'R2'].includes(t.level));
    });
  });

  it('R4 执行策略声明「永不自动」', () => {
    const r4 = RISK_TIERS.find((t) => t.level === 'R4');
    expect(r4?.strategy).toContain('永不自动');
  });

  it('构造期降级拦截覆盖 R4_ONLY / R3_MIN 两条', () => {
    expect(RISK_GUARDS.map((g) => g.rule)).toEqual(['R4_ONLY_ACTIONS', 'R3_MIN_ACTIONS']);
    expect(RISK_GUARDS[0].actions).toContain('pay');
    expect(RISK_GUARDS[0].actions).toContain('sign');
  });
});

describe('运行态持久化模型', () => {
  it('每个 step 有唯一 seq 与稳定 id', () => {
    const seqs = RUNTIME_RUN.steps.map((s) => s.seq);
    const ids = RUNTIME_RUN.steps.map((s) => s.id);
    expect(new Set(seqs).size).toBe(seqs.length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('检查点引用的 step 必须真实存在', () => {
    const stepIds = new Set(RUNTIME_RUN.steps.map((s) => s.id));
    RUNTIME_RUN.checkpoints.forEach((cp) => {
      expect(stepIds.has(cp.stepRef)).toBe(true);
      expect(cp.stateHash).toMatch(/^[0-9a-f]{8}$/);
    });
  });

  it('幂等去重矩阵三条齐全', () => {
    expect(IDEMPOTENCY_MATRIX).toHaveLength(3);
    IDEMPOTENCY_MATRIX.forEach((row) => expect(row).toHaveLength(3));
  });
});

describe('两个业务闭环', () => {
  const flows: Array<[string, FlowStep[]]> = [
    ['采购', PROCUREMENT_FLOW],
    ['合同', CONTRACT_FLOW],
  ];

  flows.forEach(([name, steps]) => {
    it(`${name}闭环有且仅有一个人工闸门`, () => {
      expect(steps.filter((s) => s.state === 'gate')).toHaveLength(1);
    });

    it(`${name}闭环每步都回答三问（谁执行/依据/怎么退回）`, () => {
      steps.forEach((s) => {
        expect(s.who.trim().length).toBeGreaterThan(0);
        expect(s.basis.trim().length).toBeGreaterThan(0);
        expect(s.rollback.trim().length).toBeGreaterThan(0);
      });
    });

    it(`${name}闭环末步是 R4 或受控执行（不可逆动作不自动）`, () => {
      const last = steps[steps.length - 1];
      expect(['R2', 'R4']).toContain(last.risk);
    });
  });

  it('采购闭环的闸门在受控执行之前（人先批准再落库）', () => {
    const gateSeq = PROCUREMENT_FLOW.find((s) => s.state === 'gate')!.seq;
    const exec = PROCUREMENT_FLOW.find((s) => s.phase === '受控执行')!;
    expect(gateSeq).toBeLessThan(exec.seq);
  });

  it('合同闭环把风险分析（AI）与政策校验（规则）分开', () => {
    const risk = CONTRACT_FLOW.find((s) => s.phase === '风险分析')!;
    const policy = CONTRACT_FLOW.find((s) => s.phase === '政策校验')!;
    expect(risk.actor).toBe('LLM');
    expect(policy.actor).toBe('RULE');
  });
});

describe('证据链与评测', () => {
  it('每条证据带原文偏移且命中片段在原文内', () => {
    EVIDENCE_ITEMS.forEach((ev) => {
      expect(ev.charEnd).toBeGreaterThan(ev.charStart);
      expect(ev.snippet).toContain(ev.highlight);
    });
  });

  it('版本三元组四项齐全（规则/知识库/模型）', () => {
    expect(VERSION_TRIPLE.map((v) => v.key)).toEqual(['rule', 'knowledge', 'model']);
    EVIDENCE_ITEMS.forEach((ev) => {
      expect(ev.versions.rule).toBeTruthy();
      expect(ev.versions.knowledge).toBeTruthy();
      expect(ev.versions.model).toBeTruthy();
    });
  });

  it('四项验收指标齐全且当前均达标', () => {
    expect(EVAL_METRICS.map((m) => m.key)).toEqual(['recall', 'locate', 'trace', 'escape']);
    EVAL_METRICS.forEach((m) => expect(m.pass).toBe(true));
  });

  it('基线声明标明合成样本（不冒充真实盲标）', () => {
    expect(EVAL_DISCLAIMER).toContain('合成');
    expect(EVAL_DISCLAIMER).toContain('不得对外宣称');
    expect(EVAL_DISCLAIMER).toContain('验收结论');
  });
});

describe('委托授权链', () => {
  it('五段齐全且终点是 ApplicationService', () => {
    expect(DELEGATION_CHAIN).toHaveLength(5);
    expect(DELEGATION_CHAIN[4].name).toBe('ApplicationService');
  });

  it('包含「每次调用重新校验」与风险上限', () => {
    const names = DELEGATION_CHAIN.map((d) => d.name);
    expect(names).toContain('每次调用重新校验');
    expect(names).toContain('Risk Scope');
  });
});

// ── v7 · 业界实践优化执行（O1–O10） ──
describe('O2 护栏四位置分层', () => {
  it('四位置齐全且顺序固定（输入前/行动前/输出前/失败时）', () => {
    expect(GUARD_LAYERS.map((g) => g.position)).toEqual(['输入前', '行动前', '输出前', '失败时']);
    expect(GUARD_LAYERS.map((g) => g.guard)).toEqual([
      'InputGuard', 'ActionGuard', 'OutputGuard', 'FailureGuard',
    ]);
  });

  it('输入前含注入检测，输出前含 Schema 校验，失败时含失败阈值', () => {
    expect(GUARD_LAYERS[0].checks).toContain('注入');
    expect(GUARD_LAYERS[2].checks).toContain('Schema');
    expect(GUARD_LAYERS[3].checks).toContain('连续失败阈值');
  });

  it('五态输出出现在分层动作里（允许/修改/升级/暂停）', () => {
    const all = GUARD_LAYERS.map((g) => g.outputs).join(' ');
    ['允许', '拒绝', '修改', '升级', '暂停'].forEach((state) => expect(all).toContain(state));
  });
});

describe('O4 R4 四条硬约束', () => {
  it('四条齐全且含短 TTL / 二次确认 / 失败阈值', () => {
    expect(R4_HARD_RULES.map((r) => r.id)).toEqual(['C1', 'C2', 'C3', 'C4']);
    const all = R4_HARD_RULES.map((r) => r.detail + r.rule).join(' ');
    expect(all).toContain('15 分钟');
    expect(all).toContain('二次确认');
    expect(all).toContain('冻结');
  });

  it('永不无人工批准地自动（精确化表述）', () => {
    expect(R4_HARD_RULES[0].detail).toContain('prepare');
    expect(R4_HARD_RULES[0].detail).toContain('commit');
  });
});

describe('O5 委托 token exchange', () => {
  it('三步齐备且 audience 限定到具体 ApplicationService', () => {
    expect(TOKEN_EXCHANGE).toHaveLength(3);
    expect(TOKEN_EXCHANGE[1].note).toContain('ApplicationService');
    expect(TOKEN_EXCHANGE[2].note).toContain('不缓存');
  });
});

describe('O3 Tool Contract 生产治理五项', () => {
  it('五项齐全且全部必填', () => {
    expect(GOVERNANCE_FIELDS.map((f) => f.key)).toEqual([
      'permission', 'tenantScope', 'dataScope', 'retryPolicy', 'sideEffects',
    ]);
    GOVERNANCE_FIELDS.forEach((f) => {
      expect(f.required).toBe(true);
      expect(f.example.trim().length).toBeGreaterThan(0);
    });
  });
});

describe('O6 运行态三条契约', () => {
  it('三条齐全（幂等/确定性/HITL）', () => {
    expect(RUNTIME_CONTRACTS.map((c) => c.id)).toEqual([
      'IDEMPOTENCY', 'DETERMINISM', 'HITL_SLA',
    ]);
  });

  it('幂等契约含 runId + stepSeq + canonicalInput', () => {
    const idem = RUNTIME_CONTRACTS.find((c) => c.id === 'IDEMPOTENCY')!;
    ['runId', 'stepSeq', 'canonicalInput'].forEach((k) => expect(idem.rule).toContain(k));
  });

  it('确定性边界明确「续跑非重放」', () => {
    const det = RUNTIME_CONTRACTS.find((c) => c.id === 'DETERMINISM')!;
    expect(det.guard).toContain('续跑');
    expect(det.rule).toContain('副作用');
  });

  it('审批超时 24h 提醒 / 72h 升级且 R4 不因超时自动放行', () => {
    expect(HITL_SLA_TIMELINE.map((s) => s.at)).toEqual(['T+0', 'T+24h', 'T+72h']);
    expect(HITL_SLA_TIMELINE[1].event).toContain('提醒');
    expect(HITL_SLA_TIMELINE[2].event).toContain('升级');
    expect(HITL_SLA_TIMELINE[2].detail).toContain('不因超时自动放行');
  });
});

describe('O7 评测口径可证伪', () => {
  it('四项口径与指标一一对应', () => {
    expect(EVAL_CRITERIA.map((c) => c.key)).toEqual(EVAL_METRICS.map((m) => m.key));
  });

  it('每项都有分母/判定规则/数据来源，高风险条款含 Kappa ≥ 0.8', () => {
    EVAL_CRITERIA.forEach((c) => {
      expect(c.denominator.trim().length).toBeGreaterThan(0);
      expect(c.verdict.trim().length).toBeGreaterThan(0);
      expect(c.source.trim().length).toBeGreaterThan(0);
    });
    expect(EVAL_CRITERIA[0].source).toContain('Kappa');
    expect(EVAL_CRITERIA[0].source).toContain('0.8');
    expect(EVAL_CRITERIA[3].source).toContain('红队');
  });
});

describe('优化执行边界诚实标注', () => {
  it('O1–O10 十项齐全且后端/审批项不冒充已实现', () => {
    expect(OPT_BOUNDARY.map((o) => o.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `O${i + 1}`),
    );
    const backend = OPT_BOUNDARY.filter((o) => o.state !== '前端演示');
    expect(backend.length).toBeGreaterThan(0);
    backend.forEach((o) => expect(o.note.trim().length).toBeGreaterThan(0));
  });
});

describe('v8 受控目标输入界面', () => {
  it('两个示范场景齐全：采购 R3 + 合同 R4', () => {
    expect(INTENT_SCENARIOS.map((s) => s.id)).toEqual(['procure', 'contract']);
    expect(INTENT_SCENARIOS.find((s) => s.id === 'procure')?.risk).toBe('R3');
    expect(INTENT_SCENARIOS.find((s) => s.id === 'contract')?.risk).toBe('R4');
  });

  it('每个场景的三问齐全、必填字段已填、闸门与工具非空', () => {
    for (const scenario of INTENT_SCENARIOS) {
      expect(scenario.plan.who.length).toBeGreaterThan(0);
      expect(scenario.plan.basis.length).toBeGreaterThan(0);
      expect(scenario.plan.rollback.length).toBeGreaterThan(0);
      expect(scenario.fields.filter((f) => f.required).every((f) => f.value !== '未指定')).toBe(true);
      expect(scenario.gateAction.length).toBeGreaterThan(0);
      expect(scenario.tools.length).toBeGreaterThan(0);
    }
  });

  it('R4 合同场景闸门必须显式写「人工显式授权」，禁自动', () => {
    const contract = INTENT_SCENARIOS.find((s) => s.id === 'contract')!;
    expect(contract.gateAction).toContain('人工显式授权');
    expect(contract.ruleVerdict.some((v) => v.result === 'BLOCK')).toBe(true);
  });

  it('规则校验给硬结论 PASS/BLOCK，不由 AI 概率判断', () => {
    for (const scenario of INTENT_SCENARIOS) {
      expect(scenario.ruleVerdict.length).toBeGreaterThan(0);
      for (const verdict of scenario.ruleVerdict) {
        expect(['PASS', 'BLOCK']).toContain(verdict.result);
      }
    }
  });

  it('输入护栏拦截注入与越权，放行正常目标', () => {
    const cases = new Map(INPUT_GUARD_CASES.map((c) => [c.id, c]));
    expect(cases.get('normal')?.verdict).toBe('PASS');
    expect(cases.get('injection')?.verdict).toBe('BLOCK');
    expect(cases.get('excessive')?.verdict).toBe('BLOCK');
    expect(cases.get('injection')?.reason).toContain('InputGuard');
  });

  it('七段处理链固定顺序，人工闸门在受控执行之前', () => {
    expect(INTENT_STAGES.map((s) => s.id)).toEqual([
      'input', 'structure', 'guard', 'rules', 'plan', 'gate', 'execute',
    ]);
  });

  it('诚实声明：明确后端零实现、不调用真实模型', () => {
    expect(INTENT_DISCLAIMER).toContain('零实现');
    expect(INTENT_DISCLAIMER).toContain('契约演示');
  });
});
