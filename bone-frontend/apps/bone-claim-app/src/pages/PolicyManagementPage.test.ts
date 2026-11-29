// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * 编辑保单「承保主体」写回的回归钉子。
 *
 * <p>两个表单实例（新建 form / 编辑 editForm）都是合法的 FormInstance，TypeScript 无法发现
 * 「用错实例」——运行时表现为选了承保主体但隐藏的 insurerName 静默不更新，保存后主体名丢失。
 * 这里直接读源码钉住：编辑弹窗的 onChange 必须绑定 editForm，新建弹窗必须绑定 form，
 * 且两处不得退化成同一个实例。任何一处被改回 form.setFieldsValue 都会判红。
 */
const source = readFileSync(fileURLToPath(new URL('./PolicyManagementPage.tsx', import.meta.url)), 'utf-8');

describe('PolicyManagementPage 承保主体写回实例', () => {
  it('新建弹窗绑定 form，编辑弹窗绑定 editForm（禁止共用实例）', () => {
    const handlers = [...source.matchAll(/onChange=\{\(_code, name\) => (\w+)\.setFieldsValue\(\{ insurerName: name \}\)\}/g)]
      .map((m) => m[1]);
    expect(handlers).toHaveLength(2);
    expect(handlers).toContain('form');
    expect(handlers).toContain('editForm');
    expect(new Set(handlers).size).toBe(2);
  });

  it('编辑弹窗的 Form 绑定 editForm（实例来源未被改写）', () => {
    expect(source).toMatch(/<Form\s+key=\{editTarget\?\.policyNo[^}]*\}\s+form=\{editForm\}/);
  });
});

describe('PolicyManagementPage TPA 对齐改造接线', () => {
  it('结构化筛选全部来自 URL，并与列表/导出共用同一份参数', () => {
    expect(source).toContain('policyFilterParams(query.filters)');
    expect(source).toContain('...structuredParams,');
    for (const label of [
      '平台保单号（精确）',
      '保司保单号（精确）',
      '保险公司',
      '投保公司',
      '生效起区间',
      '生效止区间',
    ]) {
      expect(source, `缺少结构化筛选控件 ${label}`).toContain(`aria-label="${label}"`);
    }
  });

  it('保存视图保留全部查询参数，而不是只存 keyword + configStatus', () => {
    expect(source).toContain('savedViews.save(name, currentQueryString())');
  });

  it('聚合详情失败可见且可重试，不再吞异常后永久 Spin', () => {
    expect(source).toContain('const [detailError, setDetailError]');
    expect(source).toContain('聚合详情加载失败');
    expect(source).toContain('重试');
    // Alert 必须在 Tabs 之外；否则默认激活"基础信息"时错误不可见。
    expect(source).toContain('{detailErrorAlert}');
    expect(source).toContain('aggregateFallback');
  });

  it('空态提供清除筛选动作，stale 与作业开关在列表/详情可见', () => {
    expect(source).toContain('清除筛选');
    expect(source).toContain('快照过期');
    expect(source).toContain('理赔申请书');
    expect(source).toContain('理赔通知书');
  });

  it('个人保单单人约束覆盖手动新建、编辑与批量导入三条写入口', () => {
    const hits = source.match(/个人保单仅允许 1 名被保人/g) ?? [];
    expect(hits.length).toBeGreaterThanOrEqual(3);
  });
});
