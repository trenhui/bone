import React from 'react';
import { Link } from 'react-router-dom';
import { Menu, Tag } from 'antd';

/** 入口降级文案：403 无权限、404 能力未启用，绝不谎报入口可用。 */
export const ENTRY_DEGRADED_TEXT: Record<number, string> = {
  403: '无权限访问该入口',
  404: '该能力未启用',
};

const ENTRIES = [
  { key: 'contract-hitl', label: '合同人工终决', path: '/contract-hitl', legacy: true },
  { key: 'human-review', label: '人工复核', path: '/human-review', legacy: true },
  { key: 'ai-readiness', label: 'AI 就绪度', path: '/ai-readiness', legacy: true },
  { key: 'governance', label: '治理态势', path: '/governance', legacy: true },
  { key: 'advisory', label: 'AI 建议', path: '/advisory', legacy: false },
  { key: 'catalog', label: '目录自助采购', path: '/catalog', legacy: false },
  { key: 'sourcing', label: '寻源工作台', path: '/sourcing', legacy: false },
  { key: 'contracts', label: '合同履行', path: '/contracts', legacy: false },
  { key: 'receiving-payments', label: '收货与付款', path: '/receiving-payments', legacy: false },
  { key: 'supplier-onboarding', label: '供应商准入', path: '/supplier-onboarding', legacy: false },
  { key: 'supplier-risk', label: '风险与绩效', path: '/supplier-risk', legacy: false },
  { key: 'competence', label: '能力认证', path: '/competence', legacy: false },
  { key: 'guide', label: '流程指引', path: '/guide', legacy: false },
];

/**
 * 采购工作台共享导航：只链接现有页面，不缓存也不重复渲染其判词（避免态势口径分叉）。
 */
const ProcurementWorkbenchNav: React.FC = () => (
  <Menu
    mode="horizontal"
    items={ENTRIES.map((e) => ({
      key: e.key,
      label: (
        <Link to={e.path}>
          {e.label}
          <Tag>{e.legacy ? '既有入口' : '运营入口'}</Tag>
        </Link>
      ),
    }))}
  />
);

export default ProcurementWorkbenchNav;
