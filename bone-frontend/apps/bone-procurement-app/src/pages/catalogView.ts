import type { CatalogItemDTO } from '../types/purchase';

/** 申请篮行：只保存目录项与数量，价格永远由后端目录价决定。 */
export interface CatalogBasketLine {
  catalogId: string;
  itemId: string;
  itemName?: string;
  unit?: string;
  unitPrice?: string;
  currency?: string;
  quantity: number;
}

/** 有效期展示：无截止视为长期有效；缺失开始时间显式提示，不臆造日期。 */
export function formatValidity(from?: string, to?: string): string {
  const start = from && from.trim() ? from : '未设置';
  const end = to && to.trim() ? to : '长期有效';
  return `${start} ~ ${end}`;
}

export function isValidQuantity(quantity?: number): boolean {
  return quantity != null && Number.isFinite(quantity) && quantity > 0;
}

/** 目录价预览金额；价格或数量非法返回 null（不展示臆造金额）。 */
export function previewAmount(unitPrice?: string, quantity?: number): number | null {
  if (unitPrice == null || unitPrice === '' || !isValidQuantity(quantity)) return null;
  const price = Number(unitPrice);
  if (!Number.isFinite(price)) return null;
  return price * (quantity as number);
}

/** 申请篮合计；只要有任一行价格不可解析即返回 null。 */
export function basketTotal(lines: CatalogBasketLine[]): number | null {
  // 用 sum 而非 total：本函数是金额累加，与后端 PageResult.total（Long→String 序列化，
  // 参与算术前须 normalizeTotal）无关；叫 total 会命中分页归一门禁的算术判据造成假红。
  let sum = 0;
  for (const line of lines) {
    const amount = previewAmount(line.unitPrice, line.quantity);
    if (amount == null) return null;
    sum += amount;
  }
  return sum;
}

/** 提交载荷：只含目录项与数量，类型层面也不携带价格。 */
export function toOrderLines(
  lines: CatalogBasketLine[],
): Array<{ catalogId: string; itemId: string; quantity: string }> {
  return lines
    .filter((line) => isValidQuantity(line.quantity))
    .map((line) => ({
      catalogId: line.catalogId,
      itemId: line.itemId,
      quantity: String(line.quantity),
    }));
}

export function addToBasket(
  basket: CatalogBasketLine[],
  item: CatalogItemDTO,
  quantity: number,
): CatalogBasketLine[] {
  const catalogId = item.catalogId ?? '';
  const itemId = item.itemId ?? '';
  const existing = basket.find((l) => l.catalogId === catalogId && l.itemId === itemId);
  if (existing) {
    return basket.map((l) =>
      l.catalogId === catalogId && l.itemId === itemId
        ? { ...l, quantity: l.quantity + quantity }
        : l,
    );
  }
  return [
    ...basket,
    {
      catalogId,
      itemId,
      itemName: item.itemName,
      unit: item.unit,
      unitPrice: item.unitPrice,
      currency: item.currency,
      quantity,
    },
  ];
}
