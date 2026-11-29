// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { evidenceLocatorsOf, explainNode } from './decisionExplain';

/**
 * 决策轨迹「人话化」与后端 RuleCheckNodeHandler 输出的跨层契约测试（前后端联调）。
 *
 * 后端 `RuleCheckNodeHandler` 把图筛查结果写进 `decision_trace.output` JSON：
 * `graphAvailable`（本次是否真实执行）、`graphHit`（是否命中团伙）、`graphClusterId`（团伙标识，仅 available&&hit 非空）。
 * 本测试用后端输出的真实字段形状喂给前端解释器，锁定三件事：
 *  1. 未集成/未执行 →  muted，「未执行」，不谎称「无风险」；
 *  2. 已执行无命中 →  good，「已执行」，且**不**渲染团伙标识（null 不得被解读为已筛查结果）；
 *  3. 已执行且命中 → 带出团伙标识并标注「本地筛查」，语气 bad（风险方向）。
 */
const ruleCheckNode = (output: Record<string, unknown>) => ({
  nodeName: 'RuleCheck',
  output: JSON.stringify(output),
});

describe('explainNode · RuleCheck 图筛查跨层契约', () => {
  it('图筛查未执行：显示「未执行」muted，不渲染团伙标识', () => {
    const facts = explainNode(
      ruleCheckNode({
        ruleConflict: false,
        riskHit: false,
        fraudGatePassed: false,
        fraudGateReason: 'ANTI_FRAUD_CAPABILITY_MISSING',
        graphAvailable: false,
        graphHit: false,
        graphClusterId: null,
      }),
    );
    const graph = facts.find((f) => f.label === '图筛查');
    expect(graph).toMatchObject({ value: '未执行', tone: 'muted' });
    expect(facts.some((f) => f.label === '图筛查团伙')).toBe(false);
  });

  it('图筛查已执行无命中：显示「已执行」good，不渲染团伙标识', () => {
    const facts = explainNode(
      ruleCheckNode({
        ruleConflict: false,
        riskHit: false,
        fraudGatePassed: false,
        graphAvailable: true,
        graphHit: false,
        graphClusterId: null,
      }),
    );
    expect(facts.find((f) => f.label === '图筛查')).toMatchObject({
      value: '已执行',
      tone: 'good',
    });
    expect(facts.some((f) => f.label === '图筛查团伙')).toBe(false);
  });

  it('图筛查命中团伙：带出 clusterId 并标注本地筛查，语气 bad', () => {
    const facts = explainNode(
      ruleCheckNode({
        ruleConflict: false,
        riskHit: true,
        fraudGatePassed: false,
        fraudGateReason: 'RISK_HIT',
        graphAvailable: true,
        graphHit: true,
        graphClusterId: 'INV-a1b2c3d4e5f60718',
      }),
    );
    const cluster = facts.find((f) => f.label === '图筛查团伙');
    expect(cluster).toBeDefined();
    expect(cluster!.value).toContain('INV-a1b2c3d4e5f60718');
    expect(cluster!.value).toContain('本地筛查');
    expect(cluster!.tone).toBe('bad');
  });

  it('旧轨迹（无 graphClusterId 字段）：向后兼容，不渲染团伙事实', () => {
    const facts = explainNode(
      ruleCheckNode({ ruleConflict: false, riskHit: false, fraudGatePassed: false }),
    );
    expect(facts.some((f) => f.label === '图筛查团伙')).toBe(false);
    expect(facts.some((f) => f.label === '图筛查')).toBe(false);
  });
});

/**
 * P0-B：证据锚点页码级定位的判别力。
 *
 * 后端仅在材料真实带出 pageNo 时写入 `evidenceLocators` / `aiFacts.pageNo`，无坐标为空数组。
 * 前端若对旧轨迹补默认页，就是把「不知道在第几页」伪装成「在第 1 页」——幻觉比缺值更危险。
 */
const aiNode = (output: Record<string, unknown>) => ({
  nodeName: 'AiAssess',
  output: JSON.stringify(output),
});

