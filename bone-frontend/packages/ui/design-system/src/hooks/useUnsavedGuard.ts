import { useCallback, useEffect } from 'react';
import { App } from 'antd';

export interface UnsavedGuardOptions {
  title?: string;
  content?: string;
  /** 留在编辑态（取消）的按钮文案。 */
  stayText?: string;
  /** 确认丢弃的按钮文案。 */
  discardText?: string;
}

/** antd `App.useApp()` 的 modal 实例类型（命令式确认框的唯一依赖）。 */
export type ConfirmModalApi = ReturnType<typeof App.useApp>['modal'];

export interface UnsavedGuard {
  /** 命令式确认：`if (dirty && !(await confirmLeave())) return;` */
  confirmLeave: () => Promise<boolean>;
  dirty: boolean;
}

/**
 * 未保存修改守卫。
 *
 * 覆盖三条离开路径：
 * 1. 关抽屉 / 关弹窗 —— 调用方 `await confirmLeave()` 后再关；
 * 2. 刷新 / 关标签页 —— `beforeunload`（浏览器只允许原生提示，文案不可定制）；
 * 3. 应用内路由跳转 —— **无法自动拦截**：项目用的是非 data router 的 `HashRouter`，
 *    react-router v6 的 `useBlocker` 仅在 data router 下可用。故约定：跳转入口统一走
 *    `PageScaffold.onBack` / 菜单点击前调用 `confirmLeave()`，不在路由层做隐式拦截。
 *
 * 这条限制写在这里，是为了避免下一个维护者以为「加了 hook 就全局生效」。
 */
/**
 * 命令式「放弃修改」确认框（不绑定脏状态）。
 *
 * <p>为什么单独导出：有的页面不是「守卫一个 dirty 布尔」，而是**调用点才知道**要不要问
 * （例如手工点关闭按钮时才检查表单是否被改过）。它们与 useUnsavedGuard 需要的是同一段文案
 * 与同一套按钮语义，若各自再写一份 `modal.confirm`，两边迟早出现「继续编辑 / 取消」不一致。
 * 故这里只保留一份实现，两种用法都调它。
 */
export function askDiscardConfirm(
  modal: ConfirmModalApi,
  options: UnsavedGuardOptions = {},
): Promise<boolean> {
  const {
    title = '有未保存的修改',
    content = '关闭后本次修改将丢失，且无法恢复。确定放弃吗？',
    stayText = '继续编辑',
    discardText = '放弃修改',
  } = options;
  return new Promise<boolean>((resolve) => {
    modal.confirm({
      title,
      content,
      okText: discardText,
      okButtonProps: { danger: true },
      cancelText: stayText,
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}

export function useUnsavedGuard(dirty: boolean, options: UnsavedGuardOptions = {}): UnsavedGuard {
  const { modal } = App.useApp();
  const {
    title = '有未保存的修改',
    content = '离开后本次修改将丢失，且无法恢复。确定离开吗？',
    stayText = '继续编辑',
    discardText = '放弃修改',
  } = options;

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // 旧版 Chrome 仍读 returnValue；置空串即触发原生确认框。
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const confirmLeave = useCallback(() => {
    if (!dirty) return Promise.resolve(true);
    return askDiscardConfirm(modal, { title, content, stayText, discardText });
  }, [content, dirty, discardText, modal, stayText, title]);

  return { confirmLeave, dirty };
}
