import type { Key, ReactElement, ReactNode } from 'react';
import { Alert, Button, Empty, Space, Table, Typography, theme } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { BatchAction } from './types';
import './patterns.css';

export interface ListPagination {
  page: number;
  size: number;
  total: number;
  onChange: (page: number, size: number) => void;
}

export interface ListError {
  /** 业务错误码，展示在说明里，便于对照错误码台账。 */
  code?: string;
  message: string;
  retry?: () => void;
}

export interface ListSelection {
  selected: string[];
  onChange: (keys: string[]) => void;
}

export interface ListReportProps<Row> {
  columns: ColumnsType<Row>;
  rows: Row[];
  rowKey: string | ((row: Row) => string);
  loading?: boolean;
  error?: ListError;
  /** 该聚合根可用权限过滤后的批量动作。 */
  batchActions?: BatchAction<Row>[];
  /** 批量动作被点击时抛给调用方（一般接 `useBatchAction().run`）。 */
  onBatchAction?: (actionId: string) => void;
  selection?: ListSelection;
  pagination?: ListPagination;
  /** 查询条：调用方组合输入控件，骨架只负责摆放。 */
  filters?: ReactNode;
  /** 工具栏：新建 / 导入 / 导出。 */
  toolbar?: ReactNode;
  /** 行打开（进对象页）。传了才让行可点、可键盘打开。 */
  onRowOpen?: (row: Row) => void;
  /** 空态文案与动作。 */
  empty?: { title: string; description?: string; action?: ReactNode };
  /** 列表标题（可选，用于「共 N 条」上方的小标题）。 */
  caption?: ReactNode;
  /**
   * 表格的可访问名（读屏播报「保单列表，表格」）。
   * antd 的 Table 不保证把未知属性透传到 `table` 元素上，所以显式声明并落到 Table 上，
   * 避免各页各自写 `aria-label` 时「看着写了、实际没生效」。
   */
  ariaLabel?: string;
}

/**
 * 列表骨架（List Report）。
 *
 * 结构固定为：查询条 → 工具栏/批量条 → 表格 → 分页，四段都可缺省。
 * 与 Demo 的差异：不内置「保存视图」，因为视图持久化涉及后端契约（claim 已有 `useSavedViews`），
 * 骨架只在 `filters` 位置留出槽位，避免两套视图真源。
 *
 * 无障碍：
 * - 行可点时必须同时可键盘触发（`tabIndex=0` + Enter/Space），否则鼠标用户与键盘用户看到两个不同的系统；
 * - 错误态用 `Alert` 并带重试按钮，不用 toast —— 列表加载失败属于页面级状态，不该一闪而过；
 * - 选中数量经 `aria-live` 播报，读屏用户能感知批量操作的上下文变化。
 */
export function ListReport<Row extends object>({
  columns,
  rows,
  rowKey,
  loading = false,
  error,
  batchActions,
  onBatchAction,
  selection,
  pagination,
  filters,
  toolbar,
  onRowOpen,
  empty,
  caption,
  ariaLabel,
}: ListReportProps<Row>): ReactElement {
  const { token } = theme.useToken();
  const selectedCount = selection?.selected.length ?? 0;
  const hasBatch = !!selection && !!batchActions?.length;

  const rowSelection = selection
    ? {
      selectedRowKeys: selection.selected as Key[],
      onChange: (keys: Key[]) => selection.onChange(keys.map(String)),
      preserveSelectedRowKeys: true,
      columnWidth: 40,
    }
    : undefined;

  return (
    <div>
      {filters ? <div style={{ marginBottom: 12 }}>{filters}</div> : null}

      {(toolbar || hasBatch) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 10,
            minHeight: 32,
          }}
        >
          <div style={{ color: token.colorTextSecondary, fontSize: 12 }}>
            {caption}
            {typeof pagination?.total === 'number' ? `共 ${pagination.total} 条` : null}
          </div>
          <Space wrap size={8}>
            {hasBatch && selectedCount > 0 ? (
              <>
                <span aria-live="polite" style={{ fontSize: 12, color: token.colorTextSecondary }}>
                  已选 {selectedCount} 项
                </span>
                {batchActions!.map((action) => (
                  <Button
                    key={action.id}
                    size="small"
                    danger={action.danger}
                    data-batch-action={action.id}
                    onClick={() => {
                      // 具体执行（含二次确认、结果汇总、撤销）由调用方的 useBatchAction 负责，
                      // 骨架只把动作 id 抛出去，避免在这里复制第二份确认逻辑。
                      onBatchAction?.(action.id);
                    }}
                  >
                    {action.label}
                  </Button>
                ))}
                <Button
                  size="small"
                  type="link"
                  aria-label="清除选择"
                  onClick={() => selection!.onChange([])}
                >
                  清除
                </Button>
              </>
            ) : null}
            {toolbar}
          </Space>
        </div>
      )}

      {error ? (
        <Alert
          type="error"
          showIcon
          message={error.message}
          description={error.code ? `错误码：${error.code}` : undefined}
          action={
            error.retry ? (
              <Button size="small" aria-label="重试" onClick={error.retry}>
                重试
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Table<Row>
          aria-label={ariaLabel}
          data-list-report=""
          rowKey={rowKey}
          columns={columns}
          dataSource={rows}
          loading={loading}
          rowSelection={rowSelection}
          size="middle"
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  <div>
                    <div>{empty?.title ?? '暂无数据'}</div>
                    {empty?.description ? (
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {empty.description}
                      </Typography.Text>
                    ) : null}
                  </div>
                }
              >
                {empty?.action}
              </Empty>
            ),
          }}
          pagination={
            pagination
              ? {
                current: pagination.page,
                pageSize: pagination.size,
                total: pagination.total,
                showSizeChanger: true,
                showTotal: (total) => `共 ${total} 条`,
                onChange: pagination.onChange,
              }
              : false
          }
          onRow={
            onRowOpen
              ? (record) => ({
                tabIndex: 0,
                className: 'bone-list-row-openable',
                'data-row-openable': 'true',
                onClick: () => onRowOpen(record),
                onKeyDown: (event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  onRowOpen(record);
                },
              })
              : undefined
          }
        />
      )}
    </div>
  );
}
