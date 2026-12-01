/**
 * 对比度取色：antd 的 colorLink / colorLinkActive 在平台主题里都可能落到 #1677ff，
 * 14px 文本在白底仅 3.7:1，不达 WCAG AA（1.4.3）。
 *
 * <p>这里不另立设计令牌，只按**实际背景亮度**在「可读的深蓝 / 浅蓝」之间二选一：
 * 亮色底用 #0958d9（6.1:1），暗色底用 #69b1ff（暗底上约 7:1）。
 * 目的是让同一份代码在亮/暗主题下都过 AA，而不是写死一个只在亮色下成立的值。
 */

function parseRgb(color: string): [number, number, number] | null {
  const rgb = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const hex = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!hex) return null;
  const raw = hex[1].length === 3
    ? hex[1].split('').map((c) => c + c).join('')
    : hex[1];
  return [parseInt(raw.slice(0, 2), 16), parseInt(raw.slice(2, 4), 16), parseInt(raw.slice(4, 6), 16)];
}

/** 相对亮度（WCAG 2.x 定义），用于判断底色是亮还是暗。 */
function relativeLuminance([r, g, b]: [number, number, number]): number {
  const channel = (value: number): number => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/**
 * 在给定背景上从候选色里挑第一个满足对比度的颜色。
 * antd 的 Active 档语义色在暗色主题下常仍是亮色主题值（如 error #a8071a），
 * 直接用在暗底上会低于 AA；这里按真实背景计算，而不是猜主题。
 */
export function readableTextColor(
  backgroundColor: string,
  candidates: readonly string[],
  minRatio = 4.5,
): string {
  const bg = parseRgb(backgroundColor);
  if (!bg) return candidates[0] ?? '#0958d9';
  const bgL = relativeLuminance(bg);
  for (const candidate of candidates) {
    const fg = parseRgb(candidate);
    if (!fg) continue;
    const fgL = relativeLuminance(fg);
    const ratio = (Math.max(fgL, bgL) + 0.05) / (Math.min(fgL, bgL) + 0.05);
    if (ratio >= minRatio) return candidate;
  }
  // 全部候选都不达标时返回亮度差最大的一个，至少不比原样更差。
  return candidates.reduce((best, candidate) => {
    const fg = parseRgb(candidate);
    if (!fg) return best;
    const d = Math.abs(relativeLuminance(fg) - bgL);
    const bestD = Math.abs(relativeLuminance(parseRgb(best) ?? [0, 0, 0]) - bgL);
    return d > bestD ? candidate : best;
  }, candidates[0] ?? '#0958d9');
}

/** 在给定背景上取一个满足 AA 的链接/强调色。无法解析时回退亮色底的深蓝。 */
export function readableLinkColor(backgroundColor: string): string {
  const rgb = parseRgb(backgroundColor);
  if (!rgb) return '#0958d9';
  return relativeLuminance(rgb) < 0.4 ? '#69b1ff' : '#0958d9';
}