describe('explainNode · 证据锚点页码定位', () => {
  it('AI 节点：aiFacts 带 pageNo/lineNo → 产出锚点 fact，发票号与页码行号上屏', () => {
    const facts = explainNode(
      aiNode({
        rejectSuggested: false,
        evidenceLocators: [{ evidenceRef: 'text@12:5', pageNo: 3, lineNo: 12 }],
        aiFacts: [
          { code: 'invoice_no', value: 'INV-1', evidenceRef: 'text@12:5', pageNo: 3, lineNo: 12 },
        ],
      }),
    );
    const anchors = facts.filter((f) => f.label === '证据锚点');
    // 同一坐标在 aiFacts / evidenceLocators 双写时只出一条（去重，不刷屏）。
    expect(anchors).toHaveLength(1);
    expect(anchors[0].value).toContain('INV-1');
    expect(anchors[0].value).toContain('第3页');
    expect(anchors[0].value).toContain('第12行');
    expect(anchors[0].tone).toBe('info');
  });

  it('证据节点：evidenceLocators 带坐标 → Timeline 也带出锚点', () => {
    const facts = explainNode({
      nodeName: 'EvidenceLoad',
      output: JSON.stringify({
        hasEvidence: true,
        evidenceLocators: [{ evidenceRef: 'text@2:8', pageNo: 2, lineNo: 8 }],
      }),
    });
    const anchor = facts.find((f) => f.label === '证据锚点');
    expect(anchor).toBeDefined();
    expect(anchor!.value).toContain('text@2:8');
    expect(anchor!.value).toContain('第2页');
  });

  it('旧轨迹（无 pageNo、无 evidenceLocators）→ 不产锚点（防幻觉）', () => {
    const facts = explainNode(
      aiNode({
        rejectSuggested: false,
        aiFacts: [{ code: 'invoice_no', value: 'INV-1', evidenceRef: 'text@12:5' }],
        evidenceLocators: [],
      }),
    );
    expect(facts.some((f) => f.label === '证据锚点')).toBe(false);
  });

  it('非法坐标（0 / 负数 / 非数字字符串）→ 不产锚点，绝不补默认页', () => {
    const facts = explainNode(
      aiNode({
        rejectSuggested: false,
        evidenceLocators: [
          { evidenceRef: 'EV-0', pageNo: 0, lineNo: 1 },
          { evidenceRef: 'EV-negative', pageNo: -1, lineNo: 1 },
          { evidenceRef: 'EV-bad', pageNo: 'x', lineNo: 'x' },
        ],
      }),
    );
    expect(facts.some((f) => f.label === '证据锚点')).toBe(false);
  });
});

/** P0-B 增补：bbox 是材料真实带出的可选项，前端只透传、不补默认框，也不让去重抹掉真实框。 */
describe('explainNode · 证据锚点 bbox', () => {
  it('aiFacts 带 bbox、locator 无 bbox → 去重后仍保留真实框选', () => {
    const facts = explainNode(
      aiNode({
        rejectSuggested: false,
        aiFacts: [
          {
            code: 'invoice_no',
            value: 'INV-BOX',
            evidenceRef: 'text@9:3',
            pageNo: 4,
            lineNo: 9,
            bbox: [10, 20, 30, 40],
          },
        ],
        evidenceLocators: [{ evidenceRef: 'text@9:3', pageNo: 4, lineNo: 9 }],
      }),
    );
    const anchors = facts.filter((f) => f.label === '证据锚点');
    expect(anchors).toHaveLength(1);
    expect(anchors[0].value).toContain('INV-BOX');
    expect(anchors[0].value).toContain('框选 [10, 20, 30, 40]');
  });

  it('非法 bbox（长度不对 / 负坐标 / 零宽高）→ 锚点仍在，但不渲染框选', () => {
    const anchors = evidenceLocatorsOf({
      evidenceLocators: [
        { evidenceRef: 'EV-short', pageNo: 1, bbox: [1, 2, 3] },
        { evidenceRef: 'EV-negative', pageNo: 1, bbox: [-1, 2, 3, 4] },
        { evidenceRef: 'EV-zero-width', pageNo: 1, bbox: [1, 2, 0, 4] },
      ],
    });
    expect(anchors).toHaveLength(3);
    expect(anchors.every((a) => a.bbox === undefined)).toBe(true);
    const facts = explainNode({
      nodeName: 'EvidenceLoad',
      output: JSON.stringify({
        evidenceLocators: [{ evidenceRef: 'EV-bad', pageNo: 2, bbox: [1, 2, 0, 4] }],
      }),
    });
    expect(facts.find((f) => f.label === '证据锚点')!.value).not.toContain('框选');
  });
});

