import { useCallback } from 'react';
import { App as AntApp } from 'antd';
import { askDiscardConfirm } from '@bone/ui';

export interface DiscardOptions {
  title?: string;
  content?: string;
  /** 留在编辑态的按钮文案（取消语义），默认「继续编辑」。 */
  stayText?: string;
  /** 确认丢弃的按钮文案，默认「放弃修改」。 */
  discardText?: string;
}

/**
 * 关闭前脏检查的命令式确认：`await confirmDiscard()` → true 表示可以继续丢弃。
 *
 * <p>与 `useConfirmAction` 的分工：后者确认的是**写动作**（执行 onOk），
 * 本 hook 确认的是**离开编辑态**（没有写请求）。返回 Promise 而非 void，
 * 才能写出 `if (dirty && !(await confirmDiscard())) return;` 这种不会误关弹窗的控制流。
 *
 * <p>弹窗实现已上提到 `@bone/ui` 的 `askDiscardConfirm`（与 `useUnsavedGuard` 共用一份）：
 * 这里只保留「调用点自己决定要不要问」这一层语义差异，不再复制按钮文案与 danger 样式。
 * 不能直接换成 `useUnsavedGuard(dirty)`：dirty 为假时它不注册 `beforeunload` 但也无法
 * 在调用点强制询问；而本 hook 的调用方（手工点关闭）需要「问不问由调用点定」。
 *
 * <p>权限与数据真源不在此处：按钮可见性仍走 Auth/AuthButton，服务端仍是最终门禁。
 */
export function useConfirmDiscard(): (opts?: DiscardOptions) => Promise<boolean> {
  const { modal } = AntApp.useApp();
  return useCallback((opts: DiscardOptions = {}) => askDiscardConfirm(modal, opts), [modal]);
}
