import { describe, expect, it } from 'vitest';
import { theme } from 'antd';

import { designTokens } from '../tokens';
import { toAntdTheme } from './toAntdTheme';

describe('toAntdTheme', () => {
  it('maps BONE primary token to Ant Design colorPrimary', () => {
    const config = toAntdTheme('light');
    expect(config.token?.colorPrimary).toBe(designTokens.colors.primary[500]);
    expect(config.token?.colorSuccess).toBe(designTokens.colors.semantic.success);
  });

  it('uses dark algorithm for dark mode', () => {
    const config = toAntdTheme('dark');
    expect(config.token?.colorPrimary).toBe(designTokens.colors.primary[400]);
  });

  it('暗色下不把亮色语义背景写进 token，Alert 背景由 darkAlgorithm 派生', () => {
    const config = toAntdTheme('dark');
    expect(config.token?.colorWarningBg).toBeUndefined();
    expect(config.token?.colorErrorBg).toBeUndefined();
    expect(config.token?.colorInfoBg).toBeUndefined();

    const resolved = theme.getDesignToken(config);
    expect(resolved.colorWarningBg).not.toBe(designTokens.colors.semantic.warningBg);
    expect(resolved.colorErrorBg).not.toBe(designTokens.colors.semantic.errorBg);
    expect(resolved.colorWarningBg).toBe('#2b1d11');
    expect(resolved.colorErrorBg).toBe('#2c1618');
  });
});
