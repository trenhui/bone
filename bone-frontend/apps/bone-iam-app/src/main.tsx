import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderWithQiankun, qiankunWindow, type QiankunProps } from 'vite-plugin-qiankun/helper';
import App from './App';
import { subscribeLocaleChange, currentLocale } from '@bone/shared-utils';
import { setQiankunToken } from '@bone/shared-services';
import { globalEventBus } from '@bone/core-event-bus';
import './index.css';
import { BoneAppProvider } from '@bone/ui';

/**
 * 订阅 Shell 经 core/event-bus 广播的全局上下文变更（主题/语言），
 * 更新 window.__BONE_GLOBAL_CONTEXT__ 并派发自定义事件供 App 响应。
 */
function subscribeGlobalContextChanges() {
  const bus =
    (window as unknown as { __BONE_EVENT_BUS__?: typeof globalEventBus }).__BONE_EVENT_BUS__ || globalEventBus;
  bus.on('bone:theme:change', (data: { themeMode?: string; locale?: string }) => {
    const ctx = (window as unknown as { __BONE_GLOBAL_CONTEXT__?: Record<string, unknown> }).__BONE_GLOBAL_CONTEXT__;
    const next = { ...(ctx ?? {}), ...((data ?? {}) as Record<string, unknown>) };
    (window as unknown as Record<string, unknown>).__BONE_GLOBAL_CONTEXT__ = next;
    window.dispatchEvent(new CustomEvent('bone:global:context', { detail: next }));
  });
}

let root: Root | null = null;

/**
 * 从 qiankun props 中提取全局上下文信息。
 * 兼容旧格式（只传 token）和新格式（传完整 GlobalContext）。
 */
function initGlobalContext(props?: QiankunProps) {
  const ctx = props as
    | {
        token?: string;
        tenantId?: string;
        user?: unknown;
        permissions?: unknown;
        themeMode?: string;
        locale?: string;
      }
    | undefined;
  const token = ctx?.token;
  if (token) {
    setQiankunToken(token);
  }
  // 如果 Shell 下发了完整全局上下文，写入 window 供 shared-services 读取。
  // locale 必须以 Shell 下发值为准：硬编码 'zh-CN' 会让切英文后本应用仍是中文（详设 §2.11）。
  if (ctx && (ctx.user || ctx.themeMode)) {
    // ⚠ tenantId 必须顶层透传：改造前这里只挑了 4 个字段拼新对象，把 Shell 下发的
    // tenantId 直接丢掉，于是 generator-app 那类按租户取数的代码在本应用里恒为空。
    (window as unknown as Record<string, unknown>).__BONE_GLOBAL_CONTEXT__ = {
      token: token ?? null,
      tenantId: ctx.tenantId ?? null,
      user: ctx.user ?? null,
      permissions: ctx.permissions ?? null,
      themeMode: ctx.themeMode ?? 'light',
      locale: ctx.locale ?? currentLocale(),
    };
  }
}

function render(props?: QiankunProps) {
  const { container } = props || {};
  const mountNode = container
    ? container.querySelector('#root')
    : document.getElementById('root');

  if (!mountNode) return;

  initGlobalContext(props);

  root = createRoot(mountNode);
  root.render(
    <React.StrictMode>
      <BoneAppProvider>
        <App />
      </BoneAppProvider>
    </React.StrictMode>,
  );
}

/**
 * qiankun 生命周期唯一真源（P0 入口收敛）。
 *
 * 全平台只保留 Vite HTML entry + `renderWithQiankun` 一种装载机制；
 * 旧 `public/qiankun-entry.js` / `src/qiankun-entry.ts` 已删除，不再有第二份 mount/unmount 实现。
 */
const lifecycle = {
  bootstrap() {
    // 首次加载时调用，仅一次
  },
  mount(props: QiankunProps) {
    subscribeLocaleChange();
    initGlobalContext(props);
    subscribeGlobalContextChanges();
    render(props);
  },
  unmount() {
    setQiankunToken(null);
    if (root) {
      root.unmount();
      root = null;
    }
  },
};

renderWithQiankun(lifecycle);

// 独立运行时直接渲染
if (!qiankunWindow.__POWERED_BY_QIANKUN__) {
  subscribeLocaleChange();
  subscribeGlobalContextChanges();
  render();
}

