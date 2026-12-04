import { useCallback, useMemo, useState } from 'react';
import { App, Button } from 'antd';
import type { BatchAction, BatchResult } from '../components/patterns/types';
import { announce } from './useAnnounce';

export interface UseBatchActionOptions<Row> {
  /** 当前页数据（用于按 key 取回记录，生成确认文案与结果摘要）。 */
  rows: Row[];
  selectedKeys: string[];
  keyOf: (row: Row) => string;
  /** 全部动作定义（未过滤权限）。 */
  actions: BatchAction<Row>[];
  /** 权限判定，通常传 `@bone/shared-utils` 的 authority 判定函数。 */
  can?: (permission: string) => boolean;
  /** 真正执行；返回成功数、失败明细与可选撤销。 */
  run: (actionId: string, keys: string[]) => Promise<BatchResult>;
  /** 执行结束回调（刷新列表、清空选中）。 */
  onSettled?: (result: BatchResult, action: BatchAction<Row>) => void;
  successText?: (count: number) => string;
}

export interface UseBatchActionResult<Row> {
  /** 已按权限过滤的动作，直接传给 `ListReport.batchActions`。 */
  availableActions: BatchAction<Row>[];
  run: (actionId: string) => Promise<void>;
  running: boolean;
  lastResult: BatchResult | null;
}

/**
 * 批量动作：权限过滤 → 二次确认 → 执行 → 结果汇总（部分失败列出明细）→ 撤销窗口。
 *
 * 为什么把这套流程做成 hook 而不是让每个页面自己写：
 * 1. 历史缺陷是「批量成功就 toast 一下」，部分失败被吞掉，用户以为全成功；
 * 2. 撤销窗口必须有统一的时限与入口，各页自己写必然有的有、有的没有；
 * 3. 结果要播报（读屏用户看不到 toast），播报文案必须带成功/失败数量。
 *
 * 不做的事：不判定业务规则（能否从 A 状态到 B 状态由服务端裁决），
 * 不拼接口路径，不缓存列表数据。
 */
export function useBatchAction<Row>({
  rows,
  selectedKeys,
  keyOf,
  actions,
  can,
  run,
  onSettled,
  successText = (count) => `已处理 ${count} 项`,
}: UseBatchActionOptions<Row>): UseBatchActionResult<Row> {
  const { modal, message } = App.useApp();
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<BatchResult | null>(null);

  const availableActions = useMemo(
    () => actions.filter((action) => !action.requiredPermission || (can?.(action.requiredPermission) ?? true)),
    [actions, can]
  );

  const confirm = useCallback(
    (action: BatchAction<Row>, picked: Row[]) =>
      new Promise<boolean>((resolve) => {
        const spec = action.confirm;
        if (!spec) {
          resolve(true);
          return;
        }
        const content =
          typeof spec.content === 'function' ? spec.content(picked) : spec.content;
        modal.confirm({
          title: spec.title,
          content,
          okText: action.label,
          okButtonProps: { danger: action.danger },
          cancelText: '取消',
          onOk: () => resolve(true),
          onCancel: () => resolve(false),
        });
      }),
    [modal]
  );

  const execute = useCallback(
    async (actionId: string) => {
      const action = availableActions.find((item) => item.id === actionId);
      if (!action || running) return;
      if (!selectedKeys.length) {
        message.warning('请先选择要处理的记录');
        return;
      }
      const picked = rows.filter((row) => selectedKeys.includes(keyOf(row)));
      if (!(await confirm(action, picked))) return;

      setRunning(true);
      try {
        const result = await run(actionId, selectedKeys);
        setLastResult(result);
        onSettled?.(result, action);

        if (result.failed.length) {
          const shown = result.failed.slice(0, 5);
          modal.warning({
            title: `部分失败：成功 ${result.ok} 项，失败 ${result.failed.length} 项`,
            content: (
              <ul style={{ paddingLeft: 18, margin: 0 }}>
                {shown.map((item) => (
                  <li key={item.key}>
                    {item.key}：{item.reason}
                  </li>
                ))}
                {result.failed.length > shown.length ? <li>其余 {result.failed.length - shown.length} 项略</li> : null}
              </ul>
            ),
            okText: '知道了',
          });
          announce(`${action.label}完成，成功 ${result.ok} 项，失败 ${result.failed.length} 项`, 'assertive');
        } else {
          const undo = result.undo;
          message.open({
            type: 'success',
            duration: undo ? 6 : 3,
            content: (
              <span>
                {successText(result.ok)}
                {undo ? (
                  <Button
                    type="link"
                    size="small"
                    style={{ paddingInline: 6 }}
                    onClick={() => {
                      void Promise.resolve(undo()).catch(() => message.error('撤销失败，请刷新后重试'));
                    }}
                  >
                    撤销
                  </Button>
                ) : null}
              </span>
            ),
          });
          announce(`${successText(result.ok)}${undo ? '，可在提示中撤销' : ''}`);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : '未知错误';
        message.error(`${action.label}失败：${reason}`);
        announce(`${action.label}失败：${reason}`, 'assertive');
      } finally {
        setRunning(false);
      }
    },
    [
      availableActions,
      confirm,
      keyOf,
      message,
      modal,
      onSettled,
      rows,
      run,
      running,
      selectedKeys,
      successText,
    ]
  );

  return { availableActions, run: execute, running, lastResult };
}
