// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  addToBasket,
  basketTotal,
  formatValidity,
  isValidQuantity,
  previewAmount,
  toOrderLines,
  type CatalogBasketLine,
} from './catalogView';

const item = {
  catalogId: 'CAT-OFFICE',
  itemId: 'ITEM-1',
  itemName: '打印纸',
  unit: '箱',
  unitPrice: '12.3456',
  currency: 'CNY',
};

describe('目录化自助采购纯逻辑', () => {
  it('有效期缺失时显式标注而未臆造日期', () => {
    expect(formatValidity(undefined, undefined)).toBe('未设置 ~ 长期有效');
    expect(formatValidity('2026-01-01 00:00:00', '2026-12-31 23:59:59')).toBe(
      '2026-01-01 00:00:00 ~ 2026-12-31 23:59:59',
    );
  });

  it('数量必须为正数才允许提交', () => {
    expect(isValidQuantity(1)).toBe(true);
    expect(isValidQuantity(0)).toBe(false);
    expect(isValidQuantity(-1)).toBe(false);
    expect(isValidQuantity(undefined)).toBe(false);
  });

  it('金额预览按目录价计算，非法输入不臆造金额', () => {
    expect(previewAmount('12.3456', 3)).toBeCloseTo(37.0368, 4);
    expect(previewAmount('12.3456', 0)).toBeNull();
    expect(previewAmount('bad', 2)).toBeNull();
  });

  it('合计为各行目录价乘数量之和', () => {
    const lines: CatalogBasketLine[] = [
      { ...item, quantity: 2 },
      {
        catalogId: 'CAT-OFFICE',
        itemId: 'ITEM-2',
        unitPrice: '5',
        quantity: 4,
      },
    ];
    expect(basketTotal(lines)).toBeCloseTo(44.6912, 4);
  });

  it('加入申请篮按目录项合并数量', () => {
    const basket = addToBasket([], item, 2);
    const merged = addToBasket(basket, item, 3);
    expect(merged).toHaveLength(1);
    expect(merged[0].quantity).toBe(5);
  });

  it('提交载荷只含目录项与数量，不携带价格', () => {
    const lines = toOrderLines([{ ...item, quantity: 2 }]);
    expect(lines).toEqual([{ catalogId: 'CAT-OFFICE', itemId: 'ITEM-1', quantity: '2' }]);
    expect(Object.keys(lines[0])).not.toContain('unitPrice');
  });
});
