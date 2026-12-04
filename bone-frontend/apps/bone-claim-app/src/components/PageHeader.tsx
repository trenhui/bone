import type { ReactElement, ReactNode } from 'react';
import { PageScaffold } from '@bone/ui';

export interface PageHeaderProps {
  /** 页面标题。**必须与 IAM 菜单名逐字一致**（shell 顶栏标题同样取自菜单名）。 */
  title: string;
  /** 可选副标题：一句话说明本页能做什么（不写实现细节、不写能力编号）。 */
  description?: ReactNode;
  /** 可选右侧操作区（避免与 Card 头部抢位置时使用）。 */
  extra?: ReactNode;
}

/**
 * 理赔域页头 —— **薄适配器**，实现已收敛到 `@bone/ui` 的 `PageScaffold`。
 *
 * <p>为什么保留这层而不是删掉：claim 有 24 个页面在用 `<PageHeader title description extra />`，
 * 一次性改 24 处调用点会把「统一实现」和「重命名参数」两件事混进一个改动，回滚粒度变粗。
 * 这里只做 `description → subtitle`、`extra → actions` 的映射，调用点零改动，
 * 而标题层级、副标题配色、操作区间距、focus ring 全部只有 `PageScaffold` 一份实现。
 *
 * <p>约定（沿用原注释，仍然有效）：
 *   1. 一页只有一个标题（页面级用本组件；Card 只放「区块名」，不重复页面名）；
 *   2. 标题文案 = IAM 菜单名 = shell 顶栏标题，三处同一字符串；
 *   3. 能力编号（A2/A6/A7/A8/A9）属于实现映射，留在代码注释里，不上屏。
 *
 * <p>新页面请直接使用 `PageScaffold`（需要面包屑 / 返回 / meta 时它能表达更多）。
 */
export function PageHeader({ title, description, extra }: PageHeaderProps): ReactElement {
  return (
    <PageScaffold title={title} subtitle={description} actions={extra}>
      {null}
    </PageScaffold>
  );
}