/** Trace 分步：Adjust 节点把已落库理算归因写进 append-only JSON，前端只解释真实字段。 */
describe('explainNode · Adjust 理算分步', () => {
  it('adjustmentBreakdown → 总额 / 免赔 / 公式指纹 / 逐行归因上屏', () => {
    const facts = explainNode({
      nodeName: 'Adjust',
      output: JSON.stringify({
        amount: 450,
        adjustmentBreakdown: {
          totalAmount: 450,
          deductibleApplied: 300,
          formulaHash: 'formula-1',
          lines: [
            {
              lineType: 'OUTPUT',
              feeCalculate: 800,
              feeDeduct: 300,
              ratioPayout: 0.9,
              feePayout: 450,
              feeRemain: 19700,
              zeroReason: null,
            },
            {
              lineType: 'OUTPUT',
              feeCalculate: 0,
              feeDeduct: 0,
              ratioPayout: 0.9,
              feePayout: 0,
              zeroReason: 'ZERO_DEDUCT',
            },
          ],
        },
      }),
    });
    expect(facts.find((f) => f.label === '理算金额（节点信号）')!.value).toContain('450');
    expect(facts.find((f) => f.label === '理算总额')!.value).toContain('450');
    expect(facts.find((f) => f.label === '年度免赔消抵')!.value).toContain('300');
    expect(facts.find((f) => f.label === '公式指纹')!.value).toBe('formula-1');
    const lines = facts.filter((f) => f.label.startsWith('理算明细'));
    expect(lines).toHaveLength(2);
    expect(lines[0].value).toContain('实付');
    expect(lines[0].value).toContain('比例 90%');
    expect(lines[1].value).toContain('免赔未达');
    expect(lines[1].tone).toBe('muted');
  });

  it('旧轨迹（无 adjustmentBreakdown）→ 只出金额信号，不编造分步', () => {
    const facts = explainNode({
      nodeName: 'Adjust',
      output: JSON.stringify({ amount: 450 }),
    });
    expect(facts).toHaveLength(1);
    expect(facts[0].label).toBe('理算金额（节点信号）');
  });

  /**
   * 真实后端 trace JSON 形状：DecisionGraphExecutor#toJson 对 Map/Collection 写原生 JSON，
   * 而不是 Java toString。此前后端字符串化嵌套值，本测试会在这里红——联调缺口的正向钉子。
   */
  it('后端原生 JSON 嵌套 bbox / 分步 → 前端按类型解析，不退回字符串', () => {
    const anchors = evidenceLocatorsOf(
      '{"evidenceLocators":[{"evidenceRef":"EV-001","pageNo":1,"lineNo":2,"bbox":[10,20,30,40]}]}',
    );
    expect(anchors).toHaveLength(1);
    expect(anchors[0].bbox).toEqual([10, 20, 30, 40]);

    const facts = explainNode({
      nodeName: 'Adjust',
      output:
        '{"amount":450,"adjustmentBreakdown":{"totalAmount":450,"deductibleApplied":300,'
        + '"formulaHash":"formula-1","lines":[{"lineType":"OUTPUT","feePayout":450,"ratioPayout":0.9}]}}',
    });
    expect(facts.find((f) => f.label === '年度免赔消抵')!.value).toContain('300');
    expect(facts.find((f) => f.label === '公式指纹')!.value).toBe('formula-1');
  });
});
