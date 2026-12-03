import { describe, expect, it } from 'vitest';
import { resolveErrorMessage } from './errorMessage';

/**
 * axios / fetch 机械英文串不是后端 message，不能原样弹给用户。
 * 实证：网关 500 无响应体 → axios 抛 `Request failed with status code 500`，
 * 旧实现把它当"后端明细"返回，中文界面直接露出英文错误。
 */
describe('resolveErrorMessage · 机械客户端错误过滤', () => {
  it.each([
    'Request failed with status code 500',
    'Request failed with status code 404',
    'Network Error',
    'timeout of 30000ms exceeded',
    'Failed to fetch',
    'Load failed',
  ])('过滤 axios 机械串 %s，退回中文 fallback', (mechanical) => {
    expect(resolveErrorMessage(new Error(mechanical), '材料列表加载失败')).toBe('材料列表加载失败');
  });

  it('保留后端真实 message（非机械串）', () => {
    const err = Object.assign(new Error('x'), {
      response: { data: { message: '字段校验不通过' } },
    });
    expect(resolveErrorMessage(err, '保存失败')).toBe('字段校验不通过');
  });

  it('后端真实 message 与机械串同时存在时，跳过机械串取真实 message', () => {
    const err = Object.assign(new Error('Request failed with status code 500'), {
      response: { data: { message: '后端明确说了原因' } },
    });
    expect(resolveErrorMessage(err, '兜底')).toBe('后端明确说了原因');
  });
});
