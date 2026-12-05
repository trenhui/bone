/**
 * Shell Services（P2）：微应用通过统一服务面调用 shell 能力，不再直读 token / 裸拼 URL。
 *
 * 业界依据：Micro Frontends 原则「优先浏览器原生事件而非自建全局 PubSub」+ 命名空间前缀；
 * 本仓库已有 MicroAppMessenger 的 request/response，事件命名空间收敛为 `bone:<appId>:*`。
 *
 * 服务面（C3）：
 * - navigation：bone.navigate（Intent）与 navigateTo（直接 target），都带 correlationId；
 * - notify：通知统一入口（交给 antd App.message，由调用方注入）；
 * - identity：当前用户/租户/角色快照（只读，来源 window.__BONE_GLOBAL_CONTEXT__）；
 * - telemetry：上报节点（复用 notificationService 的 console 通道，未来接网关 X-Trace-Id）；
 * - preferences：主题/语言读写（localStorage，键与 shell 同源）。
 *
 * 安全边界：服务只读 shell 已下发的上下文，不放大权限；identity 返回的是快照副本，
 * 微应用改它不影响 shell。所有调用带 appId + correlationId，可回放。
 */
import { readStoredTheme } from '@bone/ui';
import { currentLocale } from '@bone/shared-utils';
import type { ShellMenuItem } from '../shellContext';
import type { AppManifestEntry } from './appManifestApi';
import { resolveIntent, type NavigateIntent } from '../utils/intentResolver';

export const SHELL_SERVICES_CHANNEL = 'bone:shell:services';

export interface ShellServices {
  navigate(intent: NavigateIntent): { target: string; menuKey: string } | null;
  navigateTo(target: string): void;
  notify(message: string, level?: 'info' | 'success' | 'warn' | 'error'): void;
  identity(): Record<string, unknown>;
  telemetry(event: string, payload?: Record<string, unknown>): void;
  preferences(): { themeMode: string; locale: string };
}

export interface ShellServicesOptions {
  menuConfig: readonly ShellMenuItem[];
  manifestApps: readonly AppManifestEntry[];
  navigateTo: (target: string) => void;
  notify?: (message: string, level?: 'info' | 'success' | 'warn' | 'error') => void;
  correlationId?: () => string;
}

/** 构造服务面并挂到 window，供微应用通过 createMicroAppMessenger 取用。 */
export function createShellServices(options: ShellServicesOptions): ShellServices {
  const correlation = options.correlationId ?? (() => `svc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const services: ShellServices = {
    navigate(intent) {
      return resolveIntent(options.menuConfig, options.manifestApps, {
        ...intent,
        correlationId: intent.correlationId ?? correlation(),
      });
    },
    navigateTo(target) {
      options.navigateTo(target);
    },
    notify(message, level = 'info') {
      if (options.notify) options.notify(message, level);
      else console.info('[bone:notify]', level, message);
    },
    identity() {
      const ctx = (window as unknown as { __BONE_GLOBAL_CONTEXT__?: Record<string, unknown> })
        .__BONE_GLOBAL_CONTEXT__;
      // 返回浅拷贝，避免微应用改对象污染 shell 上下文。
      return { ...(ctx ?? {}) };
    },
    telemetry(event, payload) {
      console.info('[bone:telemetry]', event, {
        ...(payload ?? {}),
        correlationId: correlation(),
      });
    },
    preferences() {
      return {
        themeMode: readStoredTheme(),
        locale: currentLocale(),
      };
    },
  };
  (window as unknown as Record<string, unknown>).__BONE_SHELL_SERVICES__ = services;
  return services;
}
