export * from './tokens';
export * from './theme';
export { BoneAppProvider, BONE_FORM_VALIDATE_MESSAGES } from './components/BoneAppProvider';
export type { BoneAppProviderProps } from './components/BoneAppProvider';
export { createBoneMicroAppRenderer } from './micro-app/createBoneMicroAppRenderer';
export type { BoneMicroAppProps } from './micro-app/createBoneMicroAppRenderer';
export { useBoneThemeController, themePreferenceLabel } from './theme/useBoneTheme';
export { designTokens } from './tokens';
// 按钮/区块级权限：UI 侧入口，判定实现在 @bone/shared-utils/src/authority
export * from './authority';
// 可访问性原语：跳过导航、SPA 路由播报（外壳与微应用共用）
// 样式随包引入：11 个应用都依赖 @bone/ui，基线焦点环与视觉隐藏类只需维护这一份。
import './a11y/a11y.css';
export * from './a11y';

// 交互骨架：页面 / 列表 / 对象页 / 状态标签。
// 约束：只表达结构与行为，不发请求、不判权限、不持有业务词表（业务侧注入）。
import './components/patterns/patterns.css';
export * from './components/patterns';
export * from './hooks';
