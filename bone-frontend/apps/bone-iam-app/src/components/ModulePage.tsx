import React from 'react';
import { ProCard } from '@ant-design/pro-components';
import type { ReactNode } from 'react';
import { PageScaffold } from '@bone/ui';

export interface ModulePageProps {
  /** 页面主标题，如「组织机构管理」 */
  title: string;
  /** 副标题 / 功能描述 */
  description?: ReactNode;
  /** 标题右侧操作区（如「新建」按钮、批量操作） */
  extra?: ReactNode;
  /** 顶部统计区（StatisticCard 等），可选 */
  statistics?: ReactNode;
  /** 是否给正文包一层 ProCard 容器（默认 true） */
  card?: boolean;
  children?: ReactNode;
  /** 正文容器样式微调 */
  bodyStyle?: React.CSSProperties;
}

/**
 * IAM 模块统一页面外框。
 *
 * <p>标题/描述/操作区改用平台共用的 `PageScaffold`（不再用 Pro 的 PageContainer）：
 * 前者与 claim 的保单页、metadata 的实体页是同一套结构与层级（Title level=4 + 副标题 + actions），
 * 12 个 IAM 页面因此一次性对齐，无需逐页改页头。ProCard 仍保留作正文容器——
 * 卡片圆角/内边距属于本应用观感，不属于平台骨架。
 */
const ModulePage: React.FC<ModulePageProps> = ({
  title,
  description,
  extra,
  statistics,
  card = true,
  children,
  bodyStyle,
}) => {
  return (
    <PageScaffold title={title} subtitle={description} actions={extra}>
      {statistics && <div style={{ marginBlockEnd: 16 }}>{statistics}</div>}
      {card ? (
        <ProCard style={{ padding: 0, ...bodyStyle }}>{children}</ProCard>
      ) : (
        children
      )}
    </PageScaffold>
  );
};

export default ModulePage;
