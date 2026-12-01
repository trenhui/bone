import { describe, expect, it } from 'vitest';
import { readableLinkColor, readableTextColor } from './a11yColor';

/** 相对亮度与对比度：钉住「亮底深蓝 / 暗底浅蓝」这一条可读性策略。 */
const lum = (hex: string): number => {
  const raw = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(raw.slice(i, i + 2), 16));
  const channel = (v: number): number => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

const ratio = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('对比度取色：链接色必须在亮/暗底上都过 WCAG AA', () => {
  it('亮色底取深蓝，且与白底对比度 ≥4.5', () => {
    const color = readableLinkColor('#ffffff');
    expect(color).toBe('#0958d9');
    expect(ratio(color, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('暗色底取浅蓝，且与 #141414 对比度 ≥4.5', () => {
    const color = readableLinkColor('#141414');
    expect(color).toBe('#69b1ff');
    expect(ratio(color, '#141414')).toBeGreaterThanOrEqual(4.5);
  });

  it('无法解析的背景回退到亮色方案，不抛错', () => {
    expect(readableLinkColor('not-a-color')).toBe('#0958d9');
  });
});

describe('语义色在亮/暗底上都要过 AA', () => {
  const candidates = ['#a8071a', '#cf1322', '#ff7875', '#ffa39e'];

  it('亮底沿用原语义色，暗底自动换到浅红', () => {
    const light = readableTextColor('#ffffff', candidates);
    const dark = readableTextColor('#1f1f1f', candidates);
    expect(ratio(light, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(ratio(dark, '#1f1f1f')).toBeGreaterThanOrEqual(4.5);
    expect(dark).not.toBe(light);
  });

  it('候选全不达标时仍返回确定值，不返回空', () => {
    expect(readableTextColor('#808080', ['#7f7f7f'])).toBe('#7f7f7f');
  });
});
