import type { ReactElement, ReactNode } from 'react';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { Breadcrumb, Button, Space, Typography, theme } from 'antd';

export interface PageCrumb {
  title: ReactNode;
  /**
   * 点击回溯。**不用 href**：微应用跑在 qiankun 下，`<a href>` 会触发整页刷新、丢失微前端上下文，
   * 所以回溯一律走调用方的路由函数。
   */
  onClick?: () => void;
}

export interface PageScaffoldProps {
  /** 页面标题。约定与 IAM 菜单名逐字一致（shell 顶栏标题同样取菜单名）。 */
  title: ReactNode;
  /** 副标题：一句话说明本页能做什么，不写实现细节。 */
  subtitle?: ReactNode;
  /** 面包屑（不含末级，末级自动用 title 补齐）。 */
  breadcrumb?: PageCrumb[];
  /** 主操作区（右侧）。 */
  actions?: ReactNode;
  /** 传了才渲染返回按钮；文案默认「返回」。 */
  onBack?: () => void;
  backLabel?: string;
  /** 标题下方的补充信息（状态标签、元信息等）。 */
  meta?: ReactNode;
  children: ReactNode;
}

/**
 * 页面骨架（标题 + 可选回溯 + 操作区 + 内容）。
 *
 * 为什么收敛：改造前同一应用里标题有 `Typography.Title level={3}`、Card title、无标题三种写法，
 * 用户每换一页要重新找「我在哪」。这里只统一结构与层级，**不接管权限与数据**。
 *
 * 无障碍：
 * - 返回按钮是真正的 `<button>`，带可见文案与 `aria-label`，不是图标裸奔；
 * - 标题用 `Typography.Title level={4}`，与既有 PageHeader 视觉一致（避免一次全站换字号）；
 * - `meta` 里的状态标签由调用方用 `StatusPill` 渲染，颜色语义统一。
 */
export function PageScaffold({
  title,
  subtitle,
  breadcrumb,
  actions,
  onBack,
  backLabel = '返回',
  meta,
  children,
}: PageScaffoldProps): ReactElement {
  const { token } = theme.useToken();

  return (
    <div>
      {onBack ? (
        <Button
          type="text"
          size="small"
          icon={<ArrowLeftOutlined />}
          onClick={onBack}
          aria-label={backLabel}
          style={{ marginBottom: 8, paddingInline: 4 }}
        >
          {backLabel}
        </Button>
      ) : null}

      {breadcrumb?.length ? (
        <Breadcrumb
          style={{ marginBottom: 6, fontSize: 12 }}
          items={[
            ...breadcrumb.map((c) => ({
              title: c.onClick ? (
                <Button type="link" size="small" style={{ padding: 0 }} onClick={c.onClick}>
                  {c.title}
                </Button>
              ) : (
                c.title
              ),
            })),
            { title },
          ]}
        />
      ) : null}

      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 16,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <Typography.Title level={4} style={{ margin: 0 }}>
            {title}
          </Typography.Title>
          {subtitle ? (
            <Typography.Text
              type="secondary"
              style={{ display: 'block', marginTop: 4, color: token.colorTextSecondary }}
            >
              {subtitle}
            </Typography.Text>
          ) : null}
          {meta ? <div style={{ marginTop: 8 }}>{meta}</div> : null}
        </div>
        {actions ? (
          <Space wrap size={8} style={{ flex: 'none' }}>
            {actions}
          </Space>
        ) : null}
      </div>

      {children}
    </div>
  );
}
