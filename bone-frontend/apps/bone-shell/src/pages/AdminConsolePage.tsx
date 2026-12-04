import { useMemo } from 'react';
import { Empty, Tag } from 'antd';
import { SafetyCertificateOutlined } from '@ant-design/icons';
import type { ShellMenuItem } from '../shellContext';
import { flattenLeaves, groupByWorkspace, splitByPlatform } from '../utils/menuItems';
import './admin-console.css';

/**
 * 平台管理（Setup）总览页。
 *
 * <p>对标 Salesforce Setup / SAP Fiori Administration：**配置类功能不跟业务菜单同层**。
 * 改造前这 58 个节点（平台治理 21 / 数据治理 19 / 平台能力 13 / 研发工具 5）与理赔、采购、
 * 商务交易平铺在同一个侧栏里，占全部导航的 52%——业务用户要滚过一半管理员内容才能找到
 * 自己的工单。现在它们只出现在 `/admin` 下，业务侧栏里一个都不留。
 *
 * <p><b>为什么是聚合页而不是二级菜单</b>：侧栏在 `/admin` 下已经变成平台域导航（4 组 58 项），
 * 页面里再套一层同样的二级导航就是同一份信息画两遍。这里做"总览"——按域把入口铺成卡片，
 * 适合"我知道要改什么，但不确定在哪个模块"的场景；侧栏适合"我知道去哪，直接点"。
 * 两者共用同一份菜单树，不存在两处口径。
 *
 * <p>页面没有任何自己的数据源：条目全部来自 IAM 下发的菜单，权限裁剪已在服务端完成。
 * 新增平台域页面不需要改这里——这是它相对硬编码导航图的唯一价值。
 */

export interface AdminConsolePageProps {
  /** 用户可见的菜单树（服务端已按租户 + 角色过滤） */
  menuConfig: ShellMenuItem[];
  onNavigate: (path: string) => void;
}

export default function AdminConsolePage({
  menuConfig,
  onNavigate,
}: AdminConsolePageProps): JSX.Element {
  const groups = useMemo(() => {
    const { platform } = splitByPlatform(menuConfig);
    return groupByWorkspace(platform).map((group) => ({
      title: group.title,
      layer: group.layer,
      leaves: flattenLeaves(group.items).filter((leaf) => leaf.path),
    }));
  }, [menuConfig]);

  const total = groups.reduce((sum, group) => sum + group.leaves.length, 0);

  return (
    <div className="admin-console">
      <header className="ac-head">
        <div className="ac-head-main">
          <span className="ac-head-ico" aria-hidden="true">
            <SafetyCertificateOutlined />
          </span>
          <div>
            <h1 className="ac-title">平台管理</h1>
            <p className="ac-sub">
              平台治理、数据治理、平台能力与研发工具集中在这里，不占用业务侧栏。
            </p>
          </div>
        </div>
        <div className="ac-head-meta">
          <span>{groups.length} 个域</span>
          <span aria-hidden="true">·</span>
          <span>{total} 个页面</span>
        </div>
      </header>

      {total === 0 ? (
        <Empty
          className="ac-empty"
          description="当前账号没有平台管理权限，请联系超级管理员分配。"
        />
      ) : (
        groups.map((group) => (
          <section className="ac-domain" key={group.title} aria-label={group.title}>
            <div className="ac-domain-head">
              <h2 className="ac-domain-name">{group.title}</h2>
              {/* 只标层号，不附中文：域名叫「平台能力」、层 L1 也叫「平台能力」，
                  拼起来是「平台能力 L1 · 平台能力」。层号的用处是区分 L0 内核与 L1 能力，
                  两个字符就够，多了反而是噪音。 */}
              {group.layer && (
                <Tag className={`ac-domain-layer ac-layer-${group.layer}`}>{group.layer}</Tag>
              )}
              <span className="ac-domain-count">{group.leaves.length}</span>
            </div>
            <div className="ac-grid">
              {group.leaves.map((leaf) => (
                <button
                  type="button"
                  className="ac-card"
                  key={leaf.key}
                  onClick={() => onNavigate(leaf.path)}
                  title={`${group.title} / ${leaf.label}`}
                >
                  <span className="ac-card-ico" aria-hidden="true">
                    {leaf.icon}
                  </span>
                  <span className="ac-card-text">
                    <span className="ac-card-name">{leaf.label}</span>
                    <span className="ac-card-path">{leaf.path}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
