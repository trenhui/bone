import { Link, useLocation } from 'react-router-dom';
import './agent-studio.css';

/**
 * Agent 协作台统一子导航（v6）。
 * 用真实 <Link> 而非 <div onClick>：键盘可达、可分享深链、刷新可恢复。
 * 当前页用 aria-current="page" 标注（a11y 静态审计 + 屏幕阅读器双重要求）。
 */
const TABS = [
  { to: '/agent-studio/studio', label: '协作会话', short: '会话' },
  { to: '/agent-studio/runtime', label: '运行态', short: '运行态' },
  { to: '/agent-studio/tools', label: '工具注册表', short: '工具' },
  { to: '/agent-studio/guard', label: '权限与护栏', short: '护栏' },
  { to: '/agent-studio/flows', label: '业务闭环', short: '闭环' },
  { to: '/agent-studio/evidence', label: '证据与评测', short: '评测' },
];

export default function AgentSubNav(): JSX.Element {
  const { pathname } = useLocation();
  // /agent-studio 裸路径与 /studio 视为同一页
  const active = pathname === '/agent-studio' ? '/agent-studio/studio' : pathname;

  return (
    <nav className="as-subnav" aria-label="Agent 协作台页面导航">
      {TABS.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          className={`as-subnav-link${active === tab.to ? ' on' : ''}`}
          aria-current={active === tab.to ? 'page' : undefined}
        >
          {tab.label}
        </Link>
      ))}
      {/* v8 目标输入：独立 class，不进 .as-subnav-link 集合（v6 探针钉死 6 项不回归） */}
      <Link
        to="/agent-studio/intent"
        className={`as-subnav-extra${active === '/agent-studio/intent' ? ' on' : ''}`}
        aria-current={active === '/agent-studio/intent' ? 'page' : undefined}
        aria-label="目标输入：用一句话下达目标"
      >
        目标输入
      </Link>
    </nav>
  );
}
