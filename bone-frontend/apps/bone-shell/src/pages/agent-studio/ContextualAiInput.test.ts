import { describe, expect, it } from 'vitest';
import { inferDomainFromPath } from './ContextualAiInput';

/**
 * v9 就地 AI 输入：上下文推断是「各 AI 原生应用就地交互」的唯一口径，
 * 钉死路由前缀 → 业务域映射，防止后续改路由时输入条带错上下文。
 */
describe('v9 上下文感知 AI 输入的域推断', () => {
  it('采购前缀 → 采购域', () => {
    expect(inferDomainFromPath('/procurement')).toBe('采购');
    expect(inferDomainFromPath('/procurement#/sourcing')).toBe('采购');
  });

  it('理赔前缀 → 理赔域', () => {
    expect(inferDomainFromPath('/sclaim/claim/pre-exam')).toBe('理赔');
    expect(inferDomainFromPath('/sclaim/claim')).toBe('理赔');
  });

  it('合同闭环页 → 合同域', () => {
    expect(inferDomainFromPath('/agent-studio/flows')).toBe('合同');
  });

  it('未识别路由 → 通用域（不臆测上下文）', () => {
    expect(inferDomainFromPath('/')).toBe('通用');
    expect(inferDomainFromPath('/iam#/accounts')).toBe('通用');
    expect(inferDomainFromPath('/agent-studio/studio')).toBe('通用');
  });

  it('精确前缀匹配：/sclaim/policy/detail 等非理赔工作台路径不误判', () => {
    expect(inferDomainFromPath('/sclaim/policy/detail')).toBe('通用');
  });
});
