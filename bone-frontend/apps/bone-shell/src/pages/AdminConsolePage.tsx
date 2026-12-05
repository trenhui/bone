import { useMemo, useState, type ReactNode } from 'react';
import { Button, Empty, Input, Tag } from 'antd';
import {
  AppstoreOutlined,
  CodeOutlined,
  DatabaseOutlined,
  RightOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import type { ShellMenuItem } from '../shellContext';
import {
  flattenLeaves,
  groupByWorkspace,
  menuTarget,
  splitByPlatform,
} from '../utils/menuItems';
import './admin-console.css';

/**
 * 平台管理（Setup）总览页。
 *
 * <p>对标 Salesforce Setup / SAP Fiori Administration：**配置类功能不跟业务菜单同层**。
 * 改造前这 58 个节点（平台治理 21 / 数据治理 19 / 平台能力 13 / 研发工具 5）与理赔、采购、
 * 商务交易平铺在同一个侧栏里，占全部导航的 52%——业务用户要滚过一半管理员内容才能找到
 * 自己的工单。现在它们只出现在 `/admin` 下，业务侧栏里一个都不留。
 *
 * <p><b>为什么是聚合页而不是二级菜单</b>：侧栏在 `/admin` 下已经变成平台域导航（4 组 50 项），
 * 页面里再套一层同样的二级导航就是同一份信息画两遍。这里做"索引"——按域把入口铺成卡片，
 * 适合"我知道要改什么，但不确定在哪个模块"的场景；侧栏适合"我知道去哪，直接点"。
 * 两者共用同一份菜单树，不存在两处口径。
 *
 * <p>页面没有任何自己的数据源：条目全部来自 IAM 下发的菜单，权限裁剪已在服务端完成。
 * 新增平台域页面不需要改这里——这是它相对硬编码导航图的唯一价值。
 *
 * <p><b>视觉取向</b>：按 2025 企业控制台的共同做法（Linear / Vercel / Stripe）——中性色主导、
 * 1px 边框划分结构、极轻阴影只给浮层、品牌色仅用于强调（eyebrow、分区图标底、焦点环、
 * hover 态），色块面积控制在视口 5% 以内。大量饱和渐变与玻璃拟态属营销页语汇，不进产品界面。
 *
 * <p><b>信息架构</b>：标题区右侧是三个统计量（域 / 页面 / 层级），不单独占一条横幅——
 * 三个数字铺满 1100px 的整行只会显得空。50 个入口给一个「按域筛选」的分段控件，
 * 与搜索可叠加：先收窄到域，再用关键词定位具体页面。
 */

const DOMAIN_ICONS: Record<string, ReactNode> = {
  平台治理: <SafetyCertificateOutlined />,
  数据治理: <DatabaseOutlined />,
  平台能力: <AppstoreOutlined />,
  研发工具: <CodeOutlined />,
};
const DEFAULT_ICON: ReactNode = <AppstoreOutlined />;

export interface AdminConsolePageProps {
  /** 用户可见的菜单树（服务端已按租户 + 角色过滤） */
  menuConfig: ShellMenuItem[];
  onNavigate: (path: string) => void;
}

export default function AdminConsolePage({
  menuConfig,
  onNavigate,
}: AdminConsolePageProps): JSX.Element {
  const [query, setQuery] = useState('');
  /** null = 不按域收窄；其余为 workspace 名（与菜单真源同名，不做二次映射） */
  const [domain, setDomain] = useState<string | null>(null);

  const groups = useMemo(() => {
    const { platform } = splitByPlatform(menuConfig);
    return groupByWorkspace(platform).map((group) => ({
      title: group.title,
      layer: group.layer,
      leaves: flattenLeaves(group.items).filter((leaf) => leaf.path),
    }));
  }, [menuConfig]);

  const total = groups.reduce((sum, group) => sum + group.leaves.length, 0);

  /** 层级数是"这个控制台覆盖了几层栈"，比重复统计页面数更有信息量。 */
  const layerCount = useMemo(
    () => new Set(groups.map((group) => group.layer).filter(Boolean)).size,
    [groups],
  );

  /** 筛选 = 域收窄 + 关键词过滤，两者可叠加；都为空时原样返回，与初始态完全一致。 */
  const filtered = useMemo(() => {
    const scoped = domain ? groups.filter((group) => group.title === domain) : groups;
    const q = query.trim().toLowerCase();
    if (!q) return scoped;
    return scoped
      .map((group) => ({
        ...group,
        leaves: group.leaves.filter((leaf) => {
          const target = menuTarget(leaf).toLowerCase();
          return (
            leaf.label.toLowerCase().includes(q) ||
            target.includes(q) ||
            group.title.toLowerCase().includes(q)
          );
        }),
      }))
      .filter((group) => group.leaves.length > 0);
  }, [groups, domain, query]);

  const matched = filtered.reduce((sum, group) => sum + group.leaves.length, 0);
  const narrowing = query.trim() !== '' || domain !== null;

  const resetFilters = () => {
    setQuery('');
    setDomain(null);
  };

  return (
    <div className="admin-console">
      <header className="ac-header">
        <div className="ac-head-main">
          <span className="ac-eyebrow">Admin Console</span>
          <h1 className="ac-title">平台管理</h1>
          <p className="ac-sub">
            平台治理、数据治理、平台能力与研发工具集中在这里，不占用业务侧栏。
          </p>
        </div>

        {/* 统计量贴标题右侧：省掉一条只放三个数字的整行横幅，也不与下方卡片网格争夺视线 */}
        <div className="ac-stats" role="group" aria-label="平台管理统计">
          <div className="ac-metric">
            <span className="ac-metric-num">{groups.length}</span>
            <span className="ac-metric-label">个域</span>
          </div>
          <div className="ac-metric" data-testid="ac-total">
            <span className="ac-metric-num">{total}</span>
            <span className="ac-metric-label">个页面</span>
          </div>
          <div className="ac-metric">
            <span className="ac-metric-num">{layerCount}</span>
            <span className="ac-metric-label">个层级</span>
          </div>
        </div>
      </header>

      {total === 0 ? (
        <Empty
          className="ac-empty"
          description="当前账号没有平台管理权限，请联系超级管理员分配。"
        >
          {/* 空态必须给出下一步动作，只写「No data」等于把用户留在死路 */}
          <Button onClick={() => onNavigate('/')}>返回工作台</Button>
        </Empty>
      ) : (
        <>
          <div className="ac-toolbar">
            <div className="ac-search">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索页面名称、URL 或所属域…"
                prefix={<SearchOutlined />}
                allowClear
                aria-label="搜索平台管理页面"
              />
            </div>

            {/* 50 个入口里找东西，先收窄到域比逐条扫卡片快；计数直接给在这里，
                读者不必先点进去才知道哪个域条目多 */}
            <div className="ac-filters" role="group" aria-label="按域筛选">
              <button
                type="button"
                className="ac-filter"
                aria-pressed={domain === null}
                onClick={() => setDomain(null)}
              >
                全部<span className="ac-filter-count">{total}</span>
              </button>
              {groups.map((group) => (
                <button
                  type="button"
                  className="ac-filter"
                  key={group.title}
                  aria-pressed={domain === group.title}
                  onClick={() => setDomain(domain === group.title ? null : group.title)}
                >
                  {group.title}
                  <span className="ac-filter-count">{group.leaves.length}</span>
                </button>
              ))}
            </div>
          </div>

          <p className="ac-hint" role="status">
            {narrowing
              ? `显示 ${matched} / ${total} 个页面`
              : '入口来自 IAM 菜单真源 · 已按当前账号权限裁剪'}
          </p>

          {matched === 0 ? (
            <Empty
              className="ac-empty"
              description={
                query.trim()
                  ? `没有匹配「${query.trim()}」的页面，换个关键词试试。`
                  : '该域下暂无可访问的页面。'
              }
            >
              <Button onClick={resetFilters}>重置筛选</Button>
            </Empty>
          ) : (
            filtered.map((group) => (
              <section className="ac-domain" key={group.title} aria-label={group.title}>
                <div className="ac-domain-head">
                  <span className="ac-domain-ico" aria-hidden="true">
                    {DOMAIN_ICONS[group.title] ?? DEFAULT_ICON}
                  </span>
                  <h2 className="ac-domain-name">{group.title}</h2>
                  {/* 只标层号，不附中文：域名叫「平台能力」、层 L1 也叫「平台能力」，
                      拼起来是「平台能力 L1 · 平台能力」。层号的用处是区分 L0 内核与 L1 能力，
                      两个字符就够，多了反而是噪音。 */}
                  {group.layer && (
                    <Tag className={`ac-domain-layer ac-layer-${group.layer}`}>{group.layer}</Tag>
                  )}
                  <span className="ac-domain-count">{group.leaves.length}</span>
                  <span className="ac-domain-rule" aria-hidden="true" />
                </div>
                <div className="ac-grid">
                  {group.leaves.map((leaf) => (
                    <button
                      type="button"
                      className="ac-card"
                      key={leaf.key}
                      onClick={() => onNavigate(menuTarget(leaf))}
                      title={`${group.title} / ${leaf.label} · ${menuTarget(leaf)}`}
                    >
                      <span className="ac-card-ico" aria-hidden="true">
                        {leaf.icon ?? DEFAULT_ICON}
                      </span>
                      <span className="ac-card-text">
                        <span className="ac-card-name">{leaf.label}</span>
                        <span className="ac-card-path">{menuTarget(leaf)}</span>
                      </span>
                      <RightOutlined className="ac-card-arrow" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </section>
            ))
          )}

          <footer className="ac-foot">
            <span>菜单真源 IAM · /api/v1/iam/menus/current</span>
            <span className="ac-foot-sep" aria-hidden="true" />
            <span>{total} 个入口 · 按租户与角色裁剪后下发</span>
          </footer>
        </>
      )}
    </div>
  );
}
