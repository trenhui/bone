import type { ReactElement, ReactNode } from 'react';
import { Alert, Button, Skeleton, Tabs, Typography, theme } from 'antd';
import { PageScaffold } from './PageScaffold';

export interface ObjectPageTab {
  key: string;
  label: ReactNode;
  content: ReactNode;
  /** 页签右侧计数（关联记录数、问题数等）。 */
  count?: number;
  disabled?: boolean;
}

export interface ObjectPageProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** 记录头部的状态标签（调用方用 StatusPill 渲染）。 */
  status?: ReactNode;
  /** 记录级操作（编辑、提交、关闭）。 */
  actions?: ReactNode;
  tabs: ObjectPageTab[];
  /** 页签组的可访问名称；默认「记录视图」。 */
  tabsLabel?: string;
  activeTab: string;
  onTabChange: (key: string) => void;
  onBack?: () => void;
  backLabel?: string;
  loading?: boolean;
  error?: { message: string; code?: string; retry?: () => void };
}

/**
 * 对象页骨架（Object Page）。
 *
 * 页签顺序全站统一为：概览 → 关联记录 → 审批与审计 → 权限。
 * 顺序不是审美问题：Demo 里三条不同业务线的对象页都按这个顺序，
 * 用户跨应用迁移时肌肉记忆一致；页签少了就少，不从中间插入业务页签。
 *
 * 无障碍：`Tabs` 由 antd 提供 roving tabindex 与方向键切换，这里只补 `aria-label`；
 * 记录头部的状态是文本而非纯颜色，色盲用户也能区分。
 */
export function ObjectPage({
  title,
  subtitle,
  status,
  actions,
  tabs,
  tabsLabel = '记录视图',
  activeTab,
  onTabChange,
  onBack,
  backLabel,
  loading = false,
  error,
}: ObjectPageProps): ReactElement {
  const { token } = theme.useToken();

  return (
    <PageScaffold
      title={title}
      subtitle={subtitle}
      meta={status}
      actions={actions}
      onBack={onBack}
      backLabel={backLabel}
    >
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
      ) : loading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : (
        <Tabs
          aria-label={tabsLabel}
          activeKey={activeTab}
          onChange={onTabChange}
          items={tabs.map((tab) => ({
            key: tab.key,
            label: (
              <span>
                {tab.label}
                {typeof tab.count === 'number' ? (
                  <span style={{ marginLeft: 6, color: token.colorTextTertiary }}>{tab.count}</span>
                ) : null}
              </span>
            ),
            disabled: tab.disabled,
            children: tab.content,
          }))}
        />
      )}
      {!error && !loading && tabs.length === 0 ? (
        <Typography.Text type="secondary">该记录暂无可展示的视图</Typography.Text>
      ) : null}
    </PageScaffold>
  );
}
